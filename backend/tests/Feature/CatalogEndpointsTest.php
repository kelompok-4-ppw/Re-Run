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
            ->assertJsonCount(6, 'data')
            ->assertJsonPath('data.0.name', 'Accessories')
            ->assertJsonMissing(['slug' => 'archived-category']);
    }

    public function test_home_returns_featured_new_arrivals_categories_and_wishlist_status(): void
    {
        $user = User::factory()->create();
        $featuredProduct = Product::where('slug', 'vintage-band-tee')->firstOrFail();
        $user->wishlists()->attach($featuredProduct->id);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/home');

        $response->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonCount(5, 'data.featured_products')
            ->assertJsonCount(8, 'data.new_arrivals')
            ->assertJsonCount(6, 'data.categories')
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
        $this->assertTrue($featuredBySlug['vintage-band-tee']['is_wishlisted']);
        $this->assertTrue($featuredBySlug['vintage-band-tee']['is_available']);
        $this->assertFalse($featuredBySlug['oversized-graphic-tee']['is_wishlisted']);
    }

    public function test_products_supports_filters_sorting_pagination_and_quick_add_variants(): void
    {
        // Filter available=1 harus mengecualikan Classic Bomber Jacket (semua varian stok 0)
        $availableResponse = $this->getJson('/api/products?available=1&per_page=20');

        $availableResponse->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('meta.total', 9)
            ->assertJsonMissing(['slug' => 'classic-bomber-jacket']);

        // Kombinasi filter category + search + sort price_asc + pagination
        $filteredResponse = $this->getJson('/api/products?category=jackets&sort=price_asc&per_page=1');

        $filteredResponse->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.per_page', 1)
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('data.0.slug', 'denim-trucker-jacket')
            ->assertJsonPath('data.0.badge', 'limited')
            ->assertJsonPath('data.0.is_available', true)
            ->assertJsonPath('data.0.is_wishlisted', false)
            ->assertJsonCount(4, 'data.0.variants');

        // Filter badge
        $badgeResponse = $this->getJson('/api/products?badge=limited&sort=price_desc');
        $badgeResponse->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('data.0.slug', 'classic-bomber-jacket')
            ->assertJsonPath('data.0.is_available', false);
    }

    public function test_products_marks_is_wishlisted_for_authenticated_user(): void
    {
        $user = User::factory()->create();
        $product = Product::where('slug', 'denim-trucker-jacket')->firstOrFail();
        $user->wishlists()->attach($product->id);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/products?category=jackets&sort=price_asc');

        $response->assertOk()
            ->assertJsonPath('data.0.slug', 'denim-trucker-jacket')
            ->assertJsonPath('data.0.is_wishlisted', true)
            ->assertJsonPath('data.1.slug', 'classic-bomber-jacket')
            ->assertJsonPath('data.1.is_wishlisted', false);
    }

    public function test_products_validates_invalid_query_parameters(): void
    {
        $response = $this->getJson('/api/products?sort=invalid_sort&per_page=999');

        $response->assertUnprocessable()
            ->assertJsonPath('status', false)
            ->assertJsonValidationErrors(['sort', 'per_page']);
    }

    public function test_product_detail_returns_full_attributes_gallery_all_variants_and_related_products(): void
    {
        $user = User::factory()->create();
        $product = Product::where('slug', 'denim-trucker-jacket')->firstOrFail();
        $user->wishlists()->attach($product->id);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/products/denim-trucker-jacket');

        $response->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.product.slug', 'denim-trucker-jacket')
            ->assertJsonPath('data.product.badge', 'limited')
            ->assertJsonPath('data.product.condition', 'Preloved, 9/10')
            ->assertJsonPath('data.product.material', 'Denim')
            ->assertJsonPath('data.product.fit', 'Regular fit')
            ->assertJsonPath('data.product.is_available', true)
            ->assertJsonPath('data.product.is_wishlisted', true)
            ->assertJsonCount(2, 'data.product.images')
            ->assertJsonCount(4, 'data.product.variants')
            ->assertJsonCount(1, 'data.related_products')
            ->assertJsonPath('data.related_products.0.slug', 'classic-bomber-jacket')
            ->assertJsonPath('data.related_products.0.is_available', false);

        // Pastikan varian stok 0 (XL) tetap muncul pada halaman detail produk
        $variants = collect($response->json('data.product.variants'))->keyBy('size');
        $this->assertSame(0, $variants['XL']['stock']);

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

        $product = Product::where('slug', 'canvas-tote-bag')->firstOrFail();
        $product->delete();

        $this->getJson('/api/products/canvas-tote-bag')
            ->assertNotFound()
            ->assertJsonPath('status', false);
    }
}
