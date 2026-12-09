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
        $essentialsCategory = Category::where('slug', 'essentials')->firstOrFail();
        $healthyProduct = Product::create([
            'category_id' => $essentialsCategory->id,
            'name' => 'Healthy Stock Tee',
            'slug' => 'healthy-stock-tee',
            'base_price' => 210000,
            'badge' => 'new',
            'is_featured' => false,
        ]);
        $healthyProduct->variants()->create([
            'size' => 'M',
            'sku' => 'RR-HEALTHY-M',
            'stock' => 25,
            'low_stock_threshold' => 5,
        ]);

        // Filter out_of_stock -> 3 produk habis total (Pace Lite, Race Day, Club Run)
        $this->getJson('/api/admin/products?stock_status=out_of_stock')
            ->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('meta.total', 3)
            ->assertJsonFragment(['slug' => 'pace-lite-tee', 'stock_status' => 'out_of_stock'])
            ->assertJsonFragment(['slug' => 'race-day-tee', 'stock_status' => 'out_of_stock'])
            ->assertJsonFragment(['slug' => 'club-run-tee', 'stock_status' => 'out_of_stock']);

        // Filter in_stock -> memuat Healthy Stock Tee
        $inStockResponse = $this->getJson('/api/admin/products?stock_status=in_stock&per_page=20');
        $inStockResponse->assertOk()
            ->assertJsonFragment(['slug' => 'healthy-stock-tee', 'stock_status' => 'in_stock'])
            ->assertJsonMissing(['slug' => 'pace-lite-tee']);

        // Filter low_stock + category=race-day -> memuat City Run Tee
        $this->getJson('/api/admin/products?stock_status=low_stock&category=race-day')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.slug', 'city-run-tee')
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

        $product = Product::where('slug', 'aerofit-running-tee')->firstOrFail();

        $response = $this->getJson("/api/admin/products/{$product->id}");

        $response->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.id', $product->id)
            ->assertJsonPath('data.slug', 'aerofit-running-tee')
            ->assertJsonPath('data.total_stock', 18)
            ->assertJsonCount(2, 'data.images')
            ->assertJsonCount(5, 'data.variants');

        $variantsBySize = collect($response->json('data.variants'))->keyBy('size');
        $this->assertSame(0, $variantsBySize['XS']['stock']);
        $this->assertSame('out_of_stock', $variantsBySize['XS']['stock_status']);

        $this->getJson('/api/admin/products/999999')
            ->assertNotFound()
            ->assertJsonPath('status', false);
    }

    public function test_admin_can_create_product_with_multiple_images_attributes_and_variants(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->admin);

        $category = Category::where('slug', 'performance')->firstOrFail();

        $response = $this->post('/api/admin/products', [
            'category_id' => $category->id,
            'name' => 'Tempo Mesh Tee',
            'description' => 'Kaos lari mesh ringan untuk sesi tempo.',
            'base_price' => 275000,
            'badge' => 'pre_loved',
            'condition' => 'Like new · 9.5/10',
            'material' => '88% polyester · 12% elastane',
            'fit' => 'Regular fit, true to size',
            'size_guide' => 'M: Chest 58 cm · Length 74 cm | L: Chest 61 cm · Length 77 cm',
            'care_instructions' => 'Machine wash cold, hang dry',
            'shipping_return_info' => 'Ships in 1–2 days from Jakarta',
            'is_featured' => true,
            'images' => [
                UploadedFile::fake()->image('front.jpg', 800, 800),
                UploadedFile::fake()->image('back.png', 800, 800),
            ],
            'variants' => [
                ['size' => 'M', 'sku' => 'RR-TMP-M', 'stock' => 7, 'low_stock_threshold' => 3],
                ['size' => 'L', 'sku' => 'RR-TMP-L', 'stock' => 2, 'low_stock_threshold' => 3],
            ],
        ], ['Accept' => 'application/json']);

        $response->assertCreated()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.name', 'Tempo Mesh Tee')
            ->assertJsonPath('data.slug', 'tempo-mesh-tee')
            ->assertJsonPath('data.badge', 'pre_loved')
            ->assertJsonPath('data.condition', 'Like new · 9.5/10')
            ->assertJsonPath('data.material', '88% polyester · 12% elastane')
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
            'name' => 'Tempo Mesh Tee',
            'base_price' => 280000,
            'variants' => json_encode([
                ['size' => 'XL', 'sku' => 'RR-TMP-XL', 'stock' => 4],
            ]),
        ], ['Accept' => 'application/json']);

        $duplicateNameResponse->assertCreated()
            ->assertJsonPath('data.slug', 'tempo-mesh-tee-2');
    }

    public function test_admin_can_update_product_with_put_spoofing_without_and_with_new_images(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->admin);

        $product = Product::with(['images', 'variants'])
            ->where('slug', 'aerofit-running-tee')
            ->firstOrFail();

        $existingVariantM = $product->variants->firstWhere('size', 'M');

        // 1. Update data & sinkronisasi varian tanpa mengubah foto via POST + _method=PUT
        $updateWithoutImages = $this->post("/api/admin/products/{$product->id}", [
            '_method' => 'PUT',
            'name' => 'AeroFit Running Tee V2',
            'base_price' => 259000,
            'badge' => 'limited',
            'variants' => [
                ['id' => $existingVariantM->id, 'size' => 'M', 'sku' => $existingVariantM->sku, 'stock' => 15, 'low_stock_threshold' => 4],
                ['size' => 'XL', 'sku' => 'RR-SS-001-XL-NEW', 'stock' => 8, 'low_stock_threshold' => 2],
            ],
        ], ['Accept' => 'application/json']);

        $updateWithoutImages->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.name', 'AeroFit Running Tee V2')
            ->assertJsonPath('data.base_price', 259000)
            ->assertJsonPath('data.badge', 'limited')
            ->assertJsonPath('data.stock_status', 'in_stock')
            ->assertJsonCount(2, 'data.images')
            ->assertJsonCount(2, 'data.variants');

        // 2. Update sambil menambah foto baru
        $updateWithNewImage = $this->post("/api/admin/products/{$product->id}", [
            '_method' => 'PUT',
            'condition' => 'Like new · 9.5/10',
            'images' => [
                UploadedFile::fake()->image('extra-angle.jpg', 600, 600),
            ],
        ], ['Accept' => 'application/json']);

        $updateWithNewImage->assertOk()
            ->assertJsonPath('data.condition', 'Like new · 9.5/10')
            ->assertJsonCount(3, 'data.images')
            ->assertJsonPath('data.images.0.is_primary', true)
            ->assertJsonPath('data.images.2.is_primary', false);

        $newImagePath = $updateWithNewImage->json('data.images.2.image_path');
        Storage::disk('public')->assertExists($newImagePath);

        // 3. SKU konflik dengan varian produk lain ditolak 422
        $otherSku = Product::where('slug', 'cooldry-run-tee')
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

        $product = Product::where('slug', 'seamless-run-tee')->firstOrFail();

        $this->deleteJson("/api/admin/products/{$product->id}")
            ->assertOk()
            ->assertJsonPath('status', true);

        $this->assertSoftDeleted('products', ['id' => $product->id]);

        // Tidak muncul lagi di katalog publik maupun detail admin
        $this->getJson('/api/products/seamless-run-tee')->assertNotFound();
        $this->getJson("/api/admin/products/{$product->id}")->assertNotFound();
        $this->getJson('/api/products?search=Seamless+Run+Tee')
            ->assertOk()
            ->assertJsonPath('meta.total', 0);
    }

    public function test_admin_delete_image_removes_physical_file_and_promotes_next_primary(): void
    {
        Storage::fake('public');
        Sanctum::actingAs($this->admin);

        $category = Category::where('slug', 'essentials')->firstOrFail();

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
