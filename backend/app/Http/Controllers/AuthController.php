<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    /**
     * POST /api/register
     * Registrasi akun customer baru & langsung kembalikan token Sanctum.
     */
    public function register(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name'           => ['required', 'string', 'max:255'],
            'email'          => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'phone'          => ['nullable', 'string', 'max:20'],
            'password'       => ['required', 'string', 'min:8', 'confirmed'],
            'terms_accepted' => ['required', 'accepted'],
        ]);

        $user = User::create([
            'name'     => $validated['name'],
            'email'    => $validated['email'],
            'phone'    => $validated['phone'] ?? null,
            'password' => Hash::make($validated['password']),
            'role'     => 'customer',
        ]);

        $token = $user->createToken('auth_token', ['*'], now()->addDay())->plainTextToken;

        return $this->apiResponse([
            'user'       => $this->formatUser($user),
            'token'      => $token,
            'token_type' => 'Bearer',
        ], 'Registrasi berhasil.', 201);
    }

    /**
     * POST /api/login
     * Verifikasi kredensial & atur masa berlaku token berdasarkan remember_me.
     */
    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email'       => ['required', 'string', 'email'],
            'password'    => ['required', 'string'],
            'remember_me' => ['nullable', 'boolean'],
        ]);

        $user = User::where('email', $validated['email'])->first();

        if (! $user || ! Hash::check($validated['password'], $user->password)) {
            return $this->errorResponse('Email atau password salah.', 401);
        }

        $expiresAt = $request->boolean('remember_me')
            ? now()->addDays(30)
            : now()->addDay();

        $token = $user->createToken('auth_token', ['*'], $expiresAt)->plainTextToken;

        return $this->apiResponse([
            'user'       => $this->formatUser($user),
            'token'      => $token,
            'token_type' => 'Bearer',
        ], 'Login berhasil.', 200);
    }

    /**
     * POST /api/logout (auth:sanctum)
     * Menghapus token akses yang sedang digunakan.
     */
    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return $this->apiResponse(null, 'Logout berhasil.', 200);
    }

    /**
     * GET /api/me (auth:sanctum)
     * Mengembalikan profil lengkap user login beserta 5 pesanan terbaru.
     */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user();
        $recentOrders = $user->orders()
            ->with(['items', 'payment'])
            ->latest()
            ->limit(5)
            ->get();

        return $this->apiResponse([
            ...$this->formatUser($user),
            'recent_orders' => $recentOrders,
        ], 'Data profil berhasil diambil.', 200);
    }

    /**
     * PATCH /api/me (auth:sanctum)
     * Memperbarui data diri, ukuran favorit, dan alamat pengiriman user.
     */
    public function updateProfile(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name'          => ['sometimes', 'required', 'string', 'max:255'],
            'phone'         => ['sometimes', 'nullable', 'string', 'max:20'],
            'favorite_size' => ['sometimes', 'nullable', 'string', 'max:20'],
            'address'       => ['sometimes', 'nullable', 'string', 'max:500'],
            'city'          => ['sometimes', 'nullable', 'string', 'max:100'],
            'postal_code'   => ['sometimes', 'nullable', 'string', 'max:20'],
        ]);

        $user = $request->user();
        $user->update($validated);

        return $this->apiResponse(
            $this->formatUser($user->fresh()),
            'Profil berhasil diperbarui.',
            200
        );
    }

    private function formatUser(User $user): array
    {
        return [
            'id'            => $user->id,
            'name'          => $user->name,
            'email'         => $user->email,
            'phone'         => $user->phone,
            'role'          => $user->role ?? 'customer',
            'favorite_size' => $user->favorite_size,
            'address'       => $user->address,
            'city'          => $user->city,
            'postal_code'   => $user->postal_code,
        ];
    }
}