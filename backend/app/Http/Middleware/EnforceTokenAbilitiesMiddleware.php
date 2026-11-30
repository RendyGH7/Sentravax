<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\TransientToken;
use Symfony\Component\HttpFoundation\Response;

class EnforceTokenAbilitiesMiddleware
{
    /**
     * Enforce Sanctum personal access token abilities for stateless machine tokens.
     * Browser SPA sessions (TransientToken) are unaffected.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user) {
            return $next($request);
        }

        $token = $user->currentAccessToken();
        if (! $token || $token instanceof TransientToken) {
            return $next($request);
        }

        // Allow Sanctum::actingAs($user) test mocks when no abilities are attached
        if (! $token->exists && empty($token->abilities)) {
            return $next($request);
        }

        // Allow self-inspection and self-revocation/logout for any valid token
        if ($request->is('api/v1/auth/me', 'api/v1/auth/logout', 'api/v1/auth/token/revoke')) {
            return $next($request);
        }

        $method = strtoupper($request->method());
        if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
            $requiredAbility = 'read';
        } elseif (str_contains($request->path(), 'sync')) {
            $requiredAbility = 'sync';
        } else {
            $requiredAbility = 'write';
        }

        if (! $user->tokenCan($requiredAbility)) {
            return response()->json([
                'success' => false,
                'message' => "Token API tidak memiliki izin [{$requiredAbility}] untuk operasi ini.",
                'error' => 'INSUFFICIENT_TOKEN_ABILITY',
            ], Response::HTTP_FORBIDDEN);
        }

        return $next($request);
    }
}
