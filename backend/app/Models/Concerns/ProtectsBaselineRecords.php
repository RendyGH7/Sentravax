<?php

namespace App\Models\Concerns;

use Illuminate\Database\Eloquent\Builder;
use RuntimeException;

/**
 * ProtectsBaselineRecords Trait
 *
 * Provides application-layer protection for immutable benchmark baseline records.
 *
 * ARCHITECTURAL PROTECTION BOUNDARIES:
 * 1. PROTECTED (ORM Layer):
 *    - Eloquent Model instance deletion ($model->delete())
 *    - Eloquent Model instance unauthorized updates ($model->update())
 *    - Eloquent Query Builder mass deletion (Model::where(...)->delete())
 *    - Eloquent Query Builder force deletion (Model::where(...)->forceDelete())
 *    - Eloquent Query Builder mass update (Model::where(...)->update([...]))
 *    - Eloquent Query Builder table truncation (Model::truncate())
 *    - Eloquent Query Builder upsert operations (Model::upsert([...]))
 *
 * 2. UNPROTECTED / BYPASS VECTORS (Database Connection Layer):
 *    - Direct Database Query Builder (DB::table('...')->delete())
 *    - Raw SQL executions (DB::statement('DELETE FROM ...'))
 *    - Direct database management clients (psql, DBeaver, pgAdmin)
 *    - PostgreSQL foreign key ON DELETE CASCADE triggered by raw SQL
 *
 * Note: Absolute database-level protection in production environments requires
 * PostgreSQL triggers (BEFORE DELETE/UPDATE) and privilege restrictions (REVOKE TRUNCATE).
 */
trait ProtectsBaselineRecords
{
    /**
     * Determine if this model instance represents an immutable baseline record.
     */
    public function isBaselineRecord(): bool
    {
        if (defined(static::class . '::BASELINE_COLUMN')) {
            return (bool) $this->getAttribute(static::BASELINE_COLUMN);
        }

        $baselineIds = defined(static::class . '::BASELINE_IDS') ? static::BASELINE_IDS : [];
        if (!empty($baselineIds) && in_array($this->getKey(), $baselineIds, true)) {
            return true;
        }

        if (method_exists($this, 'isSemanticBaselineRecord')) {
            return $this->isSemanticBaselineRecord();
        }

        return false;
    }

    /**
     * Boot the trait to guard against model instance deletion and unauthorized modification.
     */
    public static function bootProtectsBaselineRecords(): void
    {
        static::deleting(function ($model) {
            if ($model->isBaselineRecord()) {
                throw new RuntimeException(
                    sprintf(
                        "Operasi ditolak: Record baseline %s #%s dilindungi dari penghapusan.",
                        class_basename($model),
                        $model->getKey()
                    )
                );
            }
        });

        static::updating(function ($model) {
            // DataSource models are permitted to update sync timestamps and connectivity status,
            // but immutable baseline identity columns remain protected.
            if (class_basename($model) === 'DataSource') {
                if ($model->isBaselineRecord() && $model->isDirty(['is_baseline', 'baseline_key', 'name', 'provider', 'endpoint_url'])) {
                    throw new RuntimeException(
                        sprintf(
                            "Operasi ditolak: Identitas baseline DataSource #%s dilindungi dari modifikasi.",
                            $model->getKey()
                        )
                    );
                }

                return;
            }

            if ($model->isBaselineRecord()) {
                throw new RuntimeException(
                    sprintf(
                        "Operasi ditolak: Record baseline %s #%s dilindungi dari pembaruan atau modifikasi.",
                        class_basename($model),
                        $model->getKey()
                    )
                );
            }
        });
    }

