<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductVariant;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * 11 produk T-shirt sesuai desain Figma (nama, harga, badge, dan total stok).
 * Pembagian stok per ukuran adalah usulan yang jumlahnya mengikuti total di Figma.
 * Ukuran hanya XS, S, M, L, XL.
 *
 * Skenario data uji:
 *   - Produk habis total   : Pace Lite Tee, Race Day Tee, Club Run Tee
 *   - Varian habis         : AeroFit Running Tee ukuran XS
 *   - Stok menipis (<= 5)  : banyak varian
 *   - Badge                : new, pre_loved, limited, dan tanpa badge
 *
 * Jalankan dengan: php artisan migrate:fresh --seed
 */
class ProductSeeder extends Seeder
{
    private const SIZES = ['XS', 'S', 'M', 'L', 'XL'];

    private const MATERIAL = '88% polyester · 12% elastane';
    private const FIT = 'Regular fit, true to size';
    private const CARE = 'Machine wash cold, hang dry';
    private const SHIPPING = 'Ships in 1–2 days from Jakarta';
    private const SIZE_GUIDE = 'XS: Chest 52 cm · Length 68 cm | S: Chest 55 cm · Length 71 cm | M: Chest 58 cm · Length 74 cm | L: Chest 61 cm · Length 77 cm | XL: Chest 64 cm · Length 80 cm';
    private const CONDITION_PRELOVED = 'Like new · 9/10, no stains, no flaws';
    private const CONDITION_NEW = 'Brand new';

    public function run(): void
    {
        $habis = array_fill_keys(self::SIZES, 0);

        // [kode SKU, slug kategori, nama, harga (Rp), badge, unggulan, deskripsi, [ukuran => stok]]
        // URUTAN PENTING: produk dibuat dari yang paling lama ke yang paling baru.
        // Home (New Arrivals) mengambil produk terbaru, jadi empat produk Figma
        // (Boxy, Lightweight, Race Day, Pace Lite) sengaja diletakkan paling akhir.
        $products = [
            ['RR-SS-001', 'essentials',   'AeroFit Running Tee', 249000, 'new',       true,  'Lightweight, breathable running tee with a regular fit for daily mileage.', ['XS' => 0, 'S' => 6, 'M' => 3, 'L' => 5, 'XL' => 4]],
            ['RR-LS-014', 'performance',  'CoolDry Run Tee',     389000, 'pre_loved', true,  'Moisture-wicking tee that keeps you dry on long runs.',                      ['M' => 1, 'L' => 1, 'XL' => 1]],
            ['RR-SS-012', 'essentials',   'Seamless Run Tee',    199000, 'new',       false, 'Seamless construction for chafe-free comfort.',                              ['XS' => 2, 'S' => 4, 'M' => 6]],
            ['RR-SG-011', 'race-day',     'City Run Tee',        329000, null,        false, 'Easygoing tee that works for city runs and daily wear.',                    ['S' => 4, 'M' => 5, 'L' => 5]],
            ['RR-TR-031', 'trail',        'Trail Runner Tee',    179000, 'pre_loved', false, 'Durable tee built for dirt, sweat, and long trail days.',                    ['M' => 4, 'L' => 3, 'XL' => 2]],
            ['RR-ST-032', 'performance',  'Stride Run Tee',      229000, 'limited',   false, 'Limited run tee with a clean, stride-ready silhouette.',                     ['S' => 3, 'M' => 3, 'L' => 3]],
            ['RR-CL-033', 'essentials',   'Club Run Tee',        319000, 'limited',   false, 'Limited club edition tee for group runs.',                                  $habis],
            ['RR-LS-020', 'performance',  'Boxy Run Tee',        459000, 'new',       false, 'Boxy cut tee with room to move, for easy runs and rest days.',               ['M' => 5, 'L' => 4]],
            ['RR-SS-009', 'essentials',   'Lightweight Run Tee', 219000, 'new',       false, 'Featherweight everyday run tee with a soft hand feel.',                      ['S' => 2]],
            ['RR-RE-022', 'trail',        'Race Day Tee',        159000, null,        true,  'Clean, minimal tee made for race morning.',                                  $habis],
            ['RR-SG-007', 'race-day',     'Pace Lite Tee',       279000, 'limited',   true,  'Ultra-light race tee for faster, cooler runs.',                              $habis],
        ];

        $total = count($products);
        $base = now();

        foreach ($products as $i => [$kode, $categorySlug, $name, $price, $badge, $featured, $description, $sizes]) {
            $category = Category::where('slug', $categorySlug)->firstOrFail();
            $slug = Str::slug($name);

            // forceFill dipakai agar created_at bisa diatur (urutan "terbaru" untuk New Arrivals).
            $product = Product::withTrashed()->firstOrNew(['slug' => $slug]);
            $product->forceFill([
                'category_id'          => $category->id,
                'name'                 => $name,
                'description'          => $description,
                'base_price'           => $price,
                'badge'                => $badge,
                'condition'            => $badge === 'pre_loved' ? self::CONDITION_PRELOVED : self::CONDITION_NEW,
                'material'             => self::MATERIAL,
                'fit'                  => self::FIT,
                'size_guide'           => self::SIZE_GUIDE,
                'care_instructions'    => self::CARE,
                'shipping_return_info' => self::SHIPPING,
                'is_featured'          => $featured,
                'created_at'           => $base->copy()->subMinutes($total - $i),
                'deleted_at'           => null,
            ])->save();

            // Varian: satu baris per ukuran. SKU varian = <kode>-<ukuran>, mis. RR-SS-001-M.
            foreach ($sizes as $size => $stock) {
                ProductVariant::updateOrCreate(
                    ['product_id' => $product->id, 'size' => $size],
                    ['sku' => $kode . '-' . $size, 'stock' => $stock, 'low_stock_threshold' => 5]
                );
            }

            // Foto: foto pertama jadi foto utama. File aslinya belum ada;
            // frontend menampilkan siluet kaos bila gambar gagal dimuat.
            foreach ([1, 2] as $order) {
                ProductImage::updateOrCreate(
                    ['product_id' => $product->id, 'sort_order' => $order - 1],
                    ['image_path' => "products/{$slug}-{$order}.jpg", 'is_primary' => $order === 1]
                );
            }
        }
    }
}
