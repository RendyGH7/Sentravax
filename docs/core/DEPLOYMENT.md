# SENTRAVAX — Production Deployment & Operations Guide

This guide covers server preparation, domain/TLS setup, build, Nginx reverse proxy, Supervisor workers, cron scheduling, backup/restore, monitoring, and safe rollback for SENTRAVAX.

---

## 1. Server & Runtime Requirements

- **Operating System**: Ubuntu 22.04 / 24.04 LTS (recommended for production hosting).
- **Web Server**: Nginx 1.24+ with HTTP/2 & TLS 1.2/1.3.
- **PHP**: **8.4+** (with `php8.4-fpm`; required by locked Symfony 8.1 dependencies) and extensions: `pdo`, `pdo_pgsql`, `pgsql`, `mbstring`, `openssl`, `bcmath`, `curl`, `json`, `gd`, `exif`, `fileinfo`, `zlib`, `intl`.
- **Database**: **PostgreSQL 18** with **PostGIS 3.7** spatial extension.
- **Frontend Build**: Node.js 20 LTS / 22 LTS + npm (build-time only).
- **Process Manager**: Supervisor (`supervisord`) + system `cron`.

---

## 2. Domain, DNS & TLS Preparation

1. Point your production domain (e.g., `sentravax.example.id`) `A` / `AAAA` DNS record to the server's public IP address.
2. Wait for DNS propagation before issuing certificates.
3. Obtain a TLS certificate using Certbot / Let's Encrypt:
   ```bash
   sudo certbot certonly --nginx -d sentravax.example.id
   ```
4. Ensure automatic certificate renewal (`certbot renew --dry-run`) succeeds.

---

## 3. PostgreSQL + PostGIS Database Setup

Create a dedicated production database (never share with development, demo, or test databases):

```sql
-- 1. Provision separate migrator (owner) and runtime app (least-privilege) roles
CREATE ROLE sentravax_migrator LOGIN PASSWORD '<STRONG_MIGRATOR_PASSWORD>' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE sentravax_app LOGIN PASSWORD '<STRONG_APP_PASSWORD>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

CREATE DATABASE sentravax_prod WITH OWNER sentravax_migrator ENCODING 'UTF8';
\c sentravax_prod
CREATE EXTENSION IF NOT EXISTS postgis;
SELECT PostGIS_Version();

-- 2. Harden schema and grant least-privilege DML only to sentravax_app
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO sentravax_migrator;
GRANT USAGE ON SCHEMA public TO sentravax_app;

-- Run after migrations as sentravax_migrator:
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sentravax_app;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM sentravax_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sentravax_app;
ALTER DEFAULT PRIVILEGES FOR ROLE sentravax_migrator IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sentravax_app;
ALTER DEFAULT PRIVILEGES FOR ROLE sentravax_migrator IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO sentravax_app;
```
> Verify `pg_auth_members` has zero direct or indirect membership between `sentravax_app` and `sentravax_migrator`.

---

## 4. Dependency Installation & Build

### 4.1 Backend (`backend/`)
```bash
cd /var/www/sentravax/backend
composer install --no-dev --optimize-autoloader
cp .env.example .env
php artisan key:generate
php artisan storage:link
```

### 4.2 Frontend (`frontend/`)
```bash
cd /var/www/sentravax/frontend
npm ci
npm run build
```
This outputs static production assets into `frontend/dist/`.

---

## 5. Production Environment Configuration (`backend/.env`)

Configure `backend/.env` with real production values (never commit `.env` or put real secrets in documentation):

```env
APP_NAME=SENTRAVAX
APP_ENV=production
APP_DEBUG=false
APP_URL=https://sentravax.example.id
FRONTEND_URL=https://sentravax.example.id

DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=sentravax_prod
DB_USERNAME=sentravax_app
DB_PASSWORD=<STRONG_UNIQUE_PASSWORD>

# Sanctum, Session & Reverse Proxy Security
SANCTUM_STATEFUL_DOMAINS=sentravax.example.id
CORS_ALLOWED_ORIGINS=https://sentravax.example.id
TRUSTED_PROXIES=127.0.0.1
SESSION_DRIVER=database
SESSION_LIFETIME=120
SESSION_ENCRYPT=true
SESSION_SECURE_COOKIE=true
SESSION_SAME_SITE=lax

# Cache & Queue
CACHE_STORE=database
QUEUE_CONNECTION=database

# Optional explicit pg_dump path for sentravax:backup
PG_DUMP_PATH=/usr/bin/pg_dump
```

### 5.1 Migration Credential Isolation (DBA / Root vs Deployment User)
**Never store `sentravax_migrator` credentials in `backend/.env`, `/etc/sentravax/backend.env`, Supervisor, or Cron.** Runtime (`www-data`, PHP-FPM, Supervisor, Cron) must permanently use `DB_USERNAME=sentravax_app`.

