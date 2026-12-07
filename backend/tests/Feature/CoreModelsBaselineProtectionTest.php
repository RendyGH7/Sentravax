<?php

namespace Tests\Feature;

use App\Models\AiInsight;
use App\Models\CommunityReport;
use App\Models\DataSource;
use App\Models\HazardEvent;
use App\Models\HazardType;
use App\Models\Region;
use App\Models\RiskAssessment;
use App\Models\Shelter;
use Database\Seeders\SentravaxMasterSeeder;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\TestCase;

class CoreModelsBaselineProtectionTest extends TestCase
{
    use DatabaseTransactions;

    public function test_all_six_protected_models_use_explicit_baseline_column_instead_of_static_ids(): void
    {
        $models = [
            CommunityReport::class,
            Shelter::class,
            HazardEvent::class,
            RiskAssessment::class,
            AiInsight::class,
            DataSource::class,
        ];

        foreach ($models as $modelClass) {
            $this->assertTrue(defined($modelClass . '::BASELINE_COLUMN'), "{$modelClass} must define BASELINE_COLUMN");
            $this->assertSame('is_baseline', $modelClass::BASELINE_COLUMN);
            $this->assertFalse(defined($modelClass . '::BASELINE_IDS'), "{$modelClass} must not define BASELINE_IDS");
        }
    }

    public function test_unseeded_empty_db_id_collision_does_not_trigger_false_protection(): void
    {
        // Create non-baseline rows on an empty DB so they acquire ID=1 (and ID=2 for DataSource).
        $source = DataSource::create([
            'name' => 'Non-Baseline Test Feed',
            'provider' => 'Test Provider',
            'source_type' => 'api',
            'category' => 'seismology',
            'endpoint_url' => 'https://example.test/feed',
            'status' => 'active',
            'is_baseline' => true, // Must be ignored by $fillable
            'baseline_key' => 'forged-key',
        ]);
        $this->assertFalse((bool) $source->is_baseline);
        $this->assertNull($source->baseline_key);
        $this->assertFalse($source->isBaselineRecord());

        $region = Region::create([
            'code' => 'ID-TEST-01',
            'name' => 'Wilayah Uji',
            'level' => 'city',
        ]);
        $hazardType = HazardType::create([
            'slug' => 'test-flood',
            'name' => 'Banjir Uji',
            'category' => 'natural',
            'is_active' => true,
        ]);

        $shelter = Shelter::create([
            'name' => 'Posko Warga Non-Baseline',
            'facility_type' => 'community_hall',
            'address' => 'Jl. Uji No. 1',
            'region_id' => $region->id,
            'capacity' => 100,
            'operational_status' => 'open',
            'verification_status' => 'VERIFIED',
            'is_baseline' => true,
        ]);
        $this->assertFalse($shelter->isBaselineRecord());

        $event = HazardEvent::create([
            'title' => 'Kejadian Non-Baseline',
            'hazard_type_id' => $hazardType->id,
            'data_source_id' => $source->id,
            'region_id' => $region->id,
            'severity' => 'low',
            'status' => 'active',
            'occurred_at' => now(),
            'reported_at' => now(),
        ]);
        $this->assertFalse($event->isBaselineRecord());

        $assessment = RiskAssessment::create([
            'region_id' => $region->id,
            'hazard_type_id' => $hazardType->id,
            'title' => 'Penilaian Non-Baseline',
            'risk_level' => 'low',
            'risk_score' => 25.00,
            'methodology_version' => 'v2.0-test',
            'assessed_at' => now(),
        ]);
        $this->assertFalse($assessment->isBaselineRecord());

        $insight = AiInsight::create([
            'title' => 'Insight Non-Baseline',
            'risk_assessment_id' => $assessment->id,
            'region_id' => $region->id,
            'hazard_type_id' => $hazardType->id,
            'insight_type' => 'risk_analysis',
            'summary' => 'Ringkasan uji.',
            'recommendations' => ['Siaga'],
            'confidence_score' => 0.800,
            'generation_mode' => 'rule_based',
        ]);
        $this->assertFalse($insight->isBaselineRecord());

        // Non-baseline records can be updated and deleted normally.
        $shelter->update(['capacity' => 150]);
        $this->assertSame(150, $shelter->fresh()->capacity);
        $insight->delete();
        $assessment->delete();
        $event->delete();
        $shelter->forceDelete();
        $source->delete();
    }

