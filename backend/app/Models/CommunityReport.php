<?php

namespace App\Models;

use App\Models\Concerns\ProtectsBaselineRecords;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

class CommunityReport extends Model
{
    protected $table = 'community_reports';

    protected $fillable = [
        'tracking_code',
        'user_id',
        'hazard_type_id',
        'region_id',
        'title',
        'description',
        'photo_path',
        'media',
        'status',
        'cluster_id',
        'verified_by',
        'verified_at',
        'moderation_notes',
    ];

    public static function generateTrackingCode(): string
    {
        return 'SVX-REP-' . strtoupper(bin2hex(random_bytes(8)));
    }

    protected static function booted(): void
    {
        static::creating(function (CommunityReport $report): void {
            if (empty($report->tracking_code)) {
                $report->tracking_code = static::generateTrackingCode();
            }
            if ($report->getAttribute('is_baseline') === null) {
                $report->setAttribute('is_baseline', false);
            }
        });
    }

    protected $appends = [
        'photo_url',
    ];

    /**
     * Resolves the authorized API media URL for the report documentation photo.
     */
    public function getPhotoUrlAttribute(): ?string
    {
        if (empty($this->photo_path) || empty($this->id)) {
            return null;
        }

        return "/api/v1/media/reports/{$this->id}/photo";
    }

    protected function casts(): array
    {
        return [
            'media' => 'array',
            'verified_at' => 'datetime',
            'is_baseline' => 'boolean',
        ];
    }

    use ProtectsBaselineRecords;

    public const BASELINE_COLUMN = 'is_baseline';

    public function verifications(): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        return $this->hasMany(ReportVerification::class, 'community_report_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    public function hazardType(): BelongsTo
    {
        return $this->belongsTo(HazardType::class, 'hazard_type_id');
    }

    public function region(): BelongsTo
    {
        return $this->belongsTo(Region::class, 'region_id');
    }
}
