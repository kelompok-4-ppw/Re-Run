<?php

namespace Database\Seeders;

use App\Models\Category;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * Re-Run hanya menjual T-shirt, jadi kategorinya adalah koleksi kaos
 * (sesuai filter di desain Figma): Essentials, Performance, Race Day, Trail.
 */
class CategorySeeder extends Seeder
{
    public function run(): void
    {
        foreach (['Essentials', 'Performance', 'Race Day', 'Trail'] as $name) {
            Category::updateOrCreate(
                ['slug' => Str::slug($name)],            // kunci pencarian
                ['name' => $name, 'is_active' => true]   // nilai yang diisi/diperbarui
            );
        }
    }
}
