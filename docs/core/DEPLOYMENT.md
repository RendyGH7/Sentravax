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
CREATE DATABASE sentravax_prod WITH OWNER postgres ENCODING 'UTF8';
\c sentravax_prod
CREATE EXTENSION IF NOT EXISTS postgis;
SELECT PostGIS_Version();
```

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

Then run safe additive migrations and cache configuration:
```bash
cd /var/www/sentravax/backend
php artisan migrate --force
php artisan config:cache
php artisan route:cache
php artisan view:cache
```
> **IMPORTANT**: Never run `php artisan migrate:fresh` or `db:ensure-baseline` in production.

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
- `0 3 * * * find /var/www/sentravax/backend/storage/app/backups -name "sentravax_backup_*.sql" -mtime +14 -delete`

Verify registered schedules:
```bash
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
Creates a timestamped bundle at `storage/app/backups/sentravax_backup_YYYY_MM_DD_His/` containing:
- `database.sql` (PostgreSQL + PostGIS dump, no `.env` or secrets)
- `public_uploads.tar.gz` (consistent snapshot of `storage/app/public` user uploads)
- `manifest.json` (file sizes and SHA-256 checksums for integrity verification)

**Off-Server & Encryption Recommendation**: Sync completed backup bundles to encrypted off-server object storage (e.g., S3/R2 with server-side encryption or `gpg` / `age` client-side encryption) and retain local copies for 14 days.

### 8.2 Full Restore (Database + Uploaded Media)
1. Verify checksums in `manifest.json` (`sha256sum database.sql public_uploads.tar.gz`).
2. Restore database to a clean target database:
```bash
psql -h 127.0.0.1 -U postgres -d postgres -c "CREATE DATABASE sentravax_restore;"
psql -h 127.0.0.1 -U postgres -d sentravax_restore -v ON_ERROR_STOP=1 -f /path/to/sentravax_backup_YYYY_MM_DD_His/database.sql
```
3. Restore uploaded media files:
```bash
tar -xzf /path/to/sentravax_backup_YYYY_MM_DD_His/public_uploads.tar.gz -C /var/www/sentravax/backend/storage/app/public
```
4. Verify PostGIS, table count (`39`), migrations (`26`), `storage:link`, and uploaded image accessibility before switching traffic.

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
