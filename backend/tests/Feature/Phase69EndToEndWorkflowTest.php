<?php

namespace Tests\Feature;

use App\Models\EmergencyContact;
use App\Models\EmergencyDirectoryAuditLog;
use App\Models\HazardType;
use App\Models\Region;
use App\Models\Shelter;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

class Phase69EndToEndWorkflowTest extends TestCase
{
    use DatabaseTransactions;

    protected User $admin;
    protected User $intel;
    protected User $citizen;
    protected User $otherCitizen;
    protected HazardType $hazardType;
    protected Region $region;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::where('role', 'admin')->firstOrFail();
        $this->intel = User::where('role', 'intelligence')->firstOrFail();
        $this->citizen = User::where('role', 'user')->firstOrFail();
        $this->otherCitizen = User::factory()->create(['role' => 'user']);
        $this->hazardType = HazardType::firstOrFail();
        $this->region = Region::firstOrFail();
    }

    /**
     * Scenario A: User Create Report -> Tracking -> Ownership Isolation -> Intelligence Review -> Verify -> User Sees Updated Status.
     */
    public function test_scenario_a_community_report_end_to_end_with_ownership_isolation(): void
    {
        // 1. Citizen creates report
        $createRes = $this->actingAs($this->citizen, 'sanctum')->postJson('/api/v1/user/reports', [
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'E2E Banjir Drainase Meluap',
            'description' => 'Genangan air setinggi 35cm di depan jalan utama.',
            'latitude' => -6.2088,
            'longitude' => 106.8456,
        ]);
        $createRes->assertStatus(201)->assertJson(['success' => true]);
        $reportId = $createRes->json('data.id');
        $this->assertSame('pending', $createRes->json('data.status'));

        // 2. Citizen sees own report; another citizen is strictly forbidden
        $this->actingAs($this->citizen, 'sanctum')
            ->getJson("/api/v1/user/reports/{$reportId}")
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'pending');

        $otherRes = $this->actingAs($this->otherCitizen, 'sanctum')
            ->getJson("/api/v1/user/reports/{$reportId}");
        $this->assertContains($otherRes->getStatusCode(), [403, 404]);

        // 3. Public tracking works by high-entropy tracking code (not bare numeric ID)
        $trackingCode = $createRes->json('data.tracking_code');
        $this->getJson("/api/v1/public/reports/{$trackingCode}")
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'pending');

        // 4. Intelligence reviews queue and verifies report (human approval)
        $this->actingAs($this->intel, 'sanctum')
            ->getJson('/api/v1/intel/reports/queue')
            ->assertStatus(200);

        $verifyRes = $this->actingAs($this->intel, 'sanctum')
            ->postJson("/api/v1/intel/reports/{$reportId}/verify", [
                'status' => 'verified',
                'notes' => 'Terverifikasi oleh analis intelijen E2E.',
            ]);
        $verifyRes->assertStatus(200)->assertJson(['success' => true]);

        // 5. Citizen sees updated verified status
        $this->actingAs($this->citizen, 'sanctum')
            ->getJson("/api/v1/user/reports/{$reportId}")
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'verified');
    }

    /**
     * Scenario B: Admin Create Emergency Contact -> Add Channel -> Verify -> Publish -> Public Portal Visibility -> Audit Trail -> Delete.
     */
    public function test_scenario_b_emergency_directory_full_lifecycle_and_public_visibility(): void
    {
        $regencyRegion = Region::where('level', 'regency')->firstOrFail();
        $slug = 'bpbd-e2e-' . uniqid();
        $createRes = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/admin/emergency-contacts', [
            'name' => 'BPBD Uji E2E',
            'slug' => $slug,
            'category' => EmergencyContact::CATEGORY_DISASTER_MANAGEMENT,
            'scope' => EmergencyContact::SCOPE_REGENCY,
            'region_id' => $regencyRegion->id,
            'description' => 'Kontak uji E2E.',
        ]);
        $createRes->assertStatus(201);
        $contactId = $createRes->json('data.id');

        // Add active verified channel
        $chanRes = $this->actingAs($this->admin, 'sanctum')->postJson("/api/v1/admin/emergency-contacts/{$contactId}/channels", [
            'channel_type' => 'phone',
            'channel_classification' => 'emergency_hotline',
            'label' => 'Hotline E2E',
            'value' => '021-5550199',
            'is_primary' => true,
            'is_active' => true,
            'verification_status' => 'verified',
            'source_name' => 'Portal Resmi BPBD',
            'source_url' => 'https://bpbd.example.go.id/kontak',
        ]);
        $chanRes->assertStatus(201);

        // Draft/unverified contact must NOT appear on public portal
        $this->getJson("/api/v1/public/emergency-contacts/{$slug}")->assertStatus(404);

        // Verify then Publish
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/v1/admin/emergency-contacts/{$contactId}/verification", ['verification_status' => 'verified'])
            ->assertStatus(200);
        $this->actingAs($this->admin, 'sanctum')
            ->patchJson("/api/v1/admin/emergency-contacts/{$contactId}/publication", ['publication_status' => 'published'])
            ->assertStatus(200);

        // Public portal now exposes published & verified contact
        $this->getJson("/api/v1/public/emergency-contacts/{$slug}")
            ->assertStatus(200)
            ->assertJsonPath('data.slug', $slug);

        // Audit trail recorded via API
        $auditRes = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/v1/admin/emergency-contacts/{$contactId}/audit-logs");
        $auditRes->assertStatus(200);
        $this->assertGreaterThan(0, count($auditRes->json('data') ?? []));

        // Delete
        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/v1/admin/emergency-contacts/{$contactId}")
            ->assertStatus(200);
    }

    /**
     * Scenario C: Admin Create/Edit Shelter -> Unverified Hidden From Public -> Verify -> Public API Visible -> Delete.
     */
    public function test_scenario_c_shelter_verification_controls_public_visibility(): void
    {
        $createRes = $this->actingAs($this->admin, 'sanctum')->postJson('/api/v1/admin/shelters', [
            'region_id' => $this->region->id,
            'name' => 'Posko Uji E2E ' . uniqid(),
            'facility_type' => 'assembly_point',
            'address' => 'Jl. Uji Coba No. 10',
            'latitude' => -6.21,
            'longitude' => 106.85,
            'capacity' => 120,
            'current_occupancy' => 0,
            'operational_status' => 'open',
            'verification_status' => 'PENDING_VERIFICATION',
            'source_name' => 'Katalog Uji E2E',
        ]);
        $createRes->assertStatus(201);
        $shelterId = $createRes->json('data.id');

        // Unverified shelter MUST NOT appear on public detail
        $this->getJson("/api/v1/public/shelters/{$shelterId}")->assertStatus(404);

        // Admin verifies shelter
        $this->actingAs($this->admin, 'sanctum')
            ->putJson("/api/v1/admin/shelters/{$shelterId}", [
                'verification_status' => 'VERIFIED',
                'capacity' => 150,
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.verification_status', 'VERIFIED');

        // Now visible on public detail
        $this->getJson("/api/v1/public/shelters/{$shelterId}")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $shelterId);

        // Delete shelter
        $this->actingAs($this->admin, 'sanctum')
            ->deleteJson("/api/v1/admin/shelters/{$shelterId}")
            ->assertStatus(200);
    }

    /**
     * Scenario D: Intelligence Risk Evaluation & Alert Dispatch -> Public Active Alert Visibility.
     */
    public function test_scenario_d_alert_lifecycle_and_public_visibility(): void
    {
        $evalRes = $this->actingAs($this->intel, 'sanctum')->postJson('/api/v1/intel/risk/evaluate', [
            'latitude' => -6.2088,
            'longitude' => 106.8456,
            'region_id' => $this->region->id,
            'hazard_type_id' => $this->hazardType->id,
        ]);
        $evalRes->assertStatus(200)->assertJson(['success' => true]);

        $dispatchRes = $this->actingAs($this->intel, 'sanctum')->postJson('/api/v1/intel/alerts/dispatch', [
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Peringatan Uji E2E ' . uniqid(),
            'message' => 'Waspada peningkatan debit air di wilayah pantauan.',
            'alert_class' => 'warning',
            'broadcast_level' => 'regional',
            'status' => 'active',
            'starts_at' => now()->toIso8601String(),
            'expires_at' => now()->addHours(6)->toIso8601String(),
        ]);
        $dispatchRes->assertStatus(201)->assertJson(['success' => true]);
        $alertId = $dispatchRes->json('data.id');

        $this->getJson("/api/v1/public/alerts/{$alertId}")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $alertId);
    }

    /**
     * Scenario E: Login -> Session Validation -> Change Password -> Logout -> Re-login & Password Reset.
     */
    public function test_scenario_e_account_security_change_and_reset_password(): void
    {
        $testUser = User::factory()->create([
            'role' => 'user',
            'password' => Hash::make('OldPass123!'),
        ]);

        // 1. Login with initial password
        $this->postJson('/api/v1/auth/login', [
            'email' => $testUser->email,
            'password' => 'OldPass123!',
        ])->assertStatus(200);

        // 2. Change password while authenticated
        $this->actingAs($testUser, 'sanctum')->putJson('/api/v1/user/account/password', [
            'current_password' => 'OldPass123!',
            'password' => 'NewPass456!',
            'password_confirmation' => 'NewPass456!',
        ])->assertStatus(200);

        // 3. Old password fails, new password succeeds
        $this->postJson('/api/v1/auth/login', [
            'email' => $testUser->email,
            'password' => 'OldPass123!',
        ])->assertStatus(401);

        $this->postJson('/api/v1/auth/login', [
            'email' => $testUser->email,
            'password' => 'NewPass456!',
        ])->assertStatus(200);

        // 4. Password reset flow via broker token
        $this->postJson('/api/v1/auth/forgot-password', [
            'email' => $testUser->email,
        ])->assertStatus(200);

        $token = Password::broker()->createToken($testUser);
        $this->postJson('/api/v1/auth/reset-password', [
            'token' => $token,
            'email' => $testUser->email,
            'password' => 'ResetPass789!',
            'password_confirmation' => 'ResetPass789!',
        ])->assertStatus(200);

        $this->postJson('/api/v1/auth/login', [
            'email' => $testUser->email,
            'password' => 'ResetPass789!',
        ])->assertStatus(200);
    }
}