Because `php artisan config:cache` writes static DB credentials into `bootstrap/cache/config.php`, simply exporting `DB_USERNAME` in a subshell would be ignored whenever `bootstrap/cache/config.php` exists. Run migrations in a short-lived subshell with `APP_CONFIG_CACHE` pointing to a non-existent `/run` path so Laravel bypasses the shared runtime config cache without modifying or deleting it:
```bash
# [DBA / root] Create temporary migration-only env file (never in backend/.env)
sudo install -m 0600 -o root -g root /dev/null /run/sentravax-migrator.env
# Populate DB_URL=, DB_USERNAME=sentravax_migrator, and DB_PASSWORD=<MIGRATOR_PASSWORD> inside /run/sentravax-migrator.env

# [DBA / root] Execute migrations with isolated APP_CONFIG_CACHE & cleanup trap
(
  trap 'rm -f /run/sentravax-migrator.env' EXIT INT TERM
  set -a
  . /run/sentravax-migrator.env
  set +a
  export APP_CONFIG_CACHE=/run/sentravax-migrator-config-bypass.php
  cd /var/www/sentravax/backend && php artisan migrate --force
)
```
> Note: `/run` is typically `tmpfs` (RAM-backed); `shred` does not guarantee physical memory erasure on `tmpfs`, so strict `0600` `root:root` ownership, `trap` cleanup, and minimal secret lifetime are essential.

### 5.2 Runtime Optimization (`deploy` / `www-data` user, using `sentravax_app` only)
```bash
cd /var/www/sentravax/backend
php artisan config:cache
php artisan route:cache
php artisan view:cache
```
> **IMPORTANT**: Never run `php artisan migrate:fresh` or `db:ensure-baseline` in production. To rotate credentials, rotate `sentravax_app` (`ALTER ROLE sentravax_app WITH PASSWORD ...`), update `backend/.env`, and run `php artisan config:cache && php artisan queue:restart && sudo systemctl reload php8.4-fpm`; rotate `sentravax_migrator` offline in your password vault.

---

## 6. Nginx & HTTPS Configuration

1. Copy the template from [deploy/nginx/sentravax.conf](../../deploy/nginx/sentravax.conf) to `/etc/nginx/sites-available/sentravax.conf`.
2. Replace `example.sentravax.id` and TLS certificate paths with your real domain.
3. Verify the Nginx config enforces:
   - HTTP → HTTPS `301` redirect.
   - SPA fallback (`try_files $uri $uri/ /index.html;`) so refreshing any React route works.
   - Reverse proxy for `/api`, `/sanctum`, `/up`, and `/storage` to Laravel `public/index.php`.
   - Denial of `.env`, `.git`, `storage/logs`, `storage/app/backups`, and `vendor/`.
   - `client_max_body_size 10M;` and security headers (HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and CSP).
4. Enable and reload Nginx:
   ```bash
   sudo ln -s /etc/nginx/sites-available/sentravax.conf /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   ```

---

## 7. Queue Worker (Supervisor) & Scheduler (Cron)

### 7.1 Supervisor Worker
1. Copy [deploy/supervisor/sentravax-worker.conf](../../deploy/supervisor/sentravax-worker.conf) to `/etc/supervisor/conf.d/sentravax-worker.conf`.
2. Create log directory: `sudo mkdir -p /var/log/sentravax && sudo chown www-data:www-data /var/log/sentravax`.
3. Start workers:
   ```bash
   sudo supervisorctl reread
   sudo supervisorctl update
   sudo supervisorctl start sentravax-worker:*
   ```

### 7.2 Cron Scheduler & Daily Backups
Install entries from [deploy/cron/sentravax-scheduler](../../deploy/cron/sentravax-scheduler) into `www-data` crontab:
- `* * * * * cd /var/www/sentravax/backend && php artisan schedule:run >> /dev/null 2>&1`
- `0 2 * * * cd /var/www/sentravax/backend && php artisan sentravax:backup >> /var/log/sentravax/backup.log 2>&1`
- `0 3 * * * cd /var/www/sentravax/backend && php artisan sentravax:prune-backups >> /var/log/sentravax/backup.log 2>&1`

Verify worker & schedule status:
```bash
sudo supervisorctl status sentravax-worker:*
php artisan schedule:list
```
Note: External sync feeds only execute for sources marked `status = active`. Keep unconfigured feeds `pending` until valid endpoints/credentials are verified.

---

## 8. Database & Media Backup & Disaster Recovery

### 8.1 Automated & Manual Backup Bundle
```bash
cd /var/www/sentravax/backend
php artisan sentravax:backup
```
Creates a timestamped, encrypted v2.1 bundle at `storage/app/backups/sentravax_backup_YYYY_MM_DD_His_<rand>/` containing:
- `database.sql.enc` (`AES-256-GCM` encrypted PostgreSQL + PostGIS dump, no `.env` or secrets)
- `public_uploads.tar.gz.enc` & `private_uploads.tar.gz.enc` (consistent snapshots of `storage/app/public` and `storage/app/private`)
- `manifest.json` (`HKDF-SHA-256` + `HMAC-SHA-256` authenticated manifest with SHA-256 checksums)