    /**
     * Create a new Eloquent query builder that intercepts mass-delete, mass-update,
     * truncate, and upsert operations that target baseline records.
     */
    public function newEloquentBuilder($query): Builder
    {
        return new class($query) extends Builder {
            public function delete()
            {
                $this->guardAgainstBaselineAction('penghapusan (mass delete)');
                return parent::delete();
            }

            public function forceDelete()
            {
                $this->guardAgainstBaselineAction('penghapusan paksa (force delete)');
                return parent::forceDelete();
            }

            public function update(array $values)
            {
                if (array_key_exists('is_baseline', $values) || array_key_exists('baseline_key', $values)) {
                    throw new RuntimeException(
                        sprintf(
                            "Operasi query builder ditolak: Kolom identitas baseline %s tidak dapat dimodifikasi via mass update.",
                            class_basename($this->model)
                        )
                    );
                }

                // DataSource sync updates (e.g. last_fetched_at, status) are allowed
                if (class_basename($this->model) !== 'DataSource') {
                    $this->guardAgainstBaselineAction('pembaruan massal (mass update)');
                }
                return parent::update($values);
            }

            public function truncate()
            {
                if (defined(get_class($this->model) . '::BASELINE_COLUMN')) {
                    $col = $this->model::BASELINE_COLUMN;
                    if ($this->model->newQueryWithoutScopes()->where($col, true)->exists()) {
                        throw new RuntimeException(
                            sprintf(
                                "Operasi query builder ditolak: Percobaan truncate menargetkan tabel record baseline %s.",
                                class_basename($this->model)
                            )
                        );
                    }

                    return parent::truncate();
                }

                $baselineIds = defined(get_class($this->model) . '::BASELINE_IDS')
                    ? $this->model::BASELINE_IDS
                    : [];

                if (!empty($baselineIds)) {
                    throw new RuntimeException(
                        sprintf(
                            "Operasi query builder ditolak: Percobaan truncate menargetkan tabel record baseline %s.",
                            class_basename($this->model)
                        )
                    );
                }

                return parent::truncate();
            }

            public function upsert(array $values, $uniqueBy, $update = null)
            {
                if (defined(get_class($this->model) . '::BASELINE_COLUMN') && class_basename($this->model) !== 'DataSource') {
                    $col = $this->model::BASELINE_COLUMN;
                    $uniqueCols = is_array($uniqueBy) ? $uniqueBy : [$uniqueBy];

                    foreach ($values as $row) {
                        if (! is_array($row)) {
                            continue;
                        }
                        if (! empty($row[$col]) || ! empty($row['baseline_key'])) {
                            throw new RuntimeException(
                                sprintf(
                                    "Operasi query builder ditolak: Percobaan upsert menargetkan record baseline %s.",
                                    class_basename($this->model)
                                )
                            );
                        }

                        // Check if any unique conflict key in this row collides with an existing baseline row
                        $matchQuery = $this->model->newQueryWithoutScopes()->where($col, true);
                        $hasAllUniqueCols = true;
                        foreach ($uniqueCols as $uCol) {
                            if (! array_key_exists($uCol, $row) || $row[$uCol] === null) {
                                $hasAllUniqueCols = false;
                                break;
                            }
                            $matchQuery->where($uCol, $row[$uCol]);
                        }

                        $matchedBaseline = $hasAllUniqueCols ? $matchQuery->first() : null;
                        if ($matchedBaseline !== null) {
                            throw new RuntimeException(
                                sprintf(
                                    "Operasi query builder ditolak: Konflik unique key upsert menargetkan record baseline %s #%s.",
                                    class_basename($this->model),
                                    $matchedBaseline->getKey()
                                )
                            );
                        }
                    }

                    return parent::upsert($values, $uniqueBy, $update);
                }

                $baselineIds = defined(get_class($this->model) . '::BASELINE_IDS')
                    ? $this->model::BASELINE_IDS
                    : [];

                if (!empty($baselineIds) && class_basename($this->model) !== 'DataSource') {
                    $keyName = $this->model->getKeyName();
                    foreach ($values as $row) {
                        if (isset($row[$keyName]) && in_array($row[$keyName], $baselineIds, true)) {
                            throw new RuntimeException(
                                sprintf(
                                    "Operasi query builder ditolak: Percobaan upsert menargetkan record baseline %s #%s.",
                                    class_basename($this->model),
                                    $row[$keyName]
                                )
                            );
                        }
                    }
                }

                return parent::upsert($values, $uniqueBy, $update);
            }

            protected function guardAgainstBaselineAction(string $action): void
            {
                if (defined(get_class($this->model) . '::BASELINE_COLUMN')) {
                    $col = $this->model::BASELINE_COLUMN;
                    if ((clone $this)->where($col, true)->exists()) {
                        throw new RuntimeException(
                            sprintf(
                                "Operasi query builder ditolak: Percobaan %s menargetkan record baseline %s (dilindungi dari operasi massal).",
                                $action,
                                class_basename($this->model)
                            )
                        );
                    }
                    return;
                }

                $baselineIds = defined(get_class($this->model) . '::BASELINE_IDS')
                    ? $this->model::BASELINE_IDS
                    : [];

                if (empty($baselineIds)) {
                    return;
                }

                $keyName = $this->model->getKeyName();
                $targetsBaseline = (clone $this)->whereIn($keyName, $baselineIds)->exists();

                if ($targetsBaseline) {
                    throw new RuntimeException(
                        sprintf(
                            "Operasi query builder ditolak: Percobaan %s menargetkan record baseline %s (dilindungi dari operasi massal).",
                            $action,
                            class_basename($this->model)
                        )
                    );
                }
            }
        };
    }
}
