<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    private const PROTECTED_TABLES = [
        'community_reports',
        'data_sources',
        'shelters',
        'hazard_events',
        'risk_assessments',
        'ai_insights',
    ];

    public function up(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }

        DB::unprepared(<<<'SQL'
CREATE OR REPLACE FUNCTION sentravax_protect_baseline_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
    is_authorized_maintainer boolean;
BEGIN
    SELECT (r.rolsuper OR EXISTS (
        SELECT 1
        FROM pg_catalog.pg_class c
        WHERE c.oid = TG_RELID
          AND pg_catalog.pg_has_role(current_user, c.relowner, 'MEMBER')
    ))
    INTO is_authorized_maintainer
    FROM pg_catalog.pg_roles r
    WHERE r.rolname = current_user;

    is_authorized_maintainer := COALESCE(is_authorized_maintainer, false);

    IF TG_OP = 'DELETE' THEN
        IF OLD.is_baseline IS TRUE THEN
            RAISE EXCEPTION 'SENTRAVAX baseline protection: cannot delete baseline record in % (baseline_key=%)', TG_TABLE_NAME, COALESCE(OLD.baseline_key, 'unknown');
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.is_baseline IS FALSE AND NEW.baseline_key IS NOT NULL THEN
            RAISE EXCEPTION 'SENTRAVAX baseline protection: baseline_key requires is_baseline = true in %', TG_TABLE_NAME;
        END IF;

        IF NEW.is_baseline IS TRUE OR NEW.baseline_key IS NOT NULL THEN
            IF NOT is_authorized_maintainer THEN
                RAISE EXCEPTION 'SENTRAVAX baseline protection: role % is not authorized to insert baseline identity in %', current_user, TG_TABLE_NAME;
            END IF;
        END IF;

        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD.is_baseline IS TRUE THEN
            IF TG_TABLE_NAME = 'data_sources' THEN
                IF NEW.is_baseline IS DISTINCT FROM OLD.is_baseline
                   OR NEW.baseline_key IS DISTINCT FROM OLD.baseline_key
                   OR NEW.name IS DISTINCT FROM OLD.name
                   OR NEW.provider IS DISTINCT FROM OLD.provider
                   OR NEW.endpoint_url IS DISTINCT FROM OLD.endpoint_url THEN
                    RAISE EXCEPTION 'SENTRAVAX baseline protection: cannot alter immutable identity of baseline DataSource (baseline_key=%)', COALESCE(OLD.baseline_key, 'unknown');
                END IF;
                RETURN NEW;
            END IF;

            RAISE EXCEPTION 'SENTRAVAX baseline protection: cannot update baseline record in % (baseline_key=%)', TG_TABLE_NAME, COALESCE(OLD.baseline_key, 'unknown');
        END IF;

        IF NEW.is_baseline IS FALSE AND NEW.baseline_key IS NOT NULL THEN
            RAISE EXCEPTION 'SENTRAVAX baseline protection: baseline_key requires is_baseline = true in %', TG_TABLE_NAME;
        END IF;

        IF NEW.is_baseline IS TRUE OR NEW.baseline_key IS NOT NULL THEN
            IF NOT is_authorized_maintainer THEN
                RAISE EXCEPTION 'SENTRAVAX baseline protection: role % is not authorized to promote record to baseline in %', current_user, TG_TABLE_NAME;
            END IF;
        END IF;

        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$;
SQL);

        foreach (self::PROTECTED_TABLES as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS trg_{$table}_protect_baseline ON {$table}");
            DB::unprepared(<<<SQL
CREATE TRIGGER trg_{$table}_protect_baseline
BEFORE INSERT OR UPDATE OR DELETE ON {$table}
FOR EACH ROW
EXECUTE FUNCTION sentravax_protect_baseline_row();
SQL);
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }

        foreach (self::PROTECTED_TABLES as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS trg_{$table}_protect_baseline ON {$table}");
        }

        DB::unprepared('DROP FUNCTION IF EXISTS sentravax_protect_baseline_row()');
    }
};
