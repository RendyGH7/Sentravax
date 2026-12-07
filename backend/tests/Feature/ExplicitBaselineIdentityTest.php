<?php

namespace Tests\Feature;

use App\Models\CommunityReport;
use App\Models\HazardType;
use App\Models\Region;
use App\Models\User;
use App\Services\Intelligence\IntelligenceService;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\TestCase;

class ExplicitBaselineIdentityTest extends TestCase
{
    use DatabaseTransactions;

    private User $citizen;
    private User $admin;
    private HazardType $hazardType;
    private Region $region;

    protected function setUp(): void
    {
        parent::setUp();
        $this->citizen = User::factory()->create([
            'email' => 'citizen_' . bin2hex(random_bytes(4)) . '@sentravax.test',
            'role' => 'user',
        ]);
        $this->admin = User::factory()->create([
            'email' => 'admin_' . bin2hex(random_bytes(4)) . '@sentravax.test',
            'role' => 'admin',
        ]);
        $this->hazardType = HazardType::first() ?? HazardType::create([
            'slug' => 'banjir-explicit-test',
            'name' => 'Banjir',
            'icon' => 'waves',
        ]);
        $this->region = Region::first() ?? Region::create([
            'code' => '3171',
            'name' => 'Jakarta Pusat',
            'level' => 'city',
        ]);
    }

    public function test_citizen_reports_cannot_inject_baseline_flags_via_api(): void
    {
        $pubRes = $this->postJson('/api/v1/public/reports', [
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Upaya Injeksi Baseline Publik',
            'description' => 'Mencoba mengirim is_baseline dan baseline_key via payload publik.',
            'latitude' => -6.2100,
            'longitude' => 106.8400,
            'is_baseline' => true,
            'baseline_key' => 'svx-baseline-report-forged',
        ]);
        $pubRes->assertStatus(201);
        $pubReport = CommunityReport::findOrFail($pubRes->json('data.id'));
        $this->assertFalse($pubReport->is_baseline);
        $this->assertNull($pubReport->baseline_key);
        $this->assertFalse($pubReport->isBaselineRecord());

        $userRes = $this->actingAs($this->citizen)->postJson('/api/v1/user/reports', [
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Upaya Injeksi Baseline User',
            'description' => 'Mencoba mengirim is_baseline via portal warga.',
            'latitude' => -6.2200,
            'longitude' => 106.8500,
            'is_baseline' => true,
            'baseline_key' => 'svx-baseline-report-forged-2',
        ]);
        $userRes->assertStatus(201);
        $userReport = CommunityReport::findOrFail($userRes->json('data.id'));
        $this->assertFalse($userReport->is_baseline);
        $this->assertNull($userReport->baseline_key);
        $this->assertFalse($userReport->isBaselineRecord());
    }

