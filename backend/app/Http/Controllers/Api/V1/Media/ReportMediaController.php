<?php

namespace App\Http\Controllers\Api\V1\Media;

use App\Http\Controllers\Controller;
use App\Models\CommunityReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class ReportMediaController extends Controller
{
    private const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];

    private const ALLOWED_MIMES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];

    /**
     * Stream a community report evidence photo to authorized users only.
     *
     * Access policy:
     * - Admin and Intelligence: authorized for all reports.
     * - User: authorized only for reports they own (user_id matches).
     * - Guest: unauthenticated requests are rejected by auth:sanctum (401).
     */
    public function show(Request $request, int $id): BinaryFileResponse|JsonResponse
    {
        $user = $request->user();
        $report = CommunityReport::query()
            ->select(['id', 'user_id', 'photo_path', 'status'])
            ->find($id);

        if (! $report) {
            return response()->json([
                'success' => false,
                'message' => 'Laporan bencana tidak ditemukan.',
            ], 404);
        }

        if (! $this->isAuthorized($user, $report)) {
            return response()->json([
                'success' => false,
                'message' => 'Anda tidak memiliki izin untuk mengakses foto laporan ini.',
            ], 403);
        }

        $photoPath = (string) ($report->photo_path ?? '');
        if ($photoPath === '') {
            return response()->json([
                'success' => false,
                'message' => 'Laporan ini tidak memiliki lampiran foto.',
            ], 404);
        }

        if (! $this->isSafeRelativePath($photoPath)) {
            return response()->json([
                'success' => false,
                'message' => 'Referensi berkas foto tidak valid.',
            ], 400);
        }

        $resolved = $this->resolveExistingFile($photoPath);
        if (! $resolved) {
            return response()->json([
                'success' => false,
                'message' => 'Berkas foto laporan tidak ditemukan.',
            ], 404);
        }

        [$fullPath, $mime] = $resolved;
        $ext = self::ALLOWED_MIMES[$mime];

        return response()->file($fullPath, [
            'Content-Type' => $mime,
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => sprintf('inline; filename="report-%d-evidence.%s"', $report->id, $ext),
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    private function isAuthorized($user, CommunityReport $report): bool
    {
        if (! $user) {
            return false;
        }

        if (in_array($user->role, ['admin', 'intelligence'], true)) {
            return true;
        }

        return $report->user_id !== null && (int) $report->user_id === (int) $user->id;
    }

    private function isSafeRelativePath(string $path): bool
    {
        if (str_contains($path, "\0") || str_contains($path, '\\') || str_contains($path, '..')) {
            return false;
        }

        if (str_starts_with($path, '/')) {
            return false;
        }

        if (! preg_match('#^community_reports/[A-Za-z0-9._-]+$#', $path)) {
            return false;
        }

        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));

        return in_array($ext, self::ALLOWED_EXTENSIONS, true);
    }

    /**
     * Resolve file from private ('local') disk first, with fallback to legacy ('public') disk.
     *
     * @return array{0: string, 1: string}|null [absolutePath, validatedMime]
     */
    private function resolveExistingFile(string $relativePath): ?array
    {
        foreach (['local', 'public'] as $diskName) {
            $disk = Storage::disk($diskName);
            if (! $disk->exists($relativePath)) {
                continue;
            }

            $rootReal = realpath($disk->path('community_reports'));
            $fileReal = realpath($disk->path($relativePath));

            if (! $rootReal || ! $fileReal || ! is_file($fileReal)) {
                continue;
            }

            $normalizedRoot = rtrim($rootReal, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
            if (! str_starts_with($fileReal, $normalizedRoot)) {
                continue;
            }

            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            $mime = $finfo ? finfo_file($finfo, $fileReal) : null;
            if ($finfo) {
                finfo_close($finfo);
            }

            if (! is_string($mime) || ! isset(self::ALLOWED_MIMES[$mime])) {
                return null;
            }

            return [$fileReal, $mime];
        }

        return null;
    }
}
