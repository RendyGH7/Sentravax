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

    public function test_machine_token_rejects_invalid_abilities(): void
    {
        User::create([
            'name' => 'Machine Client',
            'email' => 'machine2@sentravax.id',
            'password' => Hash::make('SecretPass123!'),
            'role' => User::ROLE_USER,
            'email_verified_at' => now(),
        ]);

        $this->postJson('/api/v1/auth/token', [
            'email' => 'machine2@sentravax.id',
            'password' => 'SecretPass123!',
            'abilities' => ['superadmin:drop_db'],
        ])->assertStatus(422);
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
    }
}
