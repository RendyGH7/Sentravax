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
        $this->assertStringContainsString('APP_CONFIG_CACHE=/run/sentravax-migrator-config-bypass.php', $deploymentDoc);
        $this->assertStringContainsString("trap 'rm -f /run/sentravax-migrator.env' EXIT INT TERM", $deploymentDoc);
        $this->assertStringContainsString('/run/sentravax-migrator.env', $runbookDoc);
        $this->assertStringContainsString('APP_CONFIG_CACHE=/run/sentravax-migrator-config-bypass.php', $runbookDoc);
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

    public function test_effective_postgresql_current_user_with_config_cache_active_and_app_config_cache_bypass(): void
    {
        $migratorPass = 'mig_' . bin2hex(random_bytes(8));
        $appPass = 'app_' . bin2hex(random_bytes(8));
        $tmpDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'svx_p8261_' . bin2hex(random_bytes(4));
        @mkdir($tmpDir, 0700, true);
        $sharedCachePath = $tmpDir . DIRECTORY_SEPARATOR . 'shared_config.php';
        $bypassCachePath = $tmpDir . DIRECTORY_SEPARATOR . 'migrator_bypass_config.php';

        // Note: CREATE ROLE outside transaction so separate child PHP processes can authenticate.
        DB::statement("DROP ROLE IF EXISTS sentravax_app_p826_test");
        DB::statement("DROP ROLE IF EXISTS sentravax_migrator_p826_test");
        DB::statement("CREATE ROLE sentravax_migrator_p826_test LOGIN PASSWORD '{$migratorPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE");
        DB::statement("CREATE ROLE sentravax_app_p826_test LOGIN PASSWORD '{$appPass}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT");
        DB::statement('GRANT CONNECT ON DATABASE sentravax_test TO sentravax_migrator_p826_test, sentravax_app_p826_test');
        DB::statement('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
        DB::statement('GRANT USAGE, CREATE ON SCHEMA public TO sentravax_migrator_p826_test');
        DB::statement('GRANT USAGE ON SCHEMA public TO sentravax_app_p826_test');

        try {
            // Build a shared production-like config cache pinned to sentravax_app_p826_test.
            $cachedConfig = config()->all();
            $cachedConfig['database']['default'] = 'pgsql';
            $cachedConfig['database']['connections']['pgsql']['database'] = 'sentravax_test';
            $cachedConfig['database']['connections']['pgsql']['username'] = 'sentravax_app_p826_test';
            $cachedConfig['database']['connections']['pgsql']['password'] = $appPass;
            $cachedConfig['database']['connections']['pgsql']['url'] = null;
            file_put_contents($sharedCachePath, '<?php return ' . var_export($cachedConfig, true) . ';');
            $sharedHashBefore = hash_file('sha256', $sharedCachePath);

            // 1. Prove shared config cache ignores env DB_USERNAME when APP_CONFIG_CACHE is NOT overridden.
            $withoutBypass = $this->runLaravelIdentityProbe([
                'APP_CONFIG_CACHE' => $sharedCachePath,
                'DB_CONNECTION' => 'pgsql',
                'DB_DATABASE' => 'sentravax_test',
                'DB_USERNAME' => 'sentravax_migrator_p826_test',
                'DB_PASSWORD' => $migratorPass,
                'DB_URL' => '',
            ]);
            $this->assertSame('sentravax_app_p826_test', $withoutBypass['current_user']);
            $this->assertFalse($withoutBypass['ddl_allowed']);

            // 2. Prove isolated APP_CONFIG_CACHE bypass uses effective migrator identity & allows DDL
            //    without modifying the shared runtime config cache.
            $withBypass = $this->runLaravelIdentityProbe([
                'APP_CONFIG_CACHE' => $bypassCachePath,
                'DB_CONNECTION' => 'pgsql',
                'DB_DATABASE' => 'sentravax_test',
                'DB_USERNAME' => 'sentravax_migrator_p826_test',
                'DB_PASSWORD' => $migratorPass,
                'DB_URL' => '',
            ]);
            $this->assertSame('sentravax_migrator_p826_test', $withBypass['current_user']);
            $this->assertTrue($withBypass['ddl_allowed']);
            $this->assertSame($sharedHashBefore, hash_file('sha256', $sharedCachePath));
            $this->assertFileDoesNotExist($bypassCachePath);

            // 3. Prove runtime process with shared config cache stays on sentravax_app_p826_test & DDL is rejected.
            $runtimeProbe = $this->runLaravelIdentityProbe([
                'APP_CONFIG_CACHE' => $sharedCachePath,
            ]);
            $this->assertSame('sentravax_app_p826_test', $runtimeProbe['current_user']);
            $this->assertFalse($runtimeProbe['ddl_allowed']);
        } finally {
            @unlink($sharedCachePath);
            @unlink($bypassCachePath);
            @rmdir($tmpDir);
            DB::statement('DROP TABLE IF EXISTS p8261_ddl_probe');
            DB::statement('REVOKE ALL ON SCHEMA public FROM sentravax_migrator_p826_test, sentravax_app_p826_test');
            DB::statement('REVOKE ALL ON DATABASE sentravax_test FROM sentravax_migrator_p826_test, sentravax_app_p826_test');
            DB::statement('DROP ROLE IF EXISTS sentravax_app_p826_test');
            DB::statement('DROP ROLE IF EXISTS sentravax_migrator_p826_test');
        }
    }

    /**
     * Spawn an isolated PHP CLI process that boots Laravel and reports SELECT current_user + DDL capability.
     *
     * @param  array<string, string>  $envOverrides
     * @return array{current_user: string, ddl_allowed: bool}
     */
    private function runLaravelIdentityProbe(array $envOverrides): array
    {
        $script = <<<'PHP'
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$user = Illuminate\Support\Facades\DB::selectOne('SELECT current_user AS u')->u;
$ddlAllowed = false;
try {
    Illuminate\Support\Facades\DB::statement('CREATE TABLE IF NOT EXISTS p8261_ddl_probe (id int)');
    Illuminate\Support\Facades\DB::statement('DROP TABLE IF EXISTS p8261_ddl_probe');
    $ddlAllowed = true;
} catch (Throwable $e) {
    $ddlAllowed = false;
}
echo json_encode(['current_user' => $user, 'ddl_allowed' => $ddlAllowed]);
PHP;

        $env = array_merge($_ENV, $_SERVER, $envOverrides);
        unset($env['argv'], $env['argc']);

        $descriptors = [
            0 => ['pipe', 'r'],
            1 => ['pipe', 'w'],
            2 => ['pipe', 'w'],
        ];

        $cmd = [PHP_BINARY, '-r', $script];
        $process = proc_open($cmd, $descriptors, $pipes, base_path(), $env);
        $this->assertIsResource($process);
        fclose($pipes[0]);
        $stdout = stream_get_contents($pipes[1]);
        $stderr = stream_get_contents($pipes[2]);
        fclose($pipes[1]);
        fclose($pipes[2]);
        $exitCode = proc_close($process);

        $this->assertSame(0, $exitCode, "Probe process failed: {$stderr}");
        $decoded = json_decode((string) $stdout, true);
        $this->assertIsArray($decoded, "Invalid probe output: {$stdout}");

        return $decoded;
    }
}
