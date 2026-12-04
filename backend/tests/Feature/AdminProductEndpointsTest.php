<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Database\Seeders\ProductSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminProductEndpointsTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed([
            CategorySeeder::class,
            ProductSeeder::class,
        ]);

        $this->admin = User::factory()->create([
            'role' => 'admin',
        ]);
    }

    public function test_non_admin_user_receives_403_on_admin_product_endpoints(): void
    {
        $customer = User::factory()->create(['role' => 'customer']);
        Sanctum::actingAs($customer);

        $this->getJson('/api/admin/products')->assertForbidden();
        $this->postJson('/api/admin/products', [])->assertForbidden();
        $this->getJson('/api/admin/products/1')->assertForbidden();
        $this->postJson('/api/admin/products/1', ['_method' => 'PUT'])->assertForbidden();
        $this->deleteJson('/api/admin/products/1')->assertForbidden();
        $this->deleteJson('/api/admin/products/images/1')->assertForbidden();
    }

    public function test_admin_products_index_supports_filters_search_sorting_pagination_and_empty_state(): void
    {
        Sanctum::actingAs($this->admin);

        // Buat 1 produk yang seluruh variannya di atas threshold agar filter in_stock teruji jelas
        $tshirtCategory = Category::where('slug', 't-shirts')->firstOrFail();
        $healthyProduct = Product::create([
            'category_id' => $tshirtCategory->id,
            'name' => 'Healthy Stock Tee',
            'slug' => 'healthy-stock-tee',
            'base_price' => 110000,
            'badge' => 'new',
            'is_featured' => false,
        ]);
        $healthyProduct->variants()->create([
            'size' => 'M',
            'sku' => 'RR-HEALTHY-M',
            'stock' => 25,
            'low_stock_threshold' => 5,
        ]);

        // Filter out_of_stock -> hanya Classic Bomber Jacket
        $this->getJson('/api/admin/products?stock_status=out_of_stock')
            ->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.slug', 'classic-bomber-jacket')
            ->assertJsonPath('data.0.stock_status', 'out_of_stock');

        // Filter in_stock -> memuat Healthy Stock Tee
        $inStockResponse = $this->getJson('/api/admin/products?stock_status=in_stock&per_page=20');
        $inStockResponse->assertOk()
            ->assertJsonFragment(['slug' => 'healthy-stock-tee', 'stock_status' => 'in_stock'])
            ->assertJsonMissing(['slug' => 'classic-bomber-jacket']);

        // Filter low_stock -> memuat produk yang punya varian <= threshold
        $this->getJson('/api/admin/products?stock_status=low_stock&category=jackets')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.slug', 'denim-trucker-jacket')
            ->assertJsonPath('data.0.stock_status', 'low_stock');

        // Search berdasarkan SKU
        $this->getJson('/api/admin/products?search=RR-HEALTHY-M')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.slug', 'healthy-stock-tee');

        // Empty state pencarian tidak ditemukan
        $this->getJson('/api/admin/products?search=produk-yang-tidak-ada-xyz')
            ->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data', [])
            ->assertJsonPath('meta.total', 0);
    }

    public function test_admin_product_show_returns_full_detail_and_404_when_missing(): void
    {
        Sanctum::actingAs($this->admin);

        $product = Product::where('slug', 'denim-trucker-jacket')->firstOrFail();

        $response = $this->getJson("/api/admin/products/{$product->id}");

        $response->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.id', $product->id)
            ->assertJsonPath('data.slug', 'denim-trucker-jacket')
            ->assertJsonCount(2, 'data.images')
            ->assertJsonCount(4, 'data.variants');

        $variantsBySize = collect($response->json('data.variants'))->keyBy('size');
        $this->assertSame(0, $variantsBySize['XL']['stock']);
        $this->assertSame('out_of_stock', $variantsBySize['XL']['stock_status']);

        $this->getJson('/api/admin/products/999999')
            ->assertNotFound()
            ->assertJsonPath('status', false);
    }

    public function test_admin_can_create_product_with_multiple_images_attributes_and_variants(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->admin);

        $category = Category::where('slug', 'jackets')->firstOrFail();

        $response = $this->post('/api/admin/products', [
            'category_id' => $category->id,
            'name' => 'Vintage Track Jacket',
            'description' => 'Jaket olahraga vintage kondisi sangat terawat.',
            'base_price' => 275000,
            'badge' => 'pre_loved',
            'condition' => 'Preloved, 9.5/10',
            'material' => 'Nylon Ripstop',
            'fit' => 'Boxy fit',
            'size_guide' => 'M: 54cm | L: 57cm',
            'care_instructions' => 'Cuci lembut dengan air dingin.',
            'shipping_return_info' => 'Pengiriman 1-2 hari kerja.',
            'is_featured' => true,
            'images' => [
                UploadedFile::fake()->image('front.jpg', 800, 800),
                UploadedFile::fake()->image('back.png', 800, 800),
            ],
            'variants' => [
                ['size' => 'M', 'sku' => 'RR-TRK-M', 'stock' => 7, 'low_stock_threshold' => 3],
                ['size' => 'L', 'sku' => 'RR-TRK-L', 'stock' => 2, 'low_stock_threshold' => 3],
            ],
        ], ['Accept' => 'application/json']);

        $response->assertCreated()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.name', 'Vintage Track Jacket')
            ->assertJsonPath('data.slug', 'vintage-track-jacket')
            ->assertJsonPath('data.badge', 'pre_loved')
            ->assertJsonPath('data.condition', 'Preloved, 9.5/10')
            ->assertJsonPath('data.material', 'Nylon Ripstop')
            ->assertJsonPath('data.is_featured', true)
            ->assertJsonPath('data.total_stock', 9)
            ->assertJsonPath('data.stock_status', 'low_stock')
            ->assertJsonCount(2, 'data.images')
            ->assertJsonCount(2, 'data.variants')
            ->assertJsonPath('data.images.0.is_primary', true)
            ->assertJsonPath('data.images.1.is_primary', false);

        foreach ($response->json('data.images') as $image) {
            Storage::disk('public')->assertExists($image['image_path']);
        }

        // Nama duplikat otomatis mendapat slug unik (-2)
        $duplicateNameResponse = $this->post('/api/admin/products', [
            'category_id' => $category->id,
            'name' => 'Vintage Track Jacket',
            'base_price' => 280000,
            'variants' => json_encode([
                ['size' => 'XL', 'sku' => 'RR-TRK-XL', 'stock' => 4],
            ]),
        ], ['Accept' => 'application/json']);

        $duplicateNameResponse->assertCreated()
            ->assertJsonPath('data.slug', 'vintage-track-jacket-2');
    }

    public function test_admin_can_update_product_with_put_spoofing_without_and_with_new_images(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->admin);

        $product = Product::with(['images', 'variants'])
            ->where('slug', 'vintage-band-tee')
            ->firstOrFail();

        $existingVariantM = $product->variants->firstWhere('size', 'M');

        // 1. Update data & sinkronisasi varian tanpa mengubah foto via POST + _method=PUT
        $updateWithoutImages = $this->post("/api/admin/products/{$product->id}", [
            '_method' => 'PUT',
            'name' => 'Vintage Band Tee Remastered',
            'base_price' => 95000,
            'badge' => 'limited',
            'variants' => [
                ['id' => $existingVariantM->id, 'size' => 'M', 'sku' => $existingVariantM->sku, 'stock' => 15, 'low_stock_threshold' => 4],
                ['size' => 'XXL', 'sku' => 'RR-VBT-XXL', 'stock' => 6, 'low_stock_threshold' => 2],
            ],
        ], ['Accept' => 'application/json']);

        $updateWithoutImages->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.name', 'Vintage Band Tee Remastered')
            ->assertJsonPath('data.base_price', 95000)
            ->assertJsonPath('data.badge', 'limited')
            ->assertJsonPath('data.stock_status', 'in_stock')
            ->assertJsonCount(2, 'data.images')
            ->assertJsonCount(2, 'data.variants');

        // 2. Update sambil menambah foto baru
        $updateWithNewImage = $this->post("/api/admin/products/{$product->id}", [
            '_method' => 'PUT',
            'condition' => 'Preloved, 9.5/10',
            'images' => [
                UploadedFile::fake()->image('extra-angle.jpg', 600, 600),
            ],
        ], ['Accept' => 'application/json']);

        $updateWithNewImage->assertOk()
            ->assertJsonPath('data.condition', 'Preloved, 9.5/10')
            ->assertJsonCount(3, 'data.images')
            ->assertJsonPath('data.images.0.is_primary', true)
            ->assertJsonPath('data.images.2.is_primary', false);

        $newImagePath = $updateWithNewImage->json('data.images.2.image_path');
        Storage::disk('public')->assertExists($newImagePath);

        // 3. SKU konflik dengan varian produk lain ditolak 422
        $otherSku = Product::where('slug', 'oversized-graphic-tee')
            ->firstOrFail()
            ->variants()
            ->firstOrFail()
            ->sku;

        $this->post("/api/admin/products/{$product->id}", [
            '_method' => 'PUT',
            'variants' => [
                ['size' => 'M', 'sku' => $otherSku, 'stock' => 10],
            ],
        ], ['Accept' => 'application/json'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['variants.0.sku']);
    }

    public function test_admin_soft_delete_hides_product_from_public_catalog(): void
    {
        Sanctum::actingAs($this->admin);

        $product = Product::where('slug', 'canvas-tote-bag')->firstOrFail();

        $this->deleteJson("/api/admin/products/{$product->id}")
            ->assertOk()
            ->assertJsonPath('status', true);

        $this->assertSoftDeleted('products', ['id' => $product->id]);

        // Tidak muncul lagi di katalog publik maupun detail admin
        $this->getJson('/api/products/canvas-tote-bag')->assertNotFound();
        $this->getJson("/api/admin/products/{$product->id}")->assertNotFound();
        $this->getJson('/api/products?search=Canvas+Tote+Bag')
            ->assertOk()
            ->assertJsonPath('meta.total', 0);
    }

    public function test_admin_delete_image_removes_physical_file_and_promotes_next_primary(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->admin);

        $category = Category::where('slug', 't-shirts')->firstOrFail();

        $created = $this->post('/api/admin/products', [
            'category_id' => $category->id,
            'name' => 'Gallery Test Tee',
            'base_price' => 120000,
            'images' => [
                UploadedFile::fake()->image('photo-1.jpg'),
                UploadedFile::fake()->image('photo-2.jpg'),
                UploadedFile::fake()->image('photo-3.jpg'),
            ],
            'variants' => [
                ['size' => 'M', 'stock' => 10],
            ],
        ], ['Accept' => 'application/json'])->assertCreated();

        $images = $created->json('data.images');
        $img1 = $images[0]; // is_primary = true, sort_order = 0
        $img2 = $images[1]; // is_primary = false, sort_order = 1
        $img3 = $images[2]; // is_primary = false, sort_order = 2

        // 1. Hapus foto non-primary (img3) -> foto utama tetap img1
        $this->deleteJson("/api/admin/products/images/{$img3['id']}")
            ->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.deleted_image_id', $img3['id'])
            ->assertJsonPath('data.promoted_primary_image_id', null)
            ->assertJsonCount(2, 'data.images');

        Storage::disk('public')->assertMissing($img3['image_path']);
        $this->assertTrue(ProductImage::findOrFail($img1['id'])->is_primary);

        // 2. Hapus foto utama (img1) -> img2 otomatis dipromosikan menjadi is_primary
        $this->deleteJson("/api/admin/products/images/{$img1['id']}")
            ->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.deleted_image_id', $img1['id'])
            ->assertJsonPath('data.promoted_primary_image_id', $img2['id'])
            ->assertJsonCount(1, 'data.images')
            ->assertJsonPath('data.images.0.id', $img2['id'])
            ->assertJsonPath('data.images.0.is_primary', true);

        Storage::disk('public')->assertMissing($img1['image_path']);
        $this->assertTrue(ProductImage::findOrFail($img2['id'])->is_primary);

        // 3. Hapus ID gambar tidak ada -> 404
        $this->deleteJson('/api/admin/products/images/999999')
            ->assertNotFound()
            ->assertJsonPath('status', false);
    }
}
