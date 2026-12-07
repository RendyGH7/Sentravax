<?php

namespace App\Services\Backup;

use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

class OffsiteBackupService
{
    public function __construct(
        private readonly BackupEncryptionService $encryption
    ) {}

    /**
     * Upload a finalized, locally verified backup bundle to S3-compatible offsite storage.
     *
     * @param  array<string, mixed>|null  $verifiedManifest
     * @return array<string, mixed>
     */
    public function uploadBundle(string $bundleDir, ?array $verifiedManifest = null): array
    {
        if (! config('backup.offsite.enabled', false)) {
            return [
                'status' => 'skipped_disabled',
                'verified' => false,
                'disk' => (string) config('backup.offsite.disk', 's3'),
                'prefix' => (string) config('backup.offsite.prefix', 'sentravax-backups'),
                'objects' => [],
            ];
        }

        $bundleName = basename($bundleDir);
        if (! is_dir($bundleDir) || str_starts_with($bundleName, '.tmp_backup_')) {
            throw new RuntimeException('Offsite upload rejected: bundle directory is missing or unfinalized.');
        }

        $manifestPath = $bundleDir . DIRECTORY_SEPARATOR . 'manifest.json';
        if (! is_file($manifestPath)) {
            throw new RuntimeException('Offsite upload rejected: manifest.json is missing.');
        }

        $manifest = $verifiedManifest ?? $this->loadAndVerifyManifest($manifestPath);
        $filesToUpload = $this->collectBundleFiles($bundleDir, $manifest);
        $diskName = (string) config('backup.offsite.disk', 's3');
        $prefix = trim((string) config('backup.offsite.prefix', 'sentravax-backups'), '/');
        $objectPrefix = ($prefix !== '' ? $prefix . '/' : '') . $bundleName;
        $maxRetries = max(1, (int) config('backup.offsite.max_retries', 3));
        $verifyChecksum = (bool) config('backup.offsite.verify_checksum', true);

        $objects = [];

        try {
            $disk = $this->resolveStorageDisk($diskName);

            foreach ($filesToUpload as $filePath) {
                $filename = basename($filePath);
                $remoteKey = "{$objectPrefix}/{$filename}";
                $localSize = filesize($filePath);
                if ($localSize === false) {
                    throw new RuntimeException("Unable to read size of local backup file: {$filename}");
                }

                $localSha256 = hash_file('sha256', $filePath);
                if ($localSha256 === false) {
                    throw new RuntimeException("Unable to compute SHA-256 of local backup file: {$filename}");
                }

                // Skip duplicate upload if the exact object already exists and passes verification.
                if ($this->isRemoteObjectVerified($disk, $diskName, $remoteKey, $localSize, $localSha256, $verifyChecksum)) {
                    $objects[] = [
                        'file' => $filename,
                        'key' => $remoteKey,
                        'bytes' => $localSize,
                        'sha256' => $localSha256,
                        'status' => 'skipped_already_verified',
                    ];
                    continue;
                }

                $this->uploadAndVerifyObject(
                    $disk,
                    $diskName,
                    $filePath,
                    $remoteKey,
                    $localSize,
                    $localSha256,
                    $maxRetries,
                    $verifyChecksum
                );

                $objects[] = [
                    'file' => $filename,
                    'key' => $remoteKey,
                    'bytes' => $localSize,
                    'sha256' => $localSha256,
                    'status' => 'uploaded_verified',
                ];
            }

            $receipt = [
                'status' => 'uploaded',
                'verified' => $verifyChecksum,
                'disk' => $diskName,
                'prefix' => $objectPrefix,
                'bundle_id' => $manifest['bundle_id'] ?? $bundleName,
                'uploaded_at' => now()->toIso8601String(),
                'objects' => $objects,
            ];

            @file_put_contents(
                $bundleDir . DIRECTORY_SEPARATOR . 'offsite_receipt.json',
                json_encode($receipt, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)
            );

            return $receipt;
        } catch (\Throwable $e) {
            $safeMessage = $this->redactSecrets($e->getMessage());
            Log::error('Offsite backup upload failed', [
                'bundle' => $bundleName,
                'disk' => $diskName,
                'error' => $safeMessage,
            ]);

            throw new RuntimeException("Offsite backup failed: {$safeMessage}", 0, $e);
        }
    }