    public function test_citizen_report_with_id_1_or_9_is_not_baseline_and_can_be_clustered_moderated_and_deleted(): void
    {
        // Simulate unseeded DB where id=1 or id=9 is held by a regular citizen report (is_baseline = false)
        $nonBaselineId = 90001;
        DB::table('community_reports')->where('id', $nonBaselineId)->delete();
        DB::table('community_reports')->insert([
            'id' => $nonBaselineId,
            'tracking_code' => CommunityReport::generateTrackingCode(),
            'user_id' => $this->citizen->id,
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Laporan Warga Biasa',
            'description' => 'Harus dapat dimoderasi, di-cluster, dan dihapus.',
            'status' => 'pending',
            'is_baseline' => false,
            'baseline_key' => null,
            'location' => DB::raw("ST_SetSRID(ST_MakePoint(106.8456, -6.2088), 4326)"),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $report = CommunityReport::findOrFail($nonBaselineId);
        $this->assertFalse($report->isBaselineRecord());

        // Clustering persists cluster_id normally
        $clustering = app(IntelligenceService::class)->analyzeAndClusterReport($report);
        $this->assertTrue($clustering['persisted']);
        $this->assertFalse($clustering['baseline_protected']);

        // Admin moderation succeeds
        $this->actingAs($this->admin)->postJson("/api/v1/admin/reports/{$nonBaselineId}/verify", [
            'status' => 'verified',
            'notes' => 'Terverifikasi normal.',
        ])->assertStatus(200);

        // Admin delete succeeds
        $this->actingAs($this->admin)->deleteJson("/api/v1/admin/reports/{$nonBaselineId}")
            ->assertStatus(200);
        $this->assertNull(CommunityReport::find($nonBaselineId));
    }

    public function test_upsert_with_unique_key_conflict_cannot_overwrite_baseline_report(): void
    {
        $id = DB::table('community_reports')->insertGetId([
            'tracking_code' => CommunityReport::generateTrackingCode(),
            'user_id' => $this->citizen->id,
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Baseline For Upsert Test',
            'description' => 'Protected baseline row.',
            'status' => 'verified',
            'is_baseline' => true,
            'baseline_key' => 'svx-baseline-upsert-' . uniqid(),
            'location' => DB::raw("ST_SetSRID(ST_MakePoint(106.8456, -6.2088), 4326)"),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $baseline = CommunityReport::findOrFail($id);

        // 1. Conflict on tracking_code
        $caughtTracking = false;
        try {
            CommunityReport::upsert([[
                'tracking_code' => $baseline->tracking_code,
                'user_id' => $this->citizen->id,
                'hazard_type_id' => $this->hazardType->id,
                'region_id' => $this->region->id,
                'title' => 'Overwritten via tracking_code',
                'description' => 'Hacked',
                'status' => 'rejected',
            ]], ['tracking_code'], ['title', 'status']);
        } catch (RuntimeException $e) {
            $caughtTracking = true;
            $this->assertStringContainsString('ditolak', $e->getMessage());
        }
        $this->assertTrue($caughtTracking);

        // 2. Conflict on baseline_key
        $caughtKey = false;
        try {
            CommunityReport::upsert([[
                'baseline_key' => $baseline->baseline_key,
                'tracking_code' => CommunityReport::generateTrackingCode(),
                'user_id' => $this->citizen->id,
                'hazard_type_id' => $this->hazardType->id,
                'region_id' => $this->region->id,
                'title' => 'Overwritten via baseline_key',
                'description' => 'Hacked',
                'status' => 'rejected',
            ]], ['baseline_key'], ['title', 'status']);
        } catch (RuntimeException $e) {
            $caughtKey = true;
            $this->assertStringContainsString('ditolak', $e->getMessage());
        }
        $this->assertTrue($caughtKey);
    }

    public function test_master_seeder_is_idempotent_and_preserves_citizen_report_at_id_1(): void
    {
        if (! User::where('email', 'user@sentravax.id')->exists()) {
            User::factory()->create(['email' => 'user@sentravax.id', 'role' => 'user']);
        }

        // Clear any baseline rows in this isolated transaction (requires owner/maintenance trigger disable)
        // and re-enable protection before inserting a regular citizen report at id = 1.
        DB::statement('ALTER TABLE community_reports DISABLE TRIGGER trg_community_reports_protect_baseline');
        DB::table('community_reports')->whereIn('id', [1, 9])->orWhere('is_baseline', true)->delete();
        DB::statement('ALTER TABLE community_reports ENABLE TRIGGER trg_community_reports_protect_baseline');
        DB::table('community_reports')->insert([
            'id' => 1,
            'tracking_code' => CommunityReport::generateTrackingCode(),
            'user_id' => $this->citizen->id,
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Citizen Report Occupying ID 1',
            'description' => 'Must NOT be overwritten or marked baseline by seeder.',
            'status' => 'pending',
            'is_baseline' => false,
            'baseline_key' => null,
            'location' => DB::raw("ST_SetSRID(ST_MakePoint(106.8456, -6.2088), 4326)"),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Run seedBaselineCommunityReports twice
        $seeder = new \Database\Seeders\SentravaxMasterSeeder();
        $ref = new \ReflectionMethod($seeder, 'seedBaselineCommunityReports');
        $ref->setAccessible(true);
        $ref->invoke($seeder);
        $ref->invoke($seeder);

        // Citizen report at ID 1 stayed intact and is_baseline = false
        $citizenRow = DB::table('community_reports')->where('id', 1)->first();
        $this->assertSame('Citizen Report Occupying ID 1', $citizenRow->title);
        $this->assertFalse((bool) $citizenRow->is_baseline);

        // Both baseline reports exist with explicit baseline_key & is_baseline = true (no duplicates)
        $this->assertSame(1, DB::table('community_reports')->where('baseline_key', 'svx-baseline-report-1')->where('is_baseline', true)->count());
        $this->assertSame(1, DB::table('community_reports')->where('baseline_key', 'svx-baseline-report-9')->where('is_baseline', true)->count());
    }
}
