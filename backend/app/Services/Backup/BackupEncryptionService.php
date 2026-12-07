<?php

namespace App\Services\Backup;

use RuntimeException;

class BackupEncryptionService
{
    private const MAGIC = 'SVX1';
    private const CIPHER = 'aes-256-gcm';
    private const IV_LENGTH = 12;
    private const TAG_LENGTH = 16;

    /**
     * Parse an explicit 32-byte key from `base64:<44-char>` or `hex:<64-char>` (or 64-char hex).
     * Ambiguous plain 32-character strings are rejected to prevent weak ASCII passphrases.
     */
    public function parseKey(?string $rawKey): ?string
    {
        if ($rawKey === null || trim($rawKey) === '') {
            return null;
        }

        $trimmed = trim($rawKey);
        if (str_starts_with($trimmed, 'base64:')) {
            $decoded = base64_decode(substr($trimmed, 7), true);
            if ($decoded === false || strlen($decoded) !== 32) {
                throw new RuntimeException('Invalid base64 BACKUP_ENCRYPTION_KEY (must decode to exactly 32 bytes).');
            }
            return $decoded;
        }

        $hexCandidate = str_starts_with($trimmed, 'hex:') ? substr($trimmed, 4) : $trimmed;
        if (preg_match('/^[0-9a-fA-F]{64}$/', $hexCandidate) === 1) {
            $decoded = hex2bin($hexCandidate);
            if ($decoded === false || strlen($decoded) !== 32) {
                throw new RuntimeException('Invalid hex BACKUP_ENCRYPTION_KEY (must decode to exactly 32 bytes).');
            }
            return $decoded;
        }

        throw new RuntimeException('BACKUP_ENCRYPTION_KEY must use base64:<32-bytes> or 64-char hex format.');
    }

    /**
     * Encrypt a file using AES-256-GCM and verify tag/roundtrip before returning.
     * Never exposes key or plaintext in exceptions.
     *
     * @return array{encrypted_path: string, sha256: string, bytes: int}
     */
    public function encryptFile(string $sourcePath, string $rawKey): array
    {
        if (! is_file($sourcePath) || ! is_readable($sourcePath)) {
            throw new RuntimeException('Backup artifact is missing or unreadable for encryption.');
        }

        $key = $this->parseKey($rawKey);
        if ($key === null) {
            throw new RuntimeException('Encryption key is not configured.');
        }

        $plaintext = file_get_contents($sourcePath);
        if ($plaintext === false) {
            throw new RuntimeException('Failed reading plaintext backup artifact.');
        }

        $iv = random_bytes(self::IV_LENGTH);
        $tag = '';
        $ciphertext = openssl_encrypt($plaintext, self::CIPHER, $key, OPENSSL_RAW_DATA, $iv, $tag, '', self::TAG_LENGTH);

        if ($ciphertext === false || strlen($tag) !== self::TAG_LENGTH) {
            throw new RuntimeException('AES-256-GCM encryption failed.');
        }

        $destPath = $sourcePath . '.enc';
        $payload = self::MAGIC . $iv . $tag . $ciphertext;
        if (file_put_contents($destPath, $payload) === false) {
            @unlink($destPath);
            throw new RuntimeException('Failed writing encrypted backup artifact.');
        }

        // Verify encrypted artifact decrypts cleanly with matching hash before caller removes plaintext
        $verifyPlain = $this->decryptToString($destPath, $rawKey);
        if (! hash_equals(hash('sha256', $plaintext), hash('sha256', $verifyPlain))) {
            @unlink($destPath);
            throw new RuntimeException('Encrypted artifact roundtrip verification failed.');
        }

        return [
            'encrypted_path' => $destPath,
            'sha256' => hash_file('sha256', $destPath),
            'bytes' => filesize($destPath),
        ];
    }