    /**
     * Redact credentials, keys, tokens, and AWS signatures from error strings.
     */
    public function redactSecrets(string $message): string
    {
        $secrets = array_filter([
            (string) config('filesystems.disks.s3.key', ''),
            (string) config('filesystems.disks.s3.secret', ''),
            (string) config('backup.encryption.key', ''),
            (string) config('app.key', ''),
            (string) config('monitoring.alerts.webhook_token', ''),
        ], fn (string $v): bool => strlen($v) >= 6);

        $sanitized = str_replace($secrets, '[REDACTED]', $message);

        $sanitized = (string) preg_replace(
            '/(X-Amz-Signature|Credential|Signature|Authorization|Bearer|aws_secret_access_key|aws_access_key_id)\s*[:=]\s*[^\s,;]+/i',
            '$1=[REDACTED]',
            $sanitized
        );

        return $sanitized;
    }

    /**
     * @return array<string, mixed>
     */
    private function loadAndVerifyManifest(string $manifestPath): array
    {
        $raw = file_get_contents($manifestPath);
        $manifest = is_string($raw) ? json_decode($raw, true) : null;
        if (! is_array($manifest)) {
            throw new RuntimeException('Offsite upload rejected: manifest.json is invalid JSON.');
        }

        $encryptionEnabled = (bool) ($manifest['encryption']['enabled'] ?? false);
        if ($encryptionEnabled) {
            $rawKey = (string) config('backup.encryption.key', '');
            if ($rawKey === '' || $this->encryption->parseKey($rawKey) === null || ! $this->encryption->verifyManifestSignature($manifest, $rawKey)) {
                throw new RuntimeException('Offsite upload rejected: manifest HMAC verification failed.');
            }
        }

        return $manifest;
    }

    /**
     * @param  array<string, mixed>  $manifest
     * @return list<string>
     */
    private function collectBundleFiles(string $bundleDir, array $manifest): array
    {
        $files = [$bundleDir . DIRECTORY_SEPARATOR . 'manifest.json'];

        if (! empty($manifest['encryption']['enabled'])) {
            $encryptedFiles = $manifest['encryption']['encrypted_files'] ?? [];
            foreach ($encryptedFiles as $meta) {
                if (! is_array($meta) || empty($meta['file'])) {
                    continue;
                }
                $path = $bundleDir . DIRECTORY_SEPARATOR . basename((string) $meta['file']);
                if (! is_file($path)) {
                    throw new RuntimeException('Offsite upload rejected: encrypted artifact missing: ' . basename($path));
                }
                $files[] = $path;
            }
        } else {
            foreach (['database.sql', 'public_uploads.tar.gz', 'private_uploads.tar.gz'] as $candidate) {
                $path = $bundleDir . DIRECTORY_SEPARATOR . $candidate;
                if (is_file($path)) {
                    $files[] = $path;
                }
            }
        }

        return $files;
    }

    private function uploadAndVerifyObject(
        ?Filesystem $disk,
        string $diskName,
        string $localPath,
        string $remoteKey,
        int $localSize,
        string $localSha256,
        int $maxRetries,
        bool $verifyChecksum
    ): void {
        $lastException = null;

        for ($attempt = 1; $attempt <= $maxRetries; $attempt++) {
            try {
                $this->putObject($disk, $diskName, $remoteKey, $localPath);

                if (! $this->isRemoteObjectVerified($disk, $diskName, $remoteKey, $localSize, $localSha256, $verifyChecksum)) {
                    throw new RuntimeException("Post-upload verification failed for {$remoteKey}");
                }

                return;
            } catch (\Throwable $e) {
                $lastException = $e;
            }
        }

        throw new RuntimeException(
            'Upload failed after ' . $maxRetries . ' attempt(s): ' . ($lastException?->getMessage() ?? 'unknown error'),
            0,
            $lastException
        );
    }

