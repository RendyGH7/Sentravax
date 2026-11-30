<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class Phase80ProductionHardeningTest extends TestCase
{
    use DatabaseTransactions;

    public function test_api_responses_include_standard_security_headers(): void
    {
        $response = $this->getJson('/api/v1/health');

        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $response->assertHeader('X-Frame-Options', 'DENY');
        $response->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        $this->assertNotEmpty($response->headers->get('Permissions-Policy'));
    }

    public function test_machine_token_supports_scoped_abilities_and_revocation(): void
    {
        $user = User::create([
            'name' => 'Machine Client',
            'email' => 'machine@sentravax.id',
            'password' => Hash::make('SecretPass123!'),
            'role' => User::ROLE_USER,
            'email_verified_at' => now(),
        ]);

        $issue = $this->postJson('/api/v1/auth/token', [
            'email' => 'machine@sentravax.id',
            'password' => 'SecretPass123!',
            'device_name' => 'cli-sync',
            'abilities' => ['read'],
        ]);

        $issue->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.abilities', ['read']);

        $token = $issue->json('data.token');
        $this->assertNotEmpty($token);

        // Authenticated request with bearer token succeeds
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/v1/auth/me')
            ->assertOk();

        // Revoke current token
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->postJson('/api/v1/auth/token/revoke')
            ->assertOk()
            ->assertJsonPath('success', true);

        // Clear cached guard user so subsequent request re-validates token from DB
        $this->app['auth']->forgetGuards();

        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/v1/auth/me')
            ->assertUnauthorized();
    }

    public function test_machine_token_rejects_invalid_and_wildcard_abilities(): void
    {
        User::create([
            'name' => 'Machine Client',
            'email' => 'machine2@sentravax.id',
            'password' => Hash::make('SecretPass123!'),
            'role' => User::ROLE_USER,
            'email_verified_at' => now(),
        ]);

        // Reject arbitrary invalid ability
        $this->postJson('/api/v1/auth/token', [
            'email' => 'machine2@sentravax.id',
            'password' => 'SecretPass123!',
            'abilities' => ['superadmin:drop_db'],
        ])->assertStatus(422);

        // Reject wildcard '*' ability
        $this->postJson('/api/v1/auth/token', [
            'email' => 'machine2@sentravax.id',
            'password' => 'SecretPass123!',
            'abilities' => ['*'],
        ])->assertStatus(422);

        // Reject 'sync' ability for non-admin role
        $this->postJson('/api/v1/auth/token', [
            'email' => 'machine2@sentravax.id',
            'password' => 'SecretPass123!',
            'abilities' => ['sync'],
        ])->assertForbidden()
          ->assertJsonPath('error', 'FORBIDDEN_TOKEN_ABILITY');

        // Default omitted abilities falls back to least-privilege ['read']
        $this->postJson('/api/v1/auth/token', [
            'email' => 'machine2@sentravax.id',
            'password' => 'SecretPass123!',
        ])->assertOk()
          ->assertJsonPath('data.abilities', ['read']);
    }

    public function test_cors_config_parses_cors_allowed_origins_env(): void
    {
        $prev = getenv('CORS_ALLOWED_ORIGINS');
        putenv('CORS_ALLOWED_ORIGINS=https://sentravax.id, https://app.sentravax.id');

        try {
            $cors = require base_path('config/cors.php');
            $this->assertContains('https://sentravax.id', $cors['allowed_origins']);
            $this->assertContains('https://app.sentravax.id', $cors['allowed_origins']);
        } finally {
            putenv($prev === false ? 'CORS_ALLOWED_ORIGINS' : "CORS_ALLOWED_ORIGINS={$prev}");
        }
    }

    public function test_dev_baseline_command_refuses_to_run_in_production(): void
    {
        $this->app['env'] = 'production';

        $this->artisan('db:ensure-baseline')
            ->assertExitCode(1);

        $this->artisan('db:baseline')
            ->assertExitCode(1);
    }

    public function test_read_only_machine_token_cannot_perform_write_or_sync(): void
    {
        User::create([
            'name' => 'Admin Token Client',
            'email' => 'admin_tok@sentravax.go.id',
            'password' => Hash::make('SecretPass123!'),
            'role' => User::ROLE_ADMIN,
            'email_verified_at' => now(),
        ]);

        $issue = $this->postJson('/api/v1/auth/token', [
            'email' => 'admin_tok@sentravax.go.id',
            'password' => 'SecretPass123!',
            'abilities' => ['read'],
        ])->assertOk();

        $token = $issue->json('data.token');

        // Read allowed
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/v1/user/reports')
            ->assertOk();

        // Write blocked (403 INSUFFICIENT_TOKEN_ABILITY)
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->postJson('/api/v1/user/reports', [])
            ->assertForbidden()
            ->assertJsonPath('error', 'INSUFFICIENT_TOKEN_ABILITY');

        // Sync blocked (403 INSUFFICIENT_TOKEN_ABILITY)
        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->postJson('/api/v1/admin/data-sources/1/sync')
            ->assertForbidden()
            ->assertJsonPath('error', 'INSUFFICIENT_TOKEN_ABILITY');
    }

    public function test_unauthorized_machine_token_issuance_returns_401(): void
    {
        $this->postJson('/api/v1/auth/token', [
            'email' => 'nonexistent@sentravax.id',
            'password' => 'WrongPass!',
        ])->assertUnauthorized()
          ->assertJsonPath('error', 'INVALID_CREDENTIALS');
    }

    public function test_cors_allows_configured_origin_and_rejects_untrusted_origin(): void
    {
        // Allowed preflight
        $allowed = $this->withHeaders([
            'Origin' => 'http://localhost:5173',
            'Access-Control-Request-Method' => 'GET',
        ])->options('/api/v1/public/overview');
        $allowed->assertHeader('Access-Control-Allow-Origin', 'http://localhost:5173');
        $allowed->assertHeader('Access-Control-Allow-Credentials', 'true');

        // Rejected untrusted origin
        $rejected = $this->withHeaders([
            'Origin' => 'https://evil-attacker.example',
        ])->getJson('/api/v1/public/overview');
        $this->assertNull($rejected->headers->get('Access-Control-Allow-Origin'));
    }

    public function test_web_responses_also_include_security_headers(): void
    {
        $response = $this->get('/up');
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $response->assertHeader('X-Frame-Options', 'DENY');
        $response->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    }

    public function test_backup_command_returns_non_zero_when_pg_dump_missing(): void
    {
        $prev = getenv('PG_DUMP_PATH');
        putenv('PG_DUMP_PATH=/nonexistent/pg_dump_missing');

        try {
            $this->artisan('sentravax:backup')
                ->assertExitCode(1);
        } finally {
            putenv($prev === false ? 'PG_DUMP_PATH' : "PG_DUMP_PATH={$prev}");
        }
    }
}
