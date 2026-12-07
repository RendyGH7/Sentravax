<?php

namespace App\Services\Monitoring;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class OperationalAlertService
{
    /**
     * Dispatch an operational alert via configured channels (webhook and/or email)
     * with bounded retries, cooldown deduplication, and non-fatal failure handling.
     *
     * @param  array<string, mixed>  $context
     * @return array<string, mixed>
     */
    public function notify(string $eventKey, string $severity, string $title, string $message, array $context = []): array
    {
        if (! config('monitoring.alerts.enabled', false)) {
            return ['status' => 'disabled', 'channels' => []];
        }

        if ($this->isInCooldown($eventKey, $severity)) {
            return ['status' => 'suppressed_cooldown', 'channels' => []];
        }

        $payload = [
            'event' => $eventKey,
            'severity' => strtoupper($severity),
            'title' => $title,
            'message' => $this->redactSecrets($message),
            'environment' => config('app.env'),
            'timestamp' => now()->toIso8601String(),
            'context' => $this->sanitizeContext($context),
        ];

        $results = [];
        $webhookUrl = trim((string) config('monitoring.alerts.webhook_url', ''));
        if ($webhookUrl !== '') {
            $results['webhook'] = $this->sendWebhook($webhookUrl, $payload);
        }

        $email = trim((string) config('monitoring.alerts.email', ''));
        if ($email !== '') {
            $results['email'] = $this->sendEmail($email, $payload);
        }

        if ($results !== []) {
            $this->recordCooldown($eventKey, $severity);
        }

        return [
            'status' => $results === [] ? 'no_channels_configured' : 'dispatched',
            'channels' => $results,
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function sendWebhook(string $url, array $payload): string
    {
        $timeout = max(1, (int) config('monitoring.alerts.timeout_seconds', 5));
        $maxRetries = max(0, (int) config('monitoring.alerts.max_retries', 2));
        $token = trim((string) config('monitoring.alerts.webhook_token', ''));

        try {
            $request = Http::timeout($timeout)->retry($maxRetries, 100, null, false);
            if ($token !== '') {
                $request = $request->withToken($token);
            }

            $response = $request->post($url, $payload);
            if ($response->successful()) {
                return 'sent';
            }

            Log::warning('Operational alert webhook returned non-2xx status', [
                'event' => $payload['event'],
                'status' => $response->status(),
            ]);

            return 'failed_http_' . $response->status();
        } catch (\Throwable $e) {
            Log::warning('Operational alert webhook delivery failed', [
                'event' => $payload['event'],
                'error' => $this->redactSecrets($e->getMessage()),
            ]);

            return 'failed_exception';
        }
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function sendEmail(string $recipient, array $payload): string
    {
        try {
            $subject = sprintf('[SENTRAVAX %s] %s', $payload['severity'], $payload['title']);
            $body = implode("\n", [
                "Event: {$payload['event']}",
                "Severity: {$payload['severity']}",
                "Environment: {$payload['environment']}",
                "Time: {$payload['timestamp']}",
                '',
                $payload['message'],
            ]);

            Mail::raw($body, function ($msg) use ($recipient, $subject): void {
                $msg->to($recipient)->subject($subject);
            });

            return 'sent';
        } catch (\Throwable $e) {
            Log::warning('Operational alert email delivery failed', [
                'event' => $payload['event'],
                'error' => $this->redactSecrets($e->getMessage()),
            ]);

            return 'failed_exception';
        }
    }

    private function isInCooldown(string $eventKey, string $severity): bool
    {
        $cooldownMinutes = max(0, (int) config('monitoring.alerts.cooldown_minutes', 30));
        if ($cooldownMinutes === 0) {
            return false;
        }

        $cooldowns = $this->readCooldowns();
        $key = "{$eventKey}:{$severity}";
        $lastSent = $cooldowns[$key] ?? null;
        if (! is_string($lastSent)) {
            return false;
        }

        return \Carbon\Carbon::parse($lastSent)->diffInMinutes(now()) < $cooldownMinutes;
    }

    private function recordCooldown(string $eventKey, string $severity): void
    {
        $stateDir = (string) config('monitoring.state_dir', storage_path('app/monitoring'));
        if (! is_dir($stateDir)) {
            @mkdir($stateDir, 0750, true);
        }

        $cooldowns = $this->readCooldowns();
        $cooldowns["{$eventKey}:{$severity}"] = now()->toIso8601String();
        @file_put_contents(
            $stateDir . DIRECTORY_SEPARATOR . 'alert_cooldowns.json',
            json_encode($cooldowns, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)
        );
    }

    /**
     * @return array<string, string>
     */
    private function readCooldowns(): array
    {
        $path = (string) config('monitoring.state_dir', storage_path('app/monitoring'))
            . DIRECTORY_SEPARATOR . 'alert_cooldowns.json';
        if (! is_file($path)) {
            return [];
        }

        $decoded = json_decode((string) file_get_contents($path), true);

        return is_array($decoded) ? $decoded : [];
    }

    /**
     * @param  array<string, mixed>  $context
     * @return array<string, mixed>
     */
    private function sanitizeContext(array $context): array
    {
        $blockedKeys = ['key', 'secret', 'token', 'password', 'app_key', 'encryption_key', 'authorization'];
        $clean = [];

        foreach ($context as $k => $v) {
            $lower = strtolower((string) $k);
            $isSensitive = false;
            foreach ($blockedKeys as $blocked) {
                if (str_contains($lower, $blocked)) {
                    $isSensitive = true;
                    break;
                }
            }

            if ($isSensitive) {
                continue;
            }

            $clean[$k] = is_string($v) ? $this->redactSecrets($v) : $v;
        }

        return $clean;
    }

    private function redactSecrets(string $text): string
    {
        $secrets = array_filter([
            (string) config('app.key', ''),
            (string) config('backup.encryption.key', ''),
            (string) config('filesystems.disks.s3.key', ''),
            (string) config('filesystems.disks.s3.secret', ''),
            (string) config('monitoring.alerts.webhook_token', ''),
        ], fn (string $v): bool => strlen($v) >= 6);

        return str_replace($secrets, '[REDACTED]', $text);
    }
}