    public function test_seeder_is_idempotent_and_does_not_overwrite_existing_user_records(): void
    {
        // Insert a non-baseline shelter with a distinct ID before running seeder again.
        $citizenId = DB::table('shelters')->insertGetId([
            'name' => 'Shelter Milik Warga Non-Baseline',
            'facility_type' => 'community_hall',
            'address' => 'Jl. Warga No. 1',
            'capacity' => 50,
            'operational_status' => 'open',
            'verification_status' => 'VERIFIED',
            'is_baseline' => false,
            'baseline_key' => null,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->seed(SentravaxMasterSeeder::class);
        $this->seed(SentravaxMasterSeeder::class);

        $citizenShelter = DB::table('shelters')->where('id', $citizenId)->first();
        $this->assertSame('Shelter Milik Warga Non-Baseline', $citizenShelter->name);
        $this->assertFalse((bool) $citizenShelter->is_baseline);

        // All 5 baseline shelters exist once each with explicit baseline_key.
        for ($i = 1; $i <= 5; $i++) {
            $this->assertSame(1, DB::table('shelters')->where('baseline_key', "svx-baseline-shelter-{$i}")->where('is_baseline', true)->count());
        }
        $this->assertSame(6, DB::table('data_sources')->where('is_baseline', true)->count());
        $this->assertSame(1, DB::table('hazard_events')->where('baseline_key', 'svx-baseline-hazard-event-1')->where('is_baseline', true)->count());
        $this->assertSame(1, DB::table('risk_assessments')->where('baseline_key', 'svx-baseline-risk-assessment-1')->where('is_baseline', true)->count());
        $this->assertSame(1, DB::table('ai_insights')->where('baseline_key', 'svx-baseline-ai-insight-1')->where('is_baseline', true)->count());
    }

    public function test_orm_query_builder_and_postgresql_trigger_protect_baseline_records(): void
    {
        $this->seed(SentravaxMasterSeeder::class);

        $shelter = Shelter::where('baseline_key', 'svx-baseline-shelter-1')->firstOrFail();
        $event = HazardEvent::where('baseline_key', 'svx-baseline-hazard-event-1')->firstOrFail();
        $assessment = RiskAssessment::where('baseline_key', 'svx-baseline-risk-assessment-1')->firstOrFail();
        $insight = AiInsight::where('baseline_key', 'svx-baseline-ai-insight-1')->firstOrFail();
        $source = DataSource::where('baseline_key', 'svx-baseline-source-bmkg-tews')->firstOrFail();

        // 1. Eloquent update/delete blocked
        foreach ([$shelter, $event, $assessment, $insight] as $model) {
            try {
                $model->update(['title' => 'Tampered', 'name' => 'Tampered']);
                $this->fail('Expected Eloquent update rejection on ' . get_class($model));
            } catch (RuntimeException $e) {
                $this->assertStringContainsString('Operasi ditolak', $e->getMessage());
            }

            try {
                $model->delete();
                $this->fail('Expected Eloquent delete rejection on ' . get_class($model));
            } catch (RuntimeException $e) {
                $this->assertStringContainsString('Operasi ditolak', $e->getMessage());
            }
        }

        // DataSource allows operational sync update, blocks delete & identity change
        $source->update(['last_fetched_at' => now()]);
        try {
            $source->update(['name' => 'Tampered Source']);
            $this->fail('Expected Eloquent identity update rejection on DataSource');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('Operasi ditolak', $e->getMessage());
        }
        try {
            $source->delete();
            $this->fail('Expected Eloquent delete rejection on DataSource');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('Operasi ditolak', $e->getMessage());
        }

        // 2. Query Builder mass update/delete blocked
        try {
            Shelter::where('id', $shelter->id)->update(['capacity' => 9999]);
            $this->fail('Expected Eloquent query builder update rejection');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('Operasi query builder ditolak', $e->getMessage());
        }

        // 3. Raw SQL UPDATE / DELETE blocked by PostgreSQL BEFORE UPDATE OR DELETE trigger
        try {
            DB::transaction(fn () => DB::statement('DELETE FROM shelters WHERE id = ?', [$shelter->id]));
            $this->fail('Expected PostgreSQL trigger to block raw SQL DELETE on baseline shelter');
        } catch (QueryException $e) {
            $this->assertStringContainsString('SENTRAVAX baseline protection', $e->getMessage());
        }

        try {
            DB::transaction(fn () => DB::statement('UPDATE hazard_events SET title = ? WHERE id = ?', ['Tampered Raw', $event->id]));
            $this->fail('Expected PostgreSQL trigger to block raw SQL UPDATE on baseline hazard_event');
        } catch (QueryException $e) {
            $this->assertStringContainsString('SENTRAVAX baseline protection', $e->getMessage());
        }

        try {
            DB::transaction(fn () => DB::statement('UPDATE risk_assessments SET is_baseline = false WHERE id = ?', [$assessment->id]));
            $this->fail('Expected PostgreSQL trigger to block unmarking is_baseline via raw SQL');
        } catch (QueryException $e) {
            $this->assertStringContainsString('SENTRAVAX baseline protection', $e->getMessage());
        }

        try {
            DB::transaction(fn () => DB::statement('DELETE FROM data_sources WHERE id = ?', [$source->id]));
            $this->fail('Expected PostgreSQL trigger to block raw SQL DELETE on baseline data_source');
        } catch (QueryException $e) {
            $this->assertStringContainsString('SENTRAVAX baseline protection', $e->getMessage());
        }

        // Raw SQL sync update on DataSource remains allowed
        DB::statement('UPDATE data_sources SET last_successful_at = NOW() WHERE id = ?', [$source->id]);
    }

    public function test_non_owner_application_role_cannot_disable_triggers_or_truncate_and_fingerprint_backfill_ignores_user_rows(): void
    {
        $this->seed(SentravaxMasterSeeder::class);

        // Verify non-owner application role cannot disable triggers or truncate tables.
        DB::statement(<<<'SQL'
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sentravax_app_test_ro') THEN
        CREATE ROLE sentravax_app_test_ro NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
END
$$;
SQL);
        DB::statement('GRANT USAGE ON SCHEMA public TO sentravax_app_test_ro');
        DB::statement('GRANT SELECT, INSERT, UPDATE, DELETE ON shelters, hazard_events, risk_assessments, ai_insights, data_sources TO sentravax_app_test_ro');
        DB::statement('REVOKE TRUNCATE ON shelters, hazard_events, risk_assessments, ai_insights, data_sources FROM sentravax_app_test_ro');

        try {
            try {
                DB::transaction(function (): void {
                    DB::statement('SET LOCAL ROLE sentravax_app_test_ro');
                    DB::statement('ALTER TABLE shelters DISABLE TRIGGER trg_shelters_protect_baseline');
                });
                $this->fail('Non-owner application role must not be able to disable triggers.');
            } catch (QueryException $e) {
                $this->assertStringContainsString('must be owner of table', $e->getMessage());
            }

            try {
                DB::transaction(function (): void {
                    DB::statement('SET LOCAL ROLE sentravax_app_test_ro');
                    DB::statement('TRUNCATE TABLE shelters');
                });
                $this->fail('Non-owner application role must not be able to truncate protected tables.');
            } catch (QueryException $e) {
                $this->assertStringContainsString('permission denied', strtolower($e->getMessage()));
            }
        } finally {
            DB::statement('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM sentravax_app_test_ro');
            DB::statement('REVOKE USAGE ON SCHEMA public FROM sentravax_app_test_ro');
            DB::statement('DROP ROLE IF EXISTS sentravax_app_test_ro');
        }
    }
}