    private function isRemoteObjectVerified(
        ?Filesystem $disk,
        string $diskName,
        string $remoteKey,
        int $expectedSize,
        string $expectedSha256,
        bool $verifyChecksum
    ): bool {
        if (! $this->objectExists($disk, $diskName, $remoteKey)) {
            return false;
        }

        $remoteSize = $this->objectSize($disk, $diskName, $remoteKey);
        if ($remoteSize !== $expectedSize) {
            return false;
        }

        if (! $verifyChecksum) {
            return true;
        }

        // Download object to a temporary local file and compute SHA-256 locally (never trust ETag).
        $tmpFile = tempnam(sys_get_temp_dir(), 'sentravax_offsite_verify_');
        if ($tmpFile === false) {
            throw new RuntimeException('Unable to create temporary file for offsite checksum verification.');
        }

        try {
            $contents = $this->getObject($disk, $diskName, $remoteKey);
            if ($contents === null || file_put_contents($tmpFile, $contents) === false) {
                return false;
            }

            $remoteSha256 = hash_file('sha256', $tmpFile);

            return is_string($remoteSha256) && hash_equals($expectedSha256, $remoteSha256);
        } finally {
            if (is_file($tmpFile)) {
                @unlink($tmpFile);
            }
        }
    }

    /**
     * Resolve Laravel Storage disk when available (e.g. Storage::fake or Flysystem S3),
     * or return null to use native SigV4 HTTP client for S3-compatible endpoints.
     */
    private function resolveStorageDisk(string $diskName): ?Filesystem
    {
        try {
            return Storage::disk($diskName);
        } catch (\Throwable $e) {
            $driver = config("filesystems.disks.{$diskName}.driver");
            if ($driver === 's3') {
                return null;
            }

            throw $e;
        }
    }

    private function putObject(?Filesystem $disk, string $diskName, string $remoteKey, string $localPath): void
    {
        $contents = file_get_contents($localPath);
        if ($contents === false) {
            throw new RuntimeException('Failed reading local backup file for upload.');
        }

        if ($disk !== null) {
            $ok = $disk->put($remoteKey, $contents);
            if (! $ok) {
                throw new RuntimeException("Storage disk [{$diskName}] failed writing {$remoteKey}");
            }

            return;
        }

        $response = $this->sendS3SignedRequest('PUT', $diskName, $remoteKey, $contents);
        if (! $response->successful()) {
            throw new RuntimeException("S3 PUT {$remoteKey} failed with HTTP {$response->status()}");
        }
    }

    private function objectExists(?Filesystem $disk, string $diskName, string $remoteKey): bool
    {
        if ($disk !== null) {
            return $disk->exists($remoteKey);
        }

        $response = $this->sendS3SignedRequest('HEAD', $diskName, $remoteKey);

        return $response->successful();
    }

    private function objectSize(?Filesystem $disk, string $diskName, string $remoteKey): ?int
    {
        if ($disk !== null) {
            return $disk->exists($remoteKey) ? (int) $disk->size($remoteKey) : null;
        }

        $response = $this->sendS3SignedRequest('HEAD', $diskName, $remoteKey);
        if (! $response->successful()) {
            return null;
        }

        $length = $response->header('Content-Length');

        return is_numeric($length) ? (int) $length : null;
    }

    private function getObject(?Filesystem $disk, string $diskName, string $remoteKey): ?string
    {
        if ($disk !== null) {
            return $disk->get($remoteKey);
        }

        $response = $this->sendS3SignedRequest('GET', $diskName, $remoteKey);

        return $response->successful() ? $response->body() : null;
    }

