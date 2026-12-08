<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Promo;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Database\Seeders\ProductSeeder;
use Database\Seeders\PromoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CartEndpointsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed([
            CategorySeeder::class,
            ProductSeeder::class,
            PromoSeeder::class,
        ]);
    }

    public function test_empty_cart_returns_standard_zero_summary(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $response = $this->getJson('/api/cart');

        $response->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.cart_id', null)
            ->assertJsonPath('data.items', [])
            ->assertJsonPath('data.summary.total_items', 0)
            ->assertJsonPath('data.summary.total_quantity', 0)
            ->assertJsonPath('data.summary.subtotal', 0);
    }

    public function test_store_item_adds_accumulates_quantity_and_rejects_exceeding_stock(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $product = Product::where('slug', 'aerofit-running-tee')->firstOrFail();
        $variant = ProductVariant::where('product_id', $product->id)
            ->where('size', 'L')
            ->firstOrFail(); // stock = 5, base_price = 249000

        $firstAdd = $this->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 2,
        ]);

        $firstAdd->assertCreated()
            ->assertJsonPath('status', true)
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.quantity', 2)
            ->assertJsonPath('data.items.0.unit_price', 249000)
            ->assertJsonPath('data.items.0.line_total', 498000)
            ->assertJsonPath('data.summary.total_items', 1)
            ->assertJsonPath('data.summary.total_quantity', 2)
            ->assertJsonPath('data.summary.subtotal', 498000);

        // Tambah varian yang sama harus mengakumulasi quantity (2 + 3 = 5)
        $secondAdd = $this->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 3,
        ]);

        $secondAdd->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.quantity', 5)
            ->assertJsonPath('data.summary.total_quantity', 5)
            ->assertJsonPath('data.summary.subtotal', 1245000);

        // Tambah 1 lagi melebihi stok 5 -> 422
        $overStock = $this->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ]);

        $overStock->assertUnprocessable()
            ->assertJsonPath('status', false)
            ->assertJsonValidationErrors(['quantity']);
    }

    public function test_store_item_rejects_soft_deleted_product(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $product = Product::where('slug', 'seamless-run-tee')->firstOrFail();
        $variant = $product->variants()->firstOrFail();
        $product->delete();

        $this->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ])->assertNotFound()
            ->assertJsonPath('status', false);
    }

    public function test_update_and_delete_cart_item_enforces_ownership_and_stock(): void
    {
        $owner = User::factory()->create();
        $otherUser = User::factory()->create();

        $product = Product::where('slug', 'aerofit-running-tee')->firstOrFail();
        $variant = ProductVariant::where('product_id', $product->id)
            ->where('size', 'L')
            ->firstOrFail(); // stock = 5, base_price = 249000

        Sanctum::actingAs($owner);
        $added = $this->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 2,
        ])->assertCreated();

        $cartItemId = $added->json('data.items.0.id');

        // User lain tidak boleh mengubah atau menghapus item milik owner
        Sanctum::actingAs($otherUser);
        $this->patchJson("/api/cart/items/{$cartItemId}", ['quantity' => 1])->assertNotFound();
        $this->deleteJson("/api/cart/items/{$cartItemId}")->assertNotFound();

        // Kembali ke owner: tolak jika melebihi stok
        Sanctum::actingAs($owner);
        $this->patchJson("/api/cart/items/{$cartItemId}", ['quantity' => 99])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['quantity']);

        // Update valid
        $this->patchJson("/api/cart/items/{$cartItemId}", ['quantity' => 4])
            ->assertOk()
            ->assertJsonPath('data.items.0.quantity', 4)
            ->assertJsonPath('data.summary.subtotal', 996000);

        // Delete valid
        $this->deleteJson("/api/cart/items/{$cartItemId}")
            ->assertOk()
            ->assertJsonPath('data.items', [])
            ->assertJsonPath('data.summary.total_items', 0)
            ->assertJsonPath('data.summary.subtotal', 0);
    }

    public function test_apply_promo_for_logged_in_user_uses_cart_subtotal(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        // Keranjang kosong -> 422
        $this->postJson('/api/cart/promo', ['code' => 'WELCOME10'])
            ->assertUnprocessable()
            ->assertJsonPath('status', false);

        $product = Product::where('slug', 'trail-runner-tee')->firstOrFail(); // 179000
        $variant = ProductVariant::where('product_id', $product->id)
            ->where('size', 'M')
            ->firstOrFail(); // stock = 4

        // Subtotal 179000 (memenuhi WELCOME10 min 100000, belum memenuhi HEMAT25K min 200000)
        $this->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ])->assertCreated();

        $this->postJson('/api/cart/promo', ['code' => '  welcome10  '])
            ->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.promo.code', 'WELCOME10')
            ->assertJsonPath('data.subtotal', 179000)
            ->assertJsonPath('data.discount_amount', 17900)
            ->assertJsonPath('data.final_total', 161100);

        $this->postJson('/api/cart/promo', ['code' => 'HEMAT25K'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['code']);

        // Tambah 1 lagi -> subtotal 358000 -> memenuhi HEMAT25K
        $this->postJson('/api/cart/items', [
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ])->assertOk();

        $this->postJson('/api/cart/promo', ['code' => 'HEMAT25K'])
            ->assertOk()
            ->assertJsonPath('data.promo.code', 'HEMAT25K')
            ->assertJsonPath('data.subtotal', 358000)
            ->assertJsonPath('data.discount_amount', 25000)
            ->assertJsonPath('data.final_total', 333000);
    }

    public function test_apply_promo_for_guest_validates_subtotal_expiry_active_and_cap(): void
    {
        // Guest wajib mengirim subtotal
        $this->postJson('/api/cart/promo', ['code' => 'WELCOME10'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['subtotal']);

        // Guest dengan kode valid
        $this->postJson('/api/cart/promo', [
            'code' => 'WELCOME10',
            'subtotal' => 150000,
        ])->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.subtotal', 150000)
            ->assertJsonPath('data.discount_amount', 15000)
            ->assertJsonPath('data.final_total', 135000);

        // Kode expired (OLDPROMO) -> 422
        $this->postJson('/api/cart/promo', [
            'code' => 'OLDPROMO',
            'subtotal' => 500000,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['code']);

        // Kode tidak terdaftar -> 422
        $this->postJson('/api/cart/promo', [
            'code' => 'TIDAKADA',
            'subtotal' => 500000,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['code']);

        // Kode nonaktif -> 422
        Promo::create([
            'code' => 'NONAKTIF',
            'discount_type' => 'fixed',
            'discount_value' => 10000,
            'min_purchase' => 0,
            'is_active' => false,
        ]);

        $this->postJson('/api/cart/promo', [
            'code' => 'NONAKTIF',
            'subtotal' => 100000,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['code']);

        // Diskon fixed lebih besar dari subtotal harus dibatasi ke subtotal (final_total = 0)
        Promo::create([
            'code' => 'SUPERDISC',
            'discount_type' => 'fixed',
            'discount_value' => 100000,
            'min_purchase' => 0,
            'is_active' => true,
        ]);

        $this->postJson('/api/cart/promo', [
            'code' => 'SUPERDISC',
            'subtotal' => 40000,
        ])->assertOk()
            ->assertJsonPath('data.discount_amount', 40000)
            ->assertJsonPath('data.final_total', 0);
    }
}