**Offsite S3 Backup**: Disabled by default (`BACKUP_OFFSITE_ENABLED=false`). Enable only after provisioning S3-compatible credentials (`AWS_*`).

### 8.2 Full Restore (Database + Uploaded Media)
Run `sentravax:restore` using an allowlisted staging database and `sentravax_migrator` credentials (if restoring from offsite S3, download the verified bundle directory to local staging first):
```bash
cd /var/www/sentravax/backend
php artisan sentravax:restore /var/www/sentravax/backend/storage/app/backups/sentravax_backup_YYYY_MM_DD_His \
  --target-db=sentravax_staging \
  --require-signed-manifest \
  --journal=/var/www/sentravax/backend/storage/app/backups/restore_journal.json
```
Verify PostGIS, baseline triggers (`pg_trigger`), `storage:link`, and private/public media accessibility before switching traffic.

---

## 9. Monitoring, Logs, Restart & Troubleshooting

- **Health Endpoint**: `curl -s https://sentravax.example.id/api/v1/health` (checks DB, PostGIS, storage writability, queue, latest sync).
- **Application Logs**: `backend/storage/logs/laravel.log` (`LOG_STACK=daily` and `LOG_DAILY_DAYS=14` in `.env` for 14-day rotation).
- **Email Verification (Production SMTP)**: Configure `MAIL_MAILER=smtp`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, and `MAIL_FROM_ADDRESS` in server `.env` (never commit SMTP secrets) so newly registered users receive verification links for `/preparedness/checklist/sync`.
- **Encrypted Backups & Private Media**: Set `BACKUP_ENCRYPTION_KEY` (`base64:<32-bytes>`) in `/etc/sentravax/backend.env` (`0600`, `www-data`), keep `storage/app/private` (`0750`) and `storage/app/backups` (`0750`) non-public, and never expose `/storage/community_reports/*` via Nginx.
- **Offsite S3 Backup & Operational Alerting**: Keep `BACKUP_OFFSITE_ENABLED=false` until S3-compatible credentials (`AWS_*`) are provisioned in `/etc/sentravax/backend.env`. Admin operational health (`GET /api/v1/admin/monitoring/system-health`) reports `HEALTHY` / `DEGRADED` / `FAILED` / `UNKNOWN` from verifiable scheduler/backup/offsite/restore/queue/disk state without exposing secrets. Configure `MONITORING_ALERTS_ENABLED=true` with `MONITORING_ALERT_WEBHOOK_URL` and/or `MONITORING_ALERT_EMAIL` for failure notifications.
- **PostgreSQL Least-Privilege Roles**: Provision `sentravax_migrator` (table/object owner for migrations and `sentravax:restore`) and `sentravax_app` (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`, non-member of owner/migrator, `REVOKE TRUNCATE`, `REVOKE CREATE ON SCHEMA public FROM PUBLIC`, DML + sequence `USAGE, SELECT` only). Never run the web/queue runtime as `postgres` or `sentravax_migrator` in production.
- **Worker Logs**: `/var/log/sentravax/worker.log`.
- **Service Restart**:
  ```bash
  sudo systemctl reload php8.4-fpm nginx
  cd /var/www/sentravax/backend && php artisan queue:restart
  ```
- **Common Troubleshooting**:
  - *`419 CSRF token mismatch`*: Verify `SANCTUM_STATEFUL_DOMAINS`, `CORS_ALLOWED_ORIGINS`, `TRUSTED_PROXIES`, and `SESSION_SECURE_COOKIE=true` (requires HTTPS).
  - *`geometry` type error on migrate*: Run `CREATE EXTENSION IF NOT EXISTS postgis;` on the target database before `php artisan migrate --force`.

---

## 10. Safe Application Update & Rollback

### Update
1. Take a pre-deploy backup: `php artisan sentravax:backup`.
2. Pull verified release tag/commit and rebuild frontend (`npm ci && npm run build`) and backend (`composer install --no-dev --optimize-autoloader`).
3. Run additive migrations: `php artisan migrate --force`.
4. Rebuild caches & restart workers: `php artisan optimize && php artisan queue:restart`.

### Rollback
1. Check out previous stable release tag and rebuild `frontend/dist` + `composer install --no-dev`.
2. Clear and re-cache: `php artisan optimize:clear && php artisan optimize`.
3. Restart PHP-FPM, Nginx, and `php artisan queue:restart`.
4. If database rollback is required, restore from the pre-deploy `.sql` backup into a clean DB rather than running destructive migrations.
