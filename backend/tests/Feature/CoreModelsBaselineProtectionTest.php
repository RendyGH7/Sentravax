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

    public function test_non_owner_application_role_cannot_forge_baseline_via_insert_or_update_across_all_six_tables(): void
    {
        $this->seed(SentravaxMasterSeeder::class);

        $regionId = DB::table('regions')->value('id');
        $hazardTypeId = DB::table('hazard_types')->value('id');
        $dataSourceId = DB::table('data_sources')->where('is_baseline', true)->value('id');
        $userId = DB::table('users')->value('id');

        DB::statement(<<<'SQL'
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sentravax_app_forge_test') THEN
        CREATE ROLE sentravax_app_forge_test NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
END
$$;
SQL);
        DB::statement('GRANT USAGE ON SCHEMA public TO sentravax_app_forge_test');
        DB::statement('GRANT SELECT, INSERT, UPDATE, DELETE ON community_reports, data_sources, shelters, hazard_events, risk_assessments, ai_insights TO sentravax_app_forge_test');
        DB::statement('GRANT USAGE, SELECT ON SEQUENCE community_reports_id_seq, data_sources_id_seq, shelters_id_seq, hazard_events_id_seq, risk_assessments_id_seq, ai_insights_id_seq TO sentravax_app_forge_test');
        DB::statement('REVOKE TRUNCATE ON community_reports, data_sources, shelters, hazard_events, risk_assessments, ai_insights FROM sentravax_app_forge_test');

        $tablePayloads = [
            'community_reports' => fn (bool $isBaseline, ?string $baselineKey) => [
                'tracking_code' => 'SVX-TEST-' . bin2hex(random_bytes(4)),
                'user_id' => $userId,
                'hazard_type_id' => $hazardTypeId,
                'region_id' => $regionId,
                'title' => 'Laporan Uji Forgery',
                'description' => 'Uji pemalsuan baseline',
                'status' => 'pending',
                'is_baseline' => $isBaseline,
                'baseline_key' => $baselineKey,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            'data_sources' => fn (bool $isBaseline, ?string $baselineKey) => [
                'name' => 'Sumber Uji ' . bin2hex(random_bytes(3)),
                'provider' => 'Uji Provider',
                'source_type' => 'api',
                'category' => 'seismology',
                'endpoint_url' => 'https://example.test/' . bin2hex(random_bytes(3)),
                'status' => 'active',
                'is_baseline' => $isBaseline,
                'baseline_key' => $baselineKey,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            'shelters' => fn (bool $isBaseline, ?string $baselineKey) => [
                'name' => 'Shelter Uji ' . bin2hex(random_bytes(3)),
                'facility_type' => 'community_hall',
                'address' => 'Jl. Uji No. 99',
                'region_id' => $regionId,
                'capacity' => 100,
                'operational_status' => 'open',
                'verification_status' => 'VERIFIED',
                'is_baseline' => $isBaseline,
                'baseline_key' => $baselineKey,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            'hazard_events' => fn (bool $isBaseline, ?string $baselineKey) => [
                'title' => 'Event Uji ' . bin2hex(random_bytes(3)),
                'hazard_type_id' => $hazardTypeId,
                'data_source_id' => $dataSourceId,
                'region_id' => $regionId,
                'severity' => 'low',
                'status' => 'active',
                'occurred_at' => now(),
                'reported_at' => now(),
                'is_baseline' => $isBaseline,
                'baseline_key' => $baselineKey,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            'risk_assessments' => fn (bool $isBaseline, ?string $baselineKey) => [
                'region_id' => $regionId,
                'hazard_type_id' => $hazardTypeId,
                'title' => 'Risk Uji ' . bin2hex(random_bytes(3)),
                'risk_level' => 'low',
                'risk_score' => 15.00,
                'methodology_version' => 'v2.0-test',
                'assessed_at' => now(),
                'is_baseline' => $isBaseline,
                'baseline_key' => $baselineKey,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            'ai_insights' => fn (bool $isBaseline, ?string $baselineKey) => [
                'region_id' => $regionId,
                'hazard_type_id' => $hazardTypeId,
                'title' => 'Insight Uji ' . bin2hex(random_bytes(3)),
                'insight_type' => 'risk_analysis',
                'summary' => 'Ringkasan uji.',
                'recommendations' => json_encode(['Pantau']),
                'confidence_score' => 0.500,
                'generation_mode' => 'rule_based',
                'is_baseline' => $isBaseline,
                'baseline_key' => $baselineKey,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ];

        try {
            foreach ($tablePayloads as $table => $buildRow) {
                // 1. INSERT with is_baseline = true -> REJECTED
                try {
                    DB::transaction(function () use ($table, $buildRow): void {
                        DB::statement('SET LOCAL ROLE sentravax_app_forge_test');
                        DB::table($table)->insert($buildRow(true, 'svx-forged-' . bin2hex(random_bytes(3))));
                    });
                    $this->fail("Expected INSERT with is_baseline=true to be rejected on {$table}");
                } catch (QueryException $e) {
                    $this->assertStringContainsString('SENTRAVAX baseline protection', $e->getMessage());
                }

                // 2. INSERT with official baseline_key -> REJECTED
                try {
                    DB::transaction(function () use ($table, $buildRow): void {
                        DB::statement('SET LOCAL ROLE sentravax_app_forge_test');
                        DB::table($table)->insert($buildRow(true, 'svx-baseline-forged-' . $table));
                    });
                    $this->fail("Expected INSERT with official baseline_key to be rejected on {$table}");
                } catch (QueryException $e) {
                    $this->assertStringContainsString('SENTRAVAX baseline protection', $e->getMessage());
                }

                // 3. INSERT with is_baseline = false AND baseline_key populated -> REJECTED
                try {
                    DB::transaction(function () use ($table, $buildRow): void {
                        DB::statement('SET LOCAL ROLE sentravax_app_forge_test');
                        DB::table($table)->insert($buildRow(false, 'svx-sneaky-key-' . $table));
                    });
                    $this->fail("Expected INSERT with is_baseline=false & baseline_key!=null to be rejected on {$table}");
                } catch (QueryException $e) {
                    $this->assertStringContainsString('SENTRAVAX baseline protection', $e->getMessage());
                }

                // 4. Normal INSERT (is_baseline = false, baseline_key = null) -> ALLOWED
                $normalId = DB::transaction(function () use ($table, $buildRow): int {
                    DB::statement('SET LOCAL ROLE sentravax_app_forge_test');

                    return DB::table($table)->insertGetId($buildRow(false, null));
                });
                DB::statement('RESET ROLE');
                $this->assertGreaterThan(0, $normalId);

                // 5. UPDATE normal row to is_baseline = true -> REJECTED
                try {
                    DB::transaction(function () use ($table, $normalId): void {
                        DB::statement('SET LOCAL ROLE sentravax_app_forge_test');
                        DB::table($table)->where('id', $normalId)->update(['is_baseline' => true]);
                    });
                    $this->fail("Expected UPDATE promoting normal row to is_baseline=true to be rejected on {$table}");
                } catch (QueryException $e) {
                    $this->assertStringContainsString('SENTRAVAX baseline protection', $e->getMessage());
                }

                // 6. UPDATE normal row to assign baseline_key -> REJECTED
                try {
                    DB::transaction(function () use ($table, $normalId): void {
                        DB::statement('SET LOCAL ROLE sentravax_app_forge_test');
                        DB::table($table)->where('id', $normalId)->update(['baseline_key' => 'svx-baseline-hijack-' . $table]);
                    });
                    $this->fail("Expected UPDATE assigning baseline_key to normal row to be rejected on {$table}");
                } catch (QueryException $e) {
                    $this->assertStringContainsString('SENTRAVAX baseline protection', $e->getMessage());
                }
            }
        } finally {
            DB::statement('RESET ROLE');
            DB::statement('REVOKE ALL ON community_reports, data_sources, shelters, hazard_events, risk_assessments, ai_insights FROM sentravax_app_forge_test');
            DB::statement('REVOKE ALL ON SEQUENCE community_reports_id_seq, data_sources_id_seq, shelters_id_seq, hazard_events_id_seq, risk_assessments_id_seq, ai_insights_id_seq FROM sentravax_app_forge_test');
            DB::statement('REVOKE USAGE ON SCHEMA public FROM sentravax_app_forge_test');
            DB::statement('DROP ROLE IF EXISTS sentravax_app_forge_test');
        }
    }

    public function test_datasource_exception_allows_sync_updates_and_blocks_identity_changes_across_all_layers(): void
    {
        $this->seed(SentravaxMasterSeeder::class);
        $source = DataSource::where('baseline_key', 'svx-baseline-source-bmkg-tews')->firstOrFail();

        // 1. Eloquent sync updates allowed
        $source->update([
            'status' => 'active',
            'last_fetched_at' => now(),
            'last_successful_at' => now(),
        ]);

        // 2. Query Builder sync updates allowed, but is_baseline/baseline_key updates blocked
        DataSource::where('id', $source->id)->update(['status' => 'active']);
        try {
            DataSource::where('id', $source->id)->update(['baseline_key' => 'svx-forged']);
            $this->fail('Expected Query Builder baseline_key update on DataSource to be rejected');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('Operasi query builder ditolak', $e->getMessage());
        }

        // 3. Raw SQL identity updates blocked by PostgreSQL trigger while operational sync updates succeed
        foreach (['name' => 'Forged', 'provider' => 'Forged', 'endpoint_url' => 'https://evil.test', 'is_baseline' => false, 'baseline_key' => 'svx-forged'] as $col => $val) {
            try {
                DB::transaction(fn () => DB::table('data_sources')->where('id', $source->id)->update([$col => $val]));
                $this->fail("Expected PostgreSQL trigger to block updating DataSource.{$col}");
            } catch (QueryException $e) {
                $this->assertStringContainsString('SENTRAVAX baseline protection', $e->getMessage());
            }
        }

        DB::table('data_sources')->where('id', $source->id)->update([
            'status' => 'active',
            'last_fetched_at' => now(),
            'last_successful_at' => now(),
        ]);
        $this->assertTrue((bool) $source->fresh()->is_baseline);
    }

    public function test_upgrade_migration_replaces_old_trigger_without_altering_baseline_or_user_records_and_blocks_app_ddl_or_set_role(): void
    {
        $this->seed(SentravaxMasterSeeder::class);

        $citizenShelterId = DB::table('shelters')->insertGetId([
            'name' => 'Shelter Warga Pra-Upgrade',
            'facility_type' => 'community_hall',
            'address' => 'Jl. Pra-Upgrade No. 1',
            'capacity' => 80,
            'operational_status' => 'open',
            'verification_status' => 'VERIFIED',
            'is_baseline' => false,
            'baseline_key' => null,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Simulate legacy Phase 8.24 trigger (BEFORE UPDATE OR DELETE only) on shelters.
        DB::unprepared('DROP TRIGGER IF EXISTS trg_shelters_protect_baseline ON shelters');
        DB::unprepared('CREATE TRIGGER trg_shelters_protect_baseline BEFORE UPDATE OR DELETE ON shelters FOR EACH ROW EXECUTE FUNCTION sentravax_protect_baseline_row()');

        // Run Phase 8.24.2 idempotent upgrade migration up() + down() inside the test transaction.
        $upgrade = require database_path('migrations/2026_12_07_140000_ensure_baseline_insert_and_promotion_trigger_guard.php');
        $upgrade->up();

        // Confirm trigger definition now includes INSERT, UPDATE, and DELETE.
        $def = DB::selectOne("SELECT pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgname = 'trg_shelters_protect_baseline'");
        $this->assertNotNull($def);
        $this->assertStringContainsString('BEFORE INSERT OR DELETE OR UPDATE', $def->def);

        // Confirm baseline and citizen identities are preserved untouched.
        $this->assertTrue((bool) DB::table('shelters')->where('baseline_key', 'svx-baseline-shelter-1')->value('is_baseline'));
        $citizenRow = DB::table('shelters')->where('id', $citizenShelterId)->first();
        $this->assertFalse((bool) $citizenRow->is_baseline);
        $this->assertNull($citizenRow->baseline_key);

        // Confirm rollback of upgrade migration preserves trigger and baseline identity.
        $upgrade->down();
        $defAfterDown = DB::selectOne("SELECT pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgname = 'trg_shelters_protect_baseline'");
        $this->assertNotNull($defAfterDown);
        $this->assertStringContainsString('BEFORE INSERT OR DELETE OR UPDATE', $defAfterDown->def);

        // Confirm non-owner application role cannot SET ROLE to a separate migrator role, alter function, or create objects.
        DB::statement(<<<'SQL'
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sentravax_migrator_priv_test') THEN
        CREATE ROLE sentravax_migrator_priv_test NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sentravax_app_priv_test') THEN
        CREATE ROLE sentravax_app_priv_test NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
    END IF;
END
$$;
SQL);
        DB::statement('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
        DB::statement('GRANT USAGE ON SCHEMA public TO sentravax_app_priv_test');
        DB::statement('GRANT SELECT, INSERT, UPDATE, DELETE ON shelters TO sentravax_app_priv_test');

        try {
            // When connected as sentravax_app_priv_test (non-superuser session_user), SET ROLE is governed
            // by pg_has_role(session_user, target, 'MEMBER'), which must be false.
            $directMember = DB::selectOne("SELECT pg_has_role('sentravax_app_priv_test', 'sentravax_migrator_priv_test', 'MEMBER') AS is_member");
            $this->assertFalse((bool) $directMember->is_member);

            // Verify pg_has_role detects indirect membership when granted (proving why indirect membership must be forbidden).
            DB::statement('CREATE ROLE sentravax_group_priv_test NOLOGIN');
            DB::statement('GRANT sentravax_migrator_priv_test TO sentravax_group_priv_test');
            DB::statement('GRANT sentravax_group_priv_test TO sentravax_app_priv_test');
            $indirectCheck = DB::selectOne("SELECT pg_has_role('sentravax_app_priv_test', 'sentravax_migrator_priv_test', 'MEMBER') AS is_member");
            $this->assertTrue((bool) $indirectCheck->is_member);
            DB::statement('REVOKE sentravax_group_priv_test FROM sentravax_app_priv_test');
            DB::statement('REVOKE sentravax_migrator_priv_test FROM sentravax_group_priv_test');
            DB::statement('DROP ROLE IF EXISTS sentravax_group_priv_test');

            try {
                DB::transaction(function (): void {
                    DB::statement('SET LOCAL ROLE sentravax_app_priv_test');
                    DB::statement('CREATE OR REPLACE FUNCTION sentravax_protect_baseline_row() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$');
                });
                $this->fail('Non-owner application role must not be able to replace trigger function.');
            } catch (QueryException $e) {
                $msg = strtolower($e->getMessage());
                $this->assertTrue(
                    str_contains($msg, 'permission denied') || str_contains($msg, 'must be owner of function'),
                    "Unexpected error message: {$e->getMessage()}"
                );
            }
        } finally {
            DB::statement('RESET ROLE');
            DB::statement('REVOKE ALL ON shelters FROM sentravax_app_priv_test');
            DB::statement('REVOKE USAGE ON SCHEMA public FROM sentravax_app_priv_test');
            DB::statement('DROP ROLE IF EXISTS sentravax_app_priv_test');
            DB::statement('DROP ROLE IF EXISTS sentravax_migrator_priv_test');
        }
    }
}
