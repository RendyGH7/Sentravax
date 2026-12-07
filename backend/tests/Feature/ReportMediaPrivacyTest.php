<?php

namespace Tests\Feature;

use App\Models\CommunityReport;
use App\Models\HazardType;
use App\Models\Region;
use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ReportMediaPrivacyTest extends TestCase
{
    use DatabaseTransactions;

    private User $owner;
    private User $otherUser;
    private User $admin;
    private User $intelligence;
    private HazardType $hazardType;
    private Region $region;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = User::factory()->create(['email' => 'owner_' . bin2hex(random_bytes(4)) . '@sentravax.test', 'role' => 'user']);
        $this->otherUser = User::factory()->create(['email' => 'other_' . bin2hex(random_bytes(4)) . '@sentravax.test', 'role' => 'user']);
        $this->admin = User::factory()->create(['email' => 'admin_' . bin2hex(random_bytes(4)) . '@sentravax.test', 'role' => 'admin']);
        $this->intelligence = User::factory()->create(['email' => 'intel_' . bin2hex(random_bytes(4)) . '@sentravax.test', 'role' => 'intelligence']);

        $this->hazardType = HazardType::first() ?? HazardType::create([
            'slug' => 'banjir-test',
            'name' => 'Banjir Uji',
            'icon' => 'waves',
        ]);

        $this->region = Region::first() ?? Region::create([
            'code' => '3171',
            'name' => 'Jakarta Pusat',
            'level' => 'city',
        ]);
    }

    private function createDummyJpegOnDisk(string $disk, string $relativePath): void
    {
        $img = imagecreatetruecolor(16, 16);
        ob_start();
        imagejpeg($img, null, 85);
        $bytes = ob_get_clean();
        imagedestroy($img);

        Storage::disk($disk)->put($relativePath, $bytes);
    }

    private function insertReport(array $overrides = []): int
    {
        return DB::table('community_reports')->insertGetId(array_merge([
            'tracking_code' => CommunityReport::generateTrackingCode(),
            'user_id' => $this->owner->id,
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Laporan Uji Privasi Media',
            'description' => 'Pengujian akses foto laporan terotorisasi.',
            'photo_path' => null,
            'status' => 'pending',
            'location' => DB::raw("ST_SetSRID(ST_MakePoint(106.8456, -6.2088), 4326)"),
            'created_at' => now(),
            'updated_at' => now(),
        ], $overrides));
    }

    public function test_public_and_user_uploads_are_stored_on_private_local_disk_only(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        $publicFile = UploadedFile::fake()->image('public_flood.jpg', 120, 120);
        $publicRes = $this->post('/api/v1/public/reports', [
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Laporan Publik Dengan Foto',
            'description' => 'Air menggenang setinggi 40cm di jalan raya.',
            'latitude' => -6.2088,
            'longitude' => 106.8456,
            'photo' => $publicFile,
        ]);

        $publicRes->assertStatus(201);
        $this->assertNull($publicRes->json('data.photo_url'));

        $publicReportId = $publicRes->json('data.id');
        $publicReport = CommunityReport::findOrFail($publicReportId);
        $this->assertNotNull($publicReport->photo_path);
        Storage::disk('local')->assertExists($publicReport->photo_path);
        Storage::disk('public')->assertMissing($publicReport->photo_path);

        $userFile = UploadedFile::fake()->image('user_flood.png', 120, 120);
        $userRes = $this->actingAs($this->owner)->post('/api/v1/user/reports', [
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Laporan Warga Dengan Foto',
            'description' => 'Genangan di perumahan warga.',
            'latitude' => -6.2088,
            'longitude' => 106.8456,
            'photo' => $userFile,
        ]);

        $userRes->assertStatus(201);
        $userReport = CommunityReport::findOrFail($userRes->json('data.id'));
        $this->assertSame("/api/v1/media/reports/{$userReport->id}/photo", $userRes->json('data.photo_url'));
        Storage::disk('local')->assertExists($userReport->photo_path);
        Storage::disk('public')->assertMissing($userReport->photo_path);
    }

    public function test_guest_cannot_access_pending_rejected_or_verified_report_photos(): void
    {
        Storage::fake('local');

        foreach (['pending', 'rejected', 'verified'] as $status) {
            $path = "community_reports/guest_block_{$status}.jpg";
            $this->createDummyJpegOnDisk('local', $path);
            $trackingCode = CommunityReport::generateTrackingCode();
            $reportId = $this->insertReport([
                'tracking_code' => $trackingCode,
                'status' => $status,
                'photo_path' => $path,
            ]);

            $trackRes = $this->getJson("/api/v1/public/reports/{$trackingCode}");
            $trackRes->assertStatus(200);
            $this->assertNull($trackRes->json('data.photo_url'));
            $this->assertArrayNotHasKey('photo_path', $trackRes->json('data'));

            $mediaRes = $this->getJson("/api/v1/media/reports/{$reportId}/photo");
            $mediaRes->assertStatus(401);
        }
    }

    public function test_admin_intelligence_and_owner_can_access_photo_while_other_user_is_forbidden(): void
    {
        Storage::fake('local');
        $path = 'community_reports/authorized_evidence.jpg';
        $this->createDummyJpegOnDisk('local', $path);

        $reportId = $this->insertReport(['photo_path' => $path]);

        foreach ([$this->admin, $this->intelligence, $this->owner] as $actor) {
            $res = $this->actingAs($actor)->get("/api/v1/media/reports/{$reportId}/photo");
            $res->assertStatus(200);
            $res->assertHeader('Content-Type', 'image/jpeg');
            $res->assertHeader('X-Content-Type-Options', 'nosniff');
            $this->assertStringContainsString('no-store', (string) $res->headers->get('Cache-Control'));
        }

        $otherRes = $this->actingAs($this->otherUser)->getJson("/api/v1/media/reports/{$reportId}/photo");
        $otherRes->assertStatus(403);

        // Anonymous guest report (user_id = null) must also be forbidden to unrelated citizen users
        $anonReportId = $this->insertReport([
            'user_id' => null,
            'photo_path' => $path,
        ]);
        $anonRes = $this->actingAs($this->otherUser)->getJson("/api/v1/media/reports/{$anonReportId}/photo");
        $anonRes->assertStatus(403);
    }

    public function test_path_traversal_mime_spoofing_and_missing_file_are_safely_rejected(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        // 1. Path traversal attempt stored in DB
        $traversalId = $this->insertReport(['photo_path' => 'community_reports/../../.env']);
        $traversalRes = $this->actingAs($this->admin)->getJson("/api/v1/media/reports/{$traversalId}/photo");
        $traversalRes->assertStatus(400);
        $this->assertStringNotContainsString(storage_path(), $traversalRes->getContent());

        // 2. MIME spoofing (PHP/HTML payload named .jpg on disk)
        $spoofPath = 'community_reports/spoofed.jpg';
        Storage::disk('local')->put($spoofPath, '<?php echo "pwned"; ?>');
        $spoofId = $this->insertReport(['photo_path' => $spoofPath]);
        $spoofRes = $this->actingAs($this->admin)->getJson("/api/v1/media/reports/{$spoofId}/photo");
        $spoofRes->assertStatus(404);

        // 3. Missing file on both disks
        $missingId = $this->insertReport(['photo_path' => 'community_reports/nonexistent_evidence.jpg']);
        $missingRes = $this->actingAs($this->admin)->getJson("/api/v1/media/reports/{$missingId}/photo");
        $missingRes->assertStatus(404);
        $this->assertStringNotContainsString(storage_path(), $missingRes->getContent());
    }

    public function test_legacy_public_disk_photo_works_for_authorized_roles_and_migration_is_reversible(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        $legacyPath = 'community_reports/legacy_evidence.jpg';
        $this->createDummyJpegOnDisk('public', $legacyPath);

        $reportId = $this->insertReport(['photo_path' => $legacyPath]);

        // Authorized admin can still access legacy photo via media endpoint before migration
        $resBefore = $this->actingAs($this->admin)->get("/api/v1/media/reports/{$reportId}/photo");
        $resBefore->assertStatus(200);
        $resBefore->assertHeader('Content-Type', 'image/jpeg');

        // Execute migration + prune public
        $this->artisan('media:migrate-report-photos', ['--execute' => true, '--prune-public' => true])
            ->assertExitCode(0);

        Storage::disk('local')->assertExists($legacyPath);
        Storage::disk('public')->assertMissing($legacyPath);

        // Authorized admin can still access after migration
        $resAfter = $this->actingAs($this->admin)->get("/api/v1/media/reports/{$reportId}/photo");
        $resAfter->assertStatus(200);

        // Rollback restores file to public disk while preserving private copy
        $this->artisan('media:migrate-report-photos', ['--execute' => true, '--rollback' => true])
            ->assertExitCode(0);
        Storage::disk('public')->assertExists($legacyPath);
        Storage::disk('local')->assertExists($legacyPath);
    }

    public function test_direct_storage_community_reports_url_is_blocked_for_guests(): void
    {
        Storage::fake('public');
        $legacyPath = 'community_reports/direct_access_probe.jpg';
        $this->createDummyJpegOnDisk('public', $legacyPath);

        $this->get('/storage/community_reports/direct_access_probe.jpg')->assertStatus(404);
        $this->get('/storage/community_reports/nested/probe.png')->assertStatus(404);
    }

    public function test_report_status_changes_and_deletion_never_expose_private_media(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        $path = 'community_reports/lifecycle_evidence.jpg';
        $this->createDummyJpegOnDisk('local', $path);
        $trackingCode = CommunityReport::generateTrackingCode();

        $reportId = $this->insertReport([
            'tracking_code' => $trackingCode,
            'status' => 'pending',
            'photo_path' => $path,
        ]);

        // Verify via Admin
        $this->actingAs($this->admin)->postJson("/api/v1/admin/reports/{$reportId}/verify", [
            'status' => 'verified',
            'notes' => 'Terverifikasi oleh admin.',
        ])->assertStatus(200);

        $this->getJson("/api/v1/public/reports/{$trackingCode}")
            ->assertStatus(200)
            ->assertJsonPath('data.photo_url', null);
        Storage::disk('public')->assertMissing($path);

        // Reject via Intelligence
        $this->actingAs($this->intelligence)->postJson("/api/v1/intel/reports/{$reportId}/verify", [
            'status' => 'rejected',
            'notes' => 'Duplikat laporan.',
        ])->assertStatus(200);

        $this->getJson("/api/v1/public/reports/{$trackingCode}")
            ->assertStatus(200)
            ->assertJsonPath('data.photo_url', null);
        Storage::disk('public')->assertMissing($path);

        // Delete via Admin: private file is retained (not auto-deleted or moved to public)
        $this->actingAs($this->admin)->deleteJson("/api/v1/admin/reports/{$reportId}")
            ->assertStatus(200);

        Storage::disk('local')->assertExists($path);
        Storage::disk('public')->assertMissing($path);
        $this->actingAs($this->admin)->getJson("/api/v1/media/reports/{$reportId}/photo")->assertStatus(404);
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/v1/media/reports/{$reportId}/photo")->assertStatus(401);
    }

    public function test_migration_command_dry_run_idempotency_and_conflict_safety(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        $fileA = 'community_reports/mig_a.jpg';
        $this->createDummyJpegOnDisk('public', $fileA);

        // 1. Default dry-run does not move or copy
        $this->artisan('media:migrate-report-photos')->assertExitCode(0);
        Storage::disk('local')->assertMissing($fileA);
        Storage::disk('public')->assertExists($fileA);

        // 2. --execute without --prune-public keeps source intact
        $this->artisan('media:migrate-report-photos', ['--execute' => true])->assertExitCode(0);
        Storage::disk('local')->assertExists($fileA);
        Storage::disk('public')->assertExists($fileA);

        // 3. Re-running --execute is idempotent
        $this->artisan('media:migrate-report-photos', ['--execute' => true])->assertExitCode(0);
        Storage::disk('local')->assertExists($fileA);

        // 4. Destination conflict (different file in local) is NOT overwritten and fails safely
        $fileConflict = 'community_reports/conflict.jpg';
        Storage::disk('public')->put($fileConflict, 'public-bytes-v1');
        Storage::disk('local')->put($fileConflict, 'different-private-bytes-v2');

        $this->artisan('media:migrate-report-photos', ['--execute' => true, '--prune-public' => true])
            ->assertExitCode(1);

        $this->assertSame('different-private-bytes-v2', Storage::disk('local')->get($fileConflict));
        Storage::disk('public')->assertExists($fileConflict);
    }

    public function test_baseline_report_remains_immutable_and_clustering_is_non_blocking(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        // Ensure baseline record #1 exists in this isolated transaction (or use existing #1)
        $baseline1 = CommunityReport::where('baseline_key', 'svx-baseline-report-1')->first();
        if (! $baseline1) {
            $newId = DB::table('community_reports')->insertGetId([
                'tracking_code' => CommunityReport::generateTrackingCode(),
                'user_id' => $this->owner->id,
                'hazard_type_id' => $this->hazardType->id,
                'region_id' => $this->region->id,
                'title' => 'Baseline Report #1',
                'description' => 'Immutable baseline report for clustering test.',
                'photo_path' => null,
                'status' => 'verified',
                'cluster_id' => 'cluster_baseline_fixed',
                'is_baseline' => true,
                'baseline_key' => 'svx-baseline-report-1',
                'location' => DB::raw("ST_SetSRID(ST_MakePoint(106.8456, -6.2088), 4326)"),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $baseline1 = CommunityReport::findOrFail($newId);
        }

        $origClusterId = $baseline1->cluster_id;
        $origUpdatedAt = (string) $baseline1->updated_at;

        // 1. Direct Eloquent update on baseline #1 MUST still be blocked by ProtectsBaselineRecords
        try {
            $baseline1->update(['title' => 'Attempted Mutation']);
            $this->fail('Expected ProtectsBaselineRecords to block Eloquent update on baseline #1.');
        } catch (\RuntimeException $e) {
            $this->assertStringContainsString('dilindungi', $e->getMessage());
        }

        // 2. analyzeAndClusterReport() on baseline #1 MUST NOT throw or mutate baseline #1
        $intelService = app(\App\Services\Intelligence\IntelligenceService::class);
        $baselineClustering = $intelService->analyzeAndClusterReport($baseline1);
        $this->assertFalse($baselineClustering['persisted']);
        $this->assertTrue($baselineClustering['baseline_protected']);
        $baseline1->refresh();
        $this->assertSame($origClusterId, $baseline1->cluster_id);
        $this->assertSame($origUpdatedAt, (string) $baseline1->updated_at);

        // 3. Non-baseline report submission clusters normally and inherits nearby cluster_id
        $r1 = $this->post('/api/v1/public/reports', [
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Laporan Non-Baseline 1',
            'description' => 'Banjir lokal titik pertama.',
            'latitude' => -6.3500,
            'longitude' => 106.9500,
            'photo' => UploadedFile::fake()->image('nb1.jpg', 80, 80),
        ]);
        $r1->assertStatus(201);
        $cluster1 = $r1->json('data.clustering.cluster_id');
        $this->assertNotEmpty($cluster1);
        $this->assertTrue($r1->json('data.clustering.persisted'));

        $r2 = $this->actingAs($this->owner)->post('/api/v1/user/reports', [
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Laporan Non-Baseline 2',
            'description' => 'Banjir lokal titik kedua dekat titik pertama.',
            'latitude' => -6.3505,
            'longitude' => 106.9505,
            'photo' => UploadedFile::fake()->image('nb2.jpg', 80, 80),
        ]);
        $r2->assertStatus(201);
        $this->assertSame($cluster1, $r2->json('data.clustering.cluster_id'));
        $this->assertTrue($r2->json('data.clustering.duplicate_suspected'));

        // Baseline #1 remained completely untouched after new reports
        $baseline1->refresh();
        $this->assertSame($origClusterId, $baseline1->cluster_id);
    }

    public function test_non_blocking_clustering_failure_still_saves_report_with_http_201(): void
    {
        $mockIntel = $this->mock(\App\Services\Intelligence\IntelligenceService::class);
        $mockIntel->shouldReceive('analyzeAndClusterReport')
            ->once()
            ->andThrow(new \RuntimeException('Simulated clustering engine failure'));

        $rFail = $this->post('/api/v1/public/reports', [
            'hazard_type_id' => $this->hazardType->id,
            'region_id' => $this->region->id,
            'title' => 'Laporan Tetap Tersimpan Saat Clustering Gagal',
            'description' => 'Memastikan analisis bersifat non-blocking.',
            'latitude' => -6.4000,
            'longitude' => 106.9000,
        ]);
        $rFail->assertStatus(201);
        $this->assertNull($rFail->json('data.clustering'));
    }
}
