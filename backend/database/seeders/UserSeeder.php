<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

/**
 * Akun untuk testing (hanya untuk lingkungan lokal, bukan produksi):
 *   admin@rerun.test     / password123  (role: admin)
 *   customer@rerun.test  / password123  (role: customer, profil terisi lengkap)
 */
class UserSeeder extends Seeder
{
    public function run(): void
    {
        $this->makeUser('Admin Re-Run', 'admin@rerun.test', '081200000001', 'admin');

        $this->makeUser('Customer Demo', 'customer@rerun.test', '081200000002', 'customer', [
            'favorite_size' => 'M',
            'address'       => 'Jl. Merdeka No. 10, RT 02/RW 05',
            'city'          => 'Jakarta Selatan',
            'postal_code'   => '12345',
        ]);
    }

    private function makeUser(string $name, string $email, string $phone, string $role, array $profile = []): void
    {
        // firstOrNew = cari berdasarkan email, kalau belum ada buat baru (tidak dobel saat seeder diulang).
        // forceFill = isi semua kolom tanpa terhalang $fillable, jadi role pasti tersimpan.
        User::firstOrNew(['email' => $email])
            ->forceFill([
                'name'     => $name,
                'phone'    => $phone,
                'password' => Hash::make('password123'),
                'role'     => $role,
            ] + $profile)
            ->save();
    }
}
