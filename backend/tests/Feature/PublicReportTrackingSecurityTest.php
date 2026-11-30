<?php

namespace Tests\Feature;

use App\Models\CommunityReport;
use App\Models\HazardType;
use App\Models\Region;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PublicReportTrackingSecurityTest extends TestCase
{
    use DatabaseTransactions;

    private function seedReport(array $overrides = []): CommunityReport
    {
        $hazardType = HazardType::first() ?? HazardType::create([
            'slug' => 'banjir-sec-test',
            'name' => 'Banjir',
            'category' => 'hydrometeorological',
            'is_active' => true,
        ]);

        $region = Region::first() ?? Region::create([
            'code' => '3171',
            'name' => 'Jakarta Selatan',
            'level' => 'regency',
        ]);

        $trackingCode = $overrides['tracking_code'] ?? CommunityReport::generateTrackingCode();

        $id = DB::table('community_reports')->insertGetId([
            'tracking_code' => $trackingCode,
            'user_id' => $overrides['user_id'] ?? null,
            'hazard_type_id' => $hazardType->id,
            'region_id' => $region->id,
            'title' => $overrides['title'] ?? 'Banjir Wilayah Pengujian Keamanan',
            'description' => $overrides['description'] ?? 'Deskripsi kondisi lapangan uji keamanan.',
            'photo_path' => $overrides['photo_path'] ?? 'community_reports/security_sample.png',
            'media' => json_encode([
                'reporter_name' => 'Pelapor Rahasia',
                'reporter_contact' => '081299988877',
                'source' => 'zero_barrier_public',
            ]),
            'status' => $overrides['status'] ?? 'pending',
            'moderation_notes' => $overrides['moderation_notes'] ?? 'Catatan internal moderator: cek nomor telepon pelapor.',
            'verified_at' => $overrides['verified_at'] ?? null,
            'location' => DB::raw('ST_SetSRID(ST_MakePoint(106.8456123, -6.2088456), 4326)'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return CommunityReport::findOrFail($id);
    }

    public function test_valid_high_entropy_tracking_code_succeeds_and_omits_sensitive_fields(): void
    {
        $report = $this->seedReport(['status' => 'pending']);

        $this->assertMatchesRegularExpression('/^SVX-REP-[A-F0-9]{16}$/', $report->tracking_code);

        $legacyReport = $this->seedReport([
            'tracking_code' => 'SVX-REP-A1B2C3D4E5',
            'status' => 'pending',
        ]);
        $this->getJson("/api/v1/public/reports/{$legacyReport->tracking_code}")
            ->assertStatus(200)
            ->assertJsonPath('data.tracking_code', 'SVX-REP-A1B2C3D4E5');

        $res = $this->getJson("/api/v1/public/reports/{$report->tracking_code}");

        $res->assertStatus(200)
            ->assertJson([
                'success' => true,
                'data' => [
                    'tracking_code' => $report->tracking_code,
                    'status' => 'pending',
                ],
            ])
            ->assertJsonMissingPath('data.latitude')
            ->assertJsonMissingPath('data.longitude')
            ->assertJsonMissingPath('data.moderation_notes')
            ->assertJsonMissingPath('data.reporter_name')
            ->assertJsonMissingPath('data.reporter_contact')
            ->assertJsonMissingPath('data.user_id')
            ->assertJsonMissingPath('data.verified_by')
            ->assertJsonMissingPath('data.media');
    }

    public function test_bare_numeric_id_and_sequential_codes_are_rejected_to_prevent_enumeration(): void
    {
        $report = $this->seedReport(['status' => 'pending']);
        $paddedIdCode = 'SVX-REP-' . str_pad((string) $report->id, 5, '0', STR_PAD_LEFT);

        $this->getJson("/api/v1/public/reports/{$report->id}")->assertStatus(404);
        $this->getJson("/api/v1/public/reports/{$paddedIdCode}")->assertStatus(404);
        $this->getJson('/api/v1/public/reports/SVX-REP-00001')->assertStatus(404);
        $this->getJson('/api/v1/public/reports/invalid-code')->assertStatus(404);
    }

    public function test_cross_report_isolation_and_status_based_photo_and_notes_policy(): void
    {
        $verified = $this->seedReport([
            'status' => 'verified',
            'verified_at' => now(),
            'photo_path' => 'community_reports/verified_photo.png',
        ]);

        $rejected = $this->seedReport([
            'status' => 'rejected',
            'photo_path' => 'community_reports/rejected_photo.png',
            'moderation_notes' => 'Internal: laporan duplikat dari pelapor X.',
        ]);

        $verifiedRes = $this->getJson("/api/v1/public/reports/{$verified->tracking_code}");
        $verifiedRes->assertStatus(200)
            ->assertJsonPath('data.status', 'verified')
            ->assertJsonMissingPath('data.moderation_notes');
        $this->assertEquals(
            Storage::disk('public')->url('community_reports/verified_photo.png'),
            $verifiedRes->json('data.photo_url')
        );

        $rejectedRes = $this->getJson("/api/v1/public/reports/{$rejected->tracking_code}");
        $rejectedRes->assertStatus(200)
            ->assertJsonPath('data.status', 'rejected')
            ->assertJsonPath('data.photo_url', null)
            ->assertJsonMissingPath('data.moderation_notes');
        $this->assertNotEquals($verified->tracking_code, $rejected->tracking_code);
    }

    public function test_public_tracking_endpoint_enforces_rate_limiting(): void
    {
        RateLimiter::clear('public-report-track|127.0.0.1');
        RateLimiter::clear('public-report-track|track-code:SVX-REP-AAAAABBBBBCCCC');

        // 1. Per-code throttle: 8 attempts allowed, 9th blocked with 429
        for ($i = 0; $i < 8; $i++) {
            $res = $this->withHeader('X-Test-Rate-Limit', '1')
                ->getJson('/api/v1/public/reports/SVX-REP-AAAAABBBBBCCCC');
            $this->assertEquals(404, $res->getStatusCode());
        }

        $this->withHeader('X-Test-Rate-Limit', '1')
            ->getJson('/api/v1/public/reports/SVX-REP-AAAAABBBBBCCCC')
            ->assertStatus(429)
            ->assertJsonPath('error', 'TOO_MANY_REQUESTS');

        // 2. Per-IP throttle across distinct codes: 7 more attempts (total 15), 16th blocked with 429
        for ($i = 0; $i < 7; $i++) {
            $code = 'SVX-REP-' . str_pad((string) ($i + 1), 16, '0', STR_PAD_LEFT);
            $res = $this->withHeader('X-Test-Rate-Limit', '1')
                ->getJson("/api/v1/public/reports/{$code}");
            $this->assertEquals(404, $res->getStatusCode());
        }

        $blocked = $this->withHeader('X-Test-Rate-Limit', '1')
            ->getJson('/api/v1/public/reports/SVX-REP-FFFFFFFFFFFFFFFF');
        $blocked->assertStatus(429)
            ->assertJsonPath('error', 'TOO_MANY_REQUESTS');

        RateLimiter::clear('public-report-track|127.0.0.1');
        RateLimiter::clear('public-report-track|track-code:SVX-REP-AAAAABBBBBCCCC');
    }
}
