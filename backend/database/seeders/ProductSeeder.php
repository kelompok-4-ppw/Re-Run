<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductVariant;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * Produk dummy lengkap dengan varian ukuran (+ SKU dan stok) dan 2 foto placeholder.
 * Path foto hanya contoh; file aslinya belum ada di storage.
 *
 * Skenario data uji untuk QA:
 *   - Stok menipis (<= 5)  : banyak varian, mis. Vintage Band Tee ukuran S
 *   - Varian stok habis (0): Flannel Check Shirt XL, Denim Trucker Jacket XL
 *   - Produk stok habis    : Classic Bomber Jacket (semua ukuran 0)
 */
class ProductSeeder extends Seeder
{
    private const SIZE_GUIDE = 'S: lebar dada 50 cm | M: 53 cm | L: 56 cm | XL: 59 cm. Toleransi ukuran 1-2 cm.';
    private const CARE = 'Cuci dengan air dingin, balik pakaian sebelum dicuci, jangan diperas, jemur di tempat teduh.';
    private const SHIPPING = 'Dikirim dalam 1-2 hari kerja. Tukar ukuran maksimal 7 hari setelah barang diterima (barang belum dipakai).';

    public function run(): void
    {
        // [kategori, nama, harga, badge, kondisi, material, fit, unggulan, deskripsi, [ukuran => stok]]
        $products = [
            ['t-shirts',    'Vintage Band Tee',       85000,  'pre_loved', 'Preloved, 9/10',  'Cotton',        'Regular fit',  true,  'Soft washed cotton tee with a faded band print.',      ['S' => 5, 'M' => 8, 'L' => 6, 'XL' => 3]],
            ['t-shirts',    'Oversized Graphic Tee',  99000,  'new',       'Brand new',       'Cotton combed', 'Oversized fit', true,  'Boxy oversized fit with a bold front graphic.',         ['S' => 6, 'M' => 10, 'L' => 10, 'XL' => 4]],
            ['shirts',      'Flannel Check Shirt',    149000, 'pre_loved', 'Preloved, 8/10',  'Flannel cotton', 'Regular fit', false, 'Warm flannel shirt in a classic check pattern.',        ['S' => 3, 'M' => 6, 'L' => 5, 'XL' => 0]],
            ['shirts',      'Linen Button-Up Shirt',  179000, 'new',       'Brand new',       'Linen',         'Relaxed fit',  true,  'Breathable linen shirt for hot days.',                  ['S' => 4, 'M' => 7, 'L' => 7, 'XL' => 3]],
            ['jackets',     'Denim Trucker Jacket',   349000, 'limited',   'Preloved, 9/10',  'Denim',         'Regular fit',  true,  'One-of-a-kind washed denim jacket.',                    ['S' => 2, 'M' => 3, 'L' => 3, 'XL' => 0]],
            ['jackets',     'Classic Bomber Jacket',  399000, 'limited',   'Brand new',       'Nylon',         'Regular fit',  false, 'Limited run bomber with ribbed cuffs and hem.',         ['S' => 0, 'M' => 0, 'L' => 0, 'XL' => 0]],
            ['pants',       'Straight Cut Jeans',     229000, 'pre_loved', 'Preloved, 8/10',  'Denim',         'Straight fit', false, 'Mid-rise straight cut jeans in dark wash.',             ['S' => 4, 'M' => 6, 'L' => 6, 'XL' => 3]],
            ['pants',       'Utility Cargo Pants',    259000, 'new',       'Brand new',       'Cotton twill',  'Relaxed fit',  true,  'Relaxed cargo pants with six pockets.',                 ['S' => 5, 'M' => 8, 'L' => 8, 'XL' => 4]],
            ['dresses',     'Floral Midi Dress',      249000, 'new',       'Brand new',       'Viscose',       'A-line',       false, 'Lightweight midi dress with a floral print.',           ['S' => 4, 'M' => 6, 'L' => 5, 'XL' => 2]],
            ['accessories', 'Canvas Tote Bag',        79000,  null,        'Brand new',       'Canvas',        'One size',     false, 'Sturdy canvas tote for everyday use.',                  ['All Size' => 20]],
        ];

        foreach ($products as $i => [$categorySlug, $name, $price, $badge, $condition, $material, $fit, $featured, $description, $sizes]) {
            $category = Category::where('slug', $categorySlug)->firstOrFail();
            $slug = Str::slug($name);

            $product = Product::updateOrCreate(
                ['slug' => $slug],
                [
                    'category_id'          => $category->id,
                    'name'                 => $name,
                    'description'          => $description,
                    'base_price'           => $price,
                    'badge'                => $badge,
                    'condition'            => $condition,
                    'material'             => $material,
                    'fit'                  => $fit,
                    'size_guide'           => self::SIZE_GUIDE,
                    'care_instructions'    => self::CARE,
                    'shipping_return_info' => self::SHIPPING,
                    'is_featured'          => $featured,
                ]
            );

            // Varian: satu baris per ukuran, lengkap dengan SKU unik dan stoknya.
            foreach ($sizes as $size => $stock) {
                $sku = sprintf('RR-%03d-%s', $i + 1, strtoupper(str_replace(' ', '', $size)));

                ProductVariant::updateOrCreate(
                    ['product_id' => $product->id, 'size' => $size],
                    ['sku' => $sku, 'stock' => $stock, 'low_stock_threshold' => 5]
                );
            }

            // Foto: foto pertama jadi foto utama.
            foreach ([1, 2] as $order) {
                ProductImage::updateOrCreate(
                    ['product_id' => $product->id, 'sort_order' => $order - 1],
                    ['image_path' => "products/{$slug}-{$order}.jpg", 'is_primary' => $order === 1]
                );
            }
        }
    }
}
