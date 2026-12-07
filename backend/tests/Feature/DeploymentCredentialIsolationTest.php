<?php

namespace Tests\Feature;

use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class DeploymentCredentialIsolationTest extends TestCase
{
    use DatabaseTransactions;

    public function test_env_example_and_deployment_configs_use_runtime_app_role_and_no_migrator_secrets(): void
    {
        $repoRoot = dirname(base_path());
        $envExample = (string) file_get_contents(base_path('.env.example'));
        $workerConf = (string) file_get_contents($repoRoot . '/deploy/supervisor/sentravax-worker.conf');
        $cronConf = (string) file_get_contents($repoRoot . '/deploy/cron/sentravax-scheduler');

        $this->assertMatchesRegularExpression('/^DB_USERNAME=sentravax_app$/m', $envExample);
        $this->assertStringNotContainsString('sentravax_migrator', $envExample);
        $this->assertStringNotContainsString('sentravax_migrator', $workerConf);
        $this->assertStringNotContainsString('sentravax_migrator', $cronConf);
        $this->assertStringNotContainsString('PGPASSWORD=', $workerConf);
        $this->assertStringNotContainsString('PGPASSWORD=', $cronConf);
    }

    public function test_nginx_config_enforces_laravel_routing_spa_fallback_sensitive_blocks_and_immutable_assets(): void
    {
        $nginxConf = (string) file_get_contents(dirname(base_path()) . '/deploy/nginx/sentravax.conf');

        $this->assertStringContainsString('location ~ ^/(api|sanctum|up)(/|$)', $nginxConf);
        $this->assertStringContainsString('try_files /dev/null @laravel;', $nginxConf);
        $this->assertStringContainsString('location @laravel', $nginxConf);
        $this->assertStringContainsString('fastcgi_param SCRIPT_FILENAME /var/www/sentravax/backend/public/index.php;', $nginxConf);
        $this->assertStringContainsString('unix:/run/php/php8.4-fpm.sock;', $nginxConf);
        $this->assertStringContainsString('try_files $uri $uri/ /index.html;', $nginxConf);
        $this->assertStringContainsString('location ^~ /storage/community_reports/', $nginxConf);
        $this->assertStringContainsString('location ^~ /assets/', $nginxConf);
        $this->assertStringContainsString('Cache-Control "public, immutable"', $nginxConf);
        $this->assertStringContainsString('client_max_body_size 10M;', $nginxConf);
    }

    public function test_documentation_isolates_migrator_credentials_to_temporary_migration_env(): void
    {
        $repoRoot = dirname(base_path());
        $deploymentDoc = (string) file_get_contents($repoRoot . '/docs/core/DEPLOYMENT.md');
        $runbookDoc = (string) file_get_contents($repoRoot . '/docs/BACKUP_AND_DR_RUNBOOK.md');

        $this->assertStringContainsString('/run/sentravax-migrator.env', $deploymentDoc);
        $this->assertStringContainsString('shred -u /run/sentravax-migrator.env', $deploymentDoc);
        $this->assertStringContainsString('/run/sentravax-migrator.env', $runbookDoc);
        $this->assertStringNotContainsString('Switch runtime `.env` (`DB_USERNAME`) to `sentravax_app`', $runbookDoc);
    }

    public function test_runtime_role_cannot_execute_ddl_migrations(): void
    {
        DB::statement(<<<'SQL'
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sentravax_app_mig_fail_test') THEN
        CREATE ROLE sentravax_app_mig_fail_test NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
    END IF;
END
$$;
SQL);
        DB::statement('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
        DB::statement('GRANT USAGE ON SCHEMA public TO sentravax_app_mig_fail_test');

        try {
            try {
                DB::transaction(function (): void {
                    DB::statement('SET LOCAL ROLE sentravax_app_mig_fail_test');
                    DB::statement('CREATE TABLE unauthorized_migration_probe (id int)');
                });
                $this->fail('Runtime role must not be able to run DDL migrations.');
            } catch (QueryException $e) {
                $this->assertStringContainsString('permission denied', strtolower($e->getMessage()));
            }
        } finally {
            DB::statement('RESET ROLE');
            DB::statement('REVOKE USAGE ON SCHEMA public FROM sentravax_app_mig_fail_test');
            DB::statement('DROP ROLE IF EXISTS sentravax_app_mig_fail_test');
        }
    }
}
