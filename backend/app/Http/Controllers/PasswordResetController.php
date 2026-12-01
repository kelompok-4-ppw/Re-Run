<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

class PasswordResetController extends Controller
{
    /**
     * POST /api/forgot-password
     * Membuat token reset password & mengirimkannya ke email user.
     */
    public function sendResetLink(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'string', 'email', 'exists:users,email'],
        ]);

        $plainToken = Str::random(64);

        DB::table('password_reset_tokens')->updateOrInsert(
            ['email' => $validated['email']],
            [
                'token'      => Hash::make($plainToken),
                'created_at' => now(),
            ]
        );

        $frontendUrl = rtrim((string) env('FRONTEND_URL', 'http://localhost:3000'), '/');
        $resetUrl = $frontendUrl . '/reset-password?token=' . $plainToken . '&email=' . urlencode($validated['email']);

        Mail::raw(
            "Halo,\n\nKami menerima permintaan reset password untuk akun Re-Run Anda.\n" .
            "Tautan reset: {$resetUrl}\n" .
            "Token reset: {$plainToken}\n\n" .
            "Token ini berlaku selama 60 menit.",
            function ($message) use ($validated) {
                $message->to($validated['email'])
                    ->subject('Reset Password Akun Re-Run');
            }
        );

        return $this->apiResponse(null, 'Tautan dan token reset password telah dikirim ke email Anda.', 200);
    }

    /**
     * POST /api/reset-password
     * Memverifikasi token & memperbarui password user.
     */
    public function reset(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email'    => ['required', 'string', 'email', 'exists:users,email'],
            'token'    => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $record = DB::table('password_reset_tokens')
            ->where('email', $validated['email'])
            ->first();

        if (!$record || !Hash::check($validated['token'], $record->token)) {
            return $this->errorResponse('Token reset password tidak valid.', 422);
        }

        $expireMinutes = (int) config('auth.passwords.users.expire', 60);
        if (Carbon::parse($record->created_at)->addMinutes($expireMinutes)->isPast()) {
            DB::table('password_reset_tokens')->where('email', $validated['email'])->delete();

            return $this->errorResponse('Token reset password telah kedaluwarsa.', 422);
        }

        $user = User::where('email', $validated['email'])->firstOrFail();
        $user->update([
            'password' => Hash::make($validated['password']),
        ]);

        DB::table('password_reset_tokens')->where('email', $validated['email'])->delete();
        $user->tokens()->delete();

        return $this->apiResponse(null, 'Password berhasil diperbarui. Silakan login kembali.', 200);
    }
}