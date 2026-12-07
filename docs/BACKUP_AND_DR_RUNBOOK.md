# SENTRAVAX Backup, Encryption & Disaster Recovery Runbook

## 1. Key Management (`APP_KEY` & `BACKUP_ENCRYPTION_KEY`)

- **Never commit keys** to Git, `.env.example`, frontend code, or logs.
- **Never pass `BACKUP_ENCRYPTION_KEY` via CLI arguments** (process lists are visible to local users). Always supply it via protected server environment variables (e.g., `/etc/sentravax/backend.env` with `0600` permissions owned by `www-data`).
- **Key Generation (32-byte CSPRNG)**:
  ```bash
  php -r "echo 'base64:' . base64_encode(random_bytes(32)) . PHP_EOL;"
  ```
- **Format**: `BackupEncryptionService` accepts `base64:<44-char>` (decoding to exactly 32 bytes) or 64-character hex (`hex:...` or raw 64 hex chars). Plain 32-character ASCII passphrases are rejected.
- **Loss-of-Key Risk**: AES-256-GCM authenticated encryption is **irreversible without the exact key**. Losing `BACKUP_ENCRYPTION_KEY` permanently prevents decrypting historical `.enc` backup bundles. Store a sealed offline/escrow copy in an enterprise password manager or HSM/KMS separate from the application server.
- **Key Rotation**:
  1. Generate a new `BACKUP_ENCRYPTION_KEY` and deploy it to the backup runner environment.
  2. Retain the previous key in secure escrow until all backup bundles encrypted under the old key expire past `BACKUP_RETENTION_DAYS`.
  3. **Operational Limitation**: Both the manifest HMAC (`sentravax-backup-manifest-hmac-v1`) and recovery journal HMAC (`sentravax-restore-journal-hmac-v1`) are derived from `BACKUP_ENCRYPTION_KEY` via HKDF-SHA-256. Resuming an interrupted restore session after key rotation requires supplying the original `BACKUP_ENCRYPTION_KEY` used when that bundle and journal were created.

## 2. Running Atomic Backup (`sentravax:backup`)

- Backups are built in a temporary `.tmp_backup_*` directory, verified (including AES-256-GCM decryption roundtrip + SHA-256), and atomically promoted to `sentravax_backup_<timestamp>` only after all checks pass.
- Plaintext `.sql` and `.tar.gz` artifacts are deleted immediately after `.enc` verification succeeds.

## 3. Isolated Staging Restore (`sentravax:restore`)

- `sentravax:restore` **hard-blocks** `sentravax_db`, `sentravax_demo`, `postgres`, `template0`, and `template1`.
- Only databases explicitly listed in `BACKUP_RESTORE_ALLOWED_DATABASES` (default: `sentravax_staging_dr,sentravax_dr_drill_tmp`) are accepted.
- Target databases with existing tables require explicit `--allow-existing`.
- Existing differing media files require explicit `--overwrite-media`.

## 4. Database-Level Baseline Protection Design (Phase 8.22 Audit)

- **Current State**: `CommunityReport` uses explicit `is_baseline` + `baseline_key`, enforced at the ORM/Query Builder layer by `ProtectsBaselineRecords`. `Shelter`, `HazardEvent`, `RiskAssessment`, `AiInsight`, and `DataSource` still use `BASELINE_IDS`.
- **Target PostgreSQL Hardening**:
  1. Migrate `shelters`, `hazard_events`, `risk_assessments`, `ai_insights`, and `data_sources` to explicit `is_baseline BOOLEAN NOT NULL DEFAULT false` + `baseline_key VARCHAR(64) NULL UNIQUE`.
  2. Separate PostgreSQL roles: `sentravax_migrator` (table owner, used only for migrations and `sentravax:restore`) vs `sentravax_app` (runtime `SELECT/INSERT/UPDATE/DELETE` only, `REVOKE TRUNCATE`).
  3. Attach a PostgreSQL `BEFORE UPDATE OR DELETE` trigger on baseline tables checking `IF OLD.is_baseline = true` (with an exception for `data_sources` sync metadata columns `last_fetched_at` / `status` and session-local `current_setting('sentravax.allow_baseline_maintenance', true) = 'on'` restricted to `sentravax_migrator`).
  4. **Restore Compatibility**: `pg_dump` restores triggers after table `COPY`/inserts, so restoring a backup into a clean staging DB succeeds without trigger interference.


## Offsite Encrypted Backup & Verification (Phase 8.23)

- **Configuration**: Set `BACKUP_OFFSITE_ENABLED=true`, `BACKUP_OFFSITE_DISK=s3`, `BACKUP_OFFSITE_PREFIX=sentravax-backups`, plus S3-compatible credentials (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`, `AWS_BUCKET`, and `AWS_ENDPOINT` / `AWS_USE_PATH_STYLE_ENDPOINT=true` for R2/MinIO/Spaces) in `/etc/sentravax/backend.env` (`0600`).
- **Unique Object Keys**: Only finalized, HMAC-signed bundles are uploaded to `{prefix}/{bundle_dir}/{filename}`. Staging `.tmp_backup_*` directories are never uploaded.
- **Post-Upload Verification**: Each uploaded object is verified for existence, exact byte size, and local SHA-256 after downloading to a temporary file (never trusting remote ETag as SHA-256).
- **Failure & Local Restore**: If offsite upload or verification fails, `sentravax:backup` exits non-zero (`1`), logs a redacted error, preserves the local backup bundle intact, and triggers an optional operational alert. Local restore (`php artisan sentravax:restore`) does not require S3 connectivity.
- **Safe Local Retention**: `php artisan sentravax:prune-backups` (scheduled daily at `03:00`) preserves at least `--min-keep=1` valid finalized backup, never deletes offsite objects, and skips pruning whenever the latest recorded backup status is `FAILED`.
