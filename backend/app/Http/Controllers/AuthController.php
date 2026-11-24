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
            'name'     => ['required', 'string', 'max:255'],
            'email'    => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'phone'    => ['nullable', 'string', 'max:20'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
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
            'user' => [
                'id'    => $user->id,
                'name'  => $user->name,
                'email' => $user->email,
                'phone' => $user->phone ?? null,
                'role'  => $user->role ?? 'customer',
            ],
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

        if (!$user || !Hash::check($validated['password'], $user->password)) {
            return $this->errorResponse('Email atau password salah.', 401);
        }

        $expiresAt = $request->boolean('remember_me')
            ? now()->addDays(30)
            : now()->addDay();

        $token = $user->createToken('auth_token', ['*'], $expiresAt)->plainTextToken;

        return $this->apiResponse([
            'user' => [
                'id'    => $user->id,
                'name'  => $user->name,
                'email' => $user->email,
                'phone' => $user->phone ?? null,
                'role'  => $user->role ?? 'customer',
            ],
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
     * Mengembalikan profil user yang sedang login beserta role-nya.
     */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        return $this->apiResponse([
            'id'    => $user->id,
            'name'  => $user->name,
            'email' => $user->email,
            'phone' => $user->phone ?? null,
            'role'  => $user->role ?? 'customer',
        ], 'Data profil berhasil diambil.', 200);
    }
}