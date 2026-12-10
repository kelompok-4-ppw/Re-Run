<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Laravel\Socialite\Facades\Socialite;

class SocialAuthController extends Controller
{
    /**
     * GET /api/auth/google
     * Mengarahkan user ke halaman login Google OAuth (atau mengembalikan URL jika request JSON).
     */
    public function redirectToGoogle(Request $request): JsonResponse|RedirectResponse
    {
        if (empty(config('services.google.client_id')) || empty(config('services.google.client_secret'))) {
            return $this->errorResponse('Konfigurasi Google OAuth belum diatur di server.', 500);
        }

        $redirectUrl = Socialite::driver('google')
            ->stateless()
            ->redirect()
            ->getTargetUrl();

        if ($request->wantsJson()) {
            return $this->apiResponse([
                'redirect_url' => $redirectUrl,
            ], 'URL autentikasi Google berhasil dibuat.', 200);
        }

        return redirect()->away($redirectUrl);
    }

    /**
     * GET /api/auth/google/callback
     * Menangani callback Google OAuth, auto-create/link akun, & redirect ke Frontend membawa token Sanctum.
     */
    public function handleGoogleCallback(Request $request): JsonResponse|RedirectResponse
    {
        $frontendLoginUrl = rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/') . '/login';

        try {
            $googleUser = Socialite::driver('google')->stateless()->user();
        } catch (\Throwable $e) {
            if ($request->wantsJson()) {
                return $this->errorResponse('Autentikasi Google gagal atau kode otorisasi tidak valid.', 401);
            }

            $errorQuery = http_build_query([
                'google_error' => 'Autentikasi Google gagal atau dibatalkan.',
            ]);

            return redirect()->away("{$frontendLoginUrl}?{$errorQuery}");
        }

        $hasGoogleId = Schema::hasColumn('users', 'google_id');
        $hasRole     = Schema::hasColumn('users', 'role');

        $user = User::where('email', $googleUser->getEmail())
            ->when($hasGoogleId, fn ($query) => $query->orWhere('google_id', $googleUser->getId()))
            ->first();

        if ($user) {
            if ($hasGoogleId && empty($user->google_id)) {
                $user->forceFill(['google_id' => $googleUser->getId()])->save();
            }
        } else {
            $attributes = [
                'name'              => $googleUser->getName() ?: explode('@', $googleUser->getEmail())[0],
                'email'             => $googleUser->getEmail(),
                'password'          => Hash::make(Str::random(32)),
                'email_verified_at' => now(),
            ];

            if ($hasGoogleId) {
                $attributes['google_id'] = $googleUser->getId();
            }

            if ($hasRole) {
                $attributes['role'] = 'customer';
            }

            $user = User::forceCreate($attributes);
        }

        $token = $user->createToken('google_auth_token', ['*'], now()->addDays(7))->plainTextToken;

        if ($request->wantsJson()) {
            return $this->apiResponse([
                'user' => [
                    'id'        => $user->id,
                    'name'      => $user->name,
                    'email'     => $user->email,
                    'phone'     => $user->phone ?? null,
                    'role'      => $user->role ?? 'customer',
                    'google_id' => $user->google_id ?? null,
                ],
                'token'      => $token,
                'token_type' => 'Bearer',
            ], 'Login dengan Google berhasil.', 200);
        }

        $successQuery = http_build_query([
            'token' => $token,
        ]);

        return redirect()->away("{$frontendLoginUrl}?{$successQuery}");
    }
}