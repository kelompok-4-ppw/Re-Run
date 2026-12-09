<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Database\Seeders\ProductSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CatalogEndpointsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed([
            CategorySeeder::class,
            ProductSeeder::class,
        ]);
    }

    public function test_categories_returns_only_active_categories_ordered_by_name(): void
    {
        Category::create([
            'name' => 'Archived Category',
            'slug' => 'archived-category',
            'is_active' => false,
        ]);

        $response = $this->getJson('/api/categories');

        $response->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonCount(4, 'data')
            ->assertJsonPath('data.0.name', 'Essentials')
            ->assertJsonPath('data.1.name', 'Performance')
            ->assertJsonPath('data.2.name', 'Race Day')
            ->assertJsonPath('data.3.name', 'Trail')
            ->assertJsonMissing(['slug' => 'archived-category']);
    }

    public function test_home_returns_featured_new_arrivals_categories_and_wishlist_status(): void
    {
        $user = User::factory()->create();
        $featuredProduct = Product::where('slug', 'aerofit-running-tee')->firstOrFail();
        $user->wishlists()->attach($featuredProduct->id);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/home');

        $response->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonCount(4, 'data.featured_products')
            ->assertJsonCount(8, 'data.new_arrivals')
            ->assertJsonCount(4, 'data.categories')
            ->assertJsonPath('data.new_arrivals.0.slug', 'pace-lite-tee')
            ->assertJsonPath('data.new_arrivals.1.slug', 'race-day-tee')
            ->assertJsonPath('data.new_arrivals.2.slug', 'lightweight-run-tee')
            ->assertJsonPath('data.new_arrivals.3.slug', 'boxy-run-tee')
            ->assertJsonStructure([
                'status',
                'message',
                'data' => [
                    'featured_products' => [
                        '*' => [
                            'id',
                            'name',
                            'slug',
                            'base_price',
                            'badge',
                            'is_available',
                            'total_stock',
                            'is_wishlisted',
                            'category' => ['id', 'name', 'slug'],
                            'primary_image' => ['id', 'image_path', 'is_primary'],
                            'variants',
                        ],
                    ],
                    'new_arrivals',
                    'categories',
                ],
            ]);

        $featuredBySlug = collect($response->json('data.featured_products'))->keyBy('slug');
        $this->assertTrue($featuredBySlug['aerofit-running-tee']['is_wishlisted']);
        $this->assertTrue($featuredBySlug['aerofit-running-tee']['is_available']);
        $this->assertFalse($featuredBySlug['cooldry-run-tee']['is_wishlisted']);
    }

    public function test_products_supports_filters_sorting_pagination_and_quick_add_variants(): void
    {
        // Filter available=1 harus mengecualikan 3 produk habis (Pace Lite, Race Day, Club Run)
        $availableResponse = $this->getJson('/api/products?available=1&per_page=20');

        $availableResponse->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('meta.total', 8)
            ->assertJsonMissing(['slug' => 'pace-lite-tee'])
            ->assertJsonMissing(['slug' => 'race-day-tee'])
            ->assertJsonMissing(['slug' => 'club-run-tee']);

        // Kombinasi filter category + sort price_asc + pagination
        $filteredResponse = $this->getJson('/api/products?category=race-day&sort=price_asc&per_page=1');

        $filteredResponse->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.per_page', 1)
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('data.0.slug', 'pace-lite-tee')
            ->assertJsonPath('data.0.badge', 'limited')
            ->assertJsonPath('data.0.is_available', false)
            ->assertJsonPath('data.0.stock_status', 'out_of_stock')
            ->assertJsonPath('data.0.is_wishlisted', false)
            ->assertJsonCount(5, 'data.0.variants');

        // Filter badge
        $badgeResponse = $this->getJson('/api/products?badge=limited&sort=price_desc');
        $badgeResponse->assertOk()
            ->assertJsonPath('meta.total', 3)
            ->assertJsonPath('data.0.slug', 'club-run-tee')
            ->assertJsonPath('data.0.is_available', false)
            ->assertJsonPath('data.0.stock_status', 'out_of_stock');
    }

    public function test_products_supports_stock_status_filter_matching_admin_products(): void
    {
        $category = Category::where('slug', 'essentials')->firstOrFail();
        $healthyProduct = Product::create([
            'category_id' => $category->id,
            'name' => 'Healthy Stock Tee',
            'slug' => 'healthy-stock-tee',
            'base_price' => 210000,
            'badge' => 'new',
            'is_featured' => false,
        ]);
        $healthyProduct->variants()->create([
            'size' => 'M',
            'sku' => 'RR-HLTH-M',
            'stock' => 20,
            'low_stock_threshold' => 5,
        ]);

        // out_of_stock -> 3 produk habis total dari seeder
        $this->getJson('/api/products?stock_status=out_of_stock&per_page=20')
            ->assertOk()
            ->assertJsonPath('meta.total', 3)
            ->assertJsonFragment(['slug' => 'pace-lite-tee', 'stock_status' => 'out_of_stock'])
            ->assertJsonFragment(['slug' => 'race-day-tee', 'stock_status' => 'out_of_stock'])
            ->assertJsonFragment(['slug' => 'club-run-tee', 'stock_status' => 'out_of_stock']);

        // in_stock -> hanya produk yang semua variannya di atas threshold
        $this->getJson('/api/products?stock_status=in_stock&per_page=20')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.slug', 'healthy-stock-tee')
            ->assertJsonPath('data.0.stock_status', 'in_stock');

        // low_stock -> 8 produk seeder yang masih tersedia namun punya varian <= threshold
        $this->getJson('/api/products?stock_status=low_stock&per_page=20')
            ->assertOk()
            ->assertJsonPath('meta.total', 8)
            ->assertJsonFragment(['slug' => 'aerofit-running-tee', 'stock_status' => 'low_stock'])
            ->assertJsonMissing(['slug' => 'healthy-stock-tee'])
            ->assertJsonMissing(['slug' => 'pace-lite-tee']);
    }

    public function test_products_marks_is_wishlisted_for_authenticated_user(): void
    {
        $user = User::factory()->create();
        $product = Product::where('slug', 'city-run-tee')->firstOrFail();
        $user->wishlists()->attach($product->id);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/products?category=race-day&sort=price_asc');

        $response->assertOk()
            ->assertJsonPath('data.0.slug', 'pace-lite-tee')
            ->assertJsonPath('data.0.is_wishlisted', false)
            ->assertJsonPath('data.1.slug', 'city-run-tee')
            ->assertJsonPath('data.1.is_wishlisted', true);
    }

    public function test_products_validates_invalid_query_parameters(): void
    {
        $response = $this->getJson('/api/products?sort=invalid_sort&stock_status=unknown&per_page=999');

        $response->assertUnprocessable()
            ->assertJsonPath('status', false)
            ->assertJsonValidationErrors(['sort', 'stock_status', 'per_page']);
    }

    public function test_product_detail_returns_full_attributes_gallery_all_variants_and_related_products(): void
    {
        $user = User::factory()->create();
        $product = Product::where('slug', 'aerofit-running-tee')->firstOrFail();
        $user->wishlists()->attach($product->id);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/products/aerofit-running-tee');

        $response->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.product.slug', 'aerofit-running-tee')
            ->assertJsonPath('data.product.badge', 'new')
            ->assertJsonPath('data.product.condition', 'Brand new')
            ->assertJsonPath('data.product.material', '88% polyester · 12% elastane')
            ->assertJsonPath('data.product.fit', 'Regular fit, true to size')
            ->assertJsonPath('data.product.is_available', true)
            ->assertJsonPath('data.product.total_stock', 18)
            ->assertJsonPath('data.product.stock_status', 'low_stock')
            ->assertJsonPath('data.product.is_wishlisted', true)
            ->assertJsonCount(2, 'data.product.images')
            ->assertJsonCount(5, 'data.product.variants')
            ->assertJsonCount(3, 'data.related_products');

        // Pastikan varian stok 0 (XS) tetap muncul pada halaman detail produk
        $variants = collect($response->json('data.product.variants'))->keyBy('size');
        $this->assertSame(0, $variants['XS']['stock']);

        // Pastikan seluruh informasi detail produk tidak kosong
        $this->assertNotEmpty($response->json('data.product.size_guide'));
        $this->assertNotEmpty($response->json('data.product.care_instructions'));
        $this->assertNotEmpty($response->json('data.product.shipping_return_info'));
    }

    public function test_product_detail_returns_404_for_missing_or_soft_deleted_slug(): void
    {
        $this->getJson('/api/products/slug-tidak-ada')
            ->assertNotFound()
            ->assertJsonPath('status', false)
            ->assertJsonPath('data', null);

        $product = Product::where('slug', 'seamless-run-tee')->firstOrFail();
        $product->delete();

        $this->getJson('/api/products/seamless-run-tee')
            ->assertNotFound()
            ->assertJsonPath('status', false);
    }
}