    /**
     * Send an AWS Signature Version 4 signed request to an S3-compatible endpoint.
     */
    private function sendS3SignedRequest(string $method, string $diskName, string $remoteKey, string $body = ''): \Illuminate\Http\Client\Response
    {
        $cfg = (array) config("filesystems.disks.{$diskName}", []);
        $accessKey = (string) ($cfg['key'] ?? '');
        $secretKey = (string) ($cfg['secret'] ?? '');
        $region = (string) ($cfg['region'] ?? 'us-east-1');
        $bucket = (string) ($cfg['bucket'] ?? '');
        $endpoint = rtrim((string) ($cfg['endpoint'] ?? "https://s3.{$region}.amazonaws.com"), '/');
        $pathStyle = (bool) ($cfg['use_path_style_endpoint'] ?? false);
        $timeout = max(5, (int) config('backup.offsite.timeout_seconds', 120));

        if ($accessKey === '' || $secretKey === '' || $bucket === '') {
            throw new RuntimeException('S3 offsite configuration incomplete (bucket, key, or secret missing).');
        }

        $parsed = parse_url($endpoint);
        $scheme = $parsed['scheme'] ?? 'https';
        $hostHeader = $parsed['host'] ?? '';
        if (! empty($parsed['port'])) {
            $hostHeader .= ':' . $parsed['port'];
        }

        $encodedKey = implode('/', array_map('rawurlencode', explode('/', ltrim($remoteKey, '/'))));
        if ($pathStyle || ! str_contains($hostHeader, 'amazonaws.com')) {
            $canonicalUri = '/' . rawurlencode($bucket) . '/' . $encodedKey;
            $url = "{$scheme}://{$hostHeader}{$canonicalUri}";
        } else {
            $hostHeader = "{$bucket}.{$hostHeader}";
            $canonicalUri = '/' . $encodedKey;
            $url = "{$scheme}://{$hostHeader}{$canonicalUri}";
        }

        $amzDate = gmdate('Ymd\THis\Z');
        $dateStamp = gmdate('Ymd');
        $payloadHash = hash('sha256', $body);

        $canonicalHeaders = "host:{$hostHeader}\nx-amz-content-sha256:{$payloadHash}\nx-amz-date:{$amzDate}\n";
        $signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
        $canonicalRequest = implode("\n", [
            strtoupper($method),
            $canonicalUri,
            '',
            $canonicalHeaders,
            $signedHeaders,
            $payloadHash,
        ]);

        $credentialScope = "{$dateStamp}/{$region}/s3/aws4_request";
        $stringToSign = implode("\n", [
            'AWS4-HMAC-SHA256',
            $amzDate,
            $credentialScope,
            hash('sha256', $canonicalRequest),
        ]);

        $kDate = hash_hmac('sha256', $dateStamp, 'AWS4' . $secretKey, true);
        $kRegion = hash_hmac('sha256', $region, $kDate, true);
        $kService = hash_hmac('sha256', 's3', $kRegion, true);
        $kSigning = hash_hmac('sha256', 'aws4_request', $kService, true);
        $signature = hash_hmac('sha256', $stringToSign, $kSigning);

        $authorization = "AWS4-HMAC-SHA256 Credential={$accessKey}/{$credentialScope}, SignedHeaders={$signedHeaders}, Signature={$signature}";

        $request = Http::timeout($timeout)->withHeaders([
            'Host' => $hostHeader,
            'x-amz-date' => $amzDate,
            'x-amz-content-sha256' => $payloadHash,
            'Authorization' => $authorization,
        ]);

        return match (strtoupper($method)) {
            'PUT' => $request->withBody($body, 'application/octet-stream')->put($url),
            'HEAD' => $request->head($url),
            'GET' => $request->get($url),
            default => throw new RuntimeException("Unsupported S3 HTTP method: {$method}"),
        };
    }
}