    public function decryptToString(string $encryptedPath, string $rawKey): string
    {
        if (! is_file($encryptedPath) || ! is_readable($encryptedPath)) {
            throw new RuntimeException('Encrypted backup artifact is missing or unreadable.');
        }

        $key = $this->parseKey($rawKey);
        if ($key === null) {
            throw new RuntimeException('Decryption key is not configured.');
        }

        $blob = file_get_contents($encryptedPath);
        $minLen = strlen(self::MAGIC) + self::IV_LENGTH + self::TAG_LENGTH;
        if ($blob === false || strlen($blob) <= $minLen) {
            throw new RuntimeException('Encrypted backup artifact is truncated or corrupt.');
        }

        if (substr($blob, 0, 4) !== self::MAGIC) {
            throw new RuntimeException('Unsupported encrypted backup format/header.');
        }

        $iv = substr($blob, 4, self::IV_LENGTH);
        $tag = substr($blob, 4 + self::IV_LENGTH, self::TAG_LENGTH);
        $ciphertext = substr($blob, $minLen);

        $plaintext = openssl_decrypt($ciphertext, self::CIPHER, $key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($plaintext === false) {
            throw new RuntimeException('Decryption authentication tag verification failed (wrong key or tampered artifact).');
        }

        return $plaintext;
    }

    public function decryptFile(string $encryptedPath, string $destPath, string $rawKey): void
    {
        $plaintext = $this->decryptToString($encryptedPath, $rawKey);
        if (file_put_contents($destPath, $plaintext) === false) {
            @unlink($destPath);
            throw new RuntimeException('Failed writing decrypted artifact.');
        }
    }

    /**
     * Derive a dedicated 32-byte manifest signing key from the master key via HKDF-SHA256.
     * Never reuses the AES-GCM encryption key directly as an HMAC key.
     */
    public function deriveManifestSigningKey(string $rawMasterKey): string
    {
        $master = $this->parseKey($rawMasterKey);
        if ($master === null) {
            throw new RuntimeException('Master key is required to derive manifest signing key.');
        }

        return hash_hkdf('sha256', $master, 32, 'sentravax-backup-manifest-hmac-v1');
    }

    /**
     * Compute canonical HMAC-SHA256 over manifest payload (excluding the `integrity` block).
     */
    public function signManifest(array $manifestWithoutIntegrity, string $rawMasterKey): string
    {
        $signingKey = $this->deriveManifestSigningKey($rawMasterKey);
        $canonical = $this->canonicalJson($manifestWithoutIntegrity);

        return hash_hmac('sha256', $canonical, $signingKey);
    }

    public function verifyManifestSignature(array $manifest, string $rawMasterKey): bool
    {
        $hmac = $manifest['integrity']['hmac'] ?? null;
        if (! is_string($hmac) || $hmac === '') {
            return false;
        }

        $payload = $manifest;
        unset($payload['integrity']);
        $expected = $this->signManifest($payload, $rawMasterKey);

        return hash_equals($expected, $hmac);
    }

    /**
     * Derive a dedicated 32-byte recovery-journal signing key via HKDF-SHA256.
     */
    public function deriveJournalSigningKey(string $rawMasterKey): string
    {
        $master = $this->parseKey($rawMasterKey);
        if ($master === null) {
            throw new RuntimeException('Master key is required to derive journal signing key.');
        }

        return hash_hkdf('sha256', $master, 32, 'sentravax-restore-journal-hmac-v1');
    }

    public function signJournal(array $journalWithoutIntegrity, string $rawMasterKey): string
    {
        $signingKey = $this->deriveJournalSigningKey($rawMasterKey);
        $canonical = $this->canonicalJson($journalWithoutIntegrity);

        return hash_hmac('sha256', $canonical, $signingKey);
    }

    public function verifyJournalSignature(array $journal, string $rawMasterKey): bool
    {
        $hmac = $journal['integrity']['hmac'] ?? null;
        if (! is_string($hmac) || $hmac === '') {
            return false;
        }

        $payload = $journal;
        unset($payload['integrity']);
        $expected = $this->signJournal($payload, $rawMasterKey);

        return hash_equals($expected, $hmac);
    }

    private function canonicalJson(array $data): string
    {
        $normalized = $this->sortRecursive($data);
        $json = json_encode($normalized, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($json === false) {
            throw new RuntimeException('Failed encoding manifest for HMAC signing.');
        }

        return $json;
    }

    private function sortRecursive(array $data): array
    {
        if (! array_is_list($data)) {
            ksort($data);
        }

        foreach ($data as $k => $v) {
            if (is_array($v)) {
                $data[$k] = $this->sortRecursive($v);
            }
        }

        return $data;
    }
}
