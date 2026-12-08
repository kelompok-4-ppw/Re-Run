<?php

namespace Tests\Feature;

use App\Models\Cart;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Product;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Database\Seeders\ProductSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ExpireUnpaidOrdersCommandTest extends TestCase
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

    public function test_expire_unpaid_orders_cancels_expired_orders_restocks_once_and_keeps_cart(): void
    {
        $user = User::factory()->create();
        $product = Product::where('slug', 'aerofit-running-tee')->firstOrFail();
        $variant = $product->variants()->where('size', 'S')->firstOrFail(); // stock = 6

        // Simulasikan stok sudah terpotong 2 saat checkout (6 -> 4) dan cart user masih utuh
        $variant->decrement('stock', 2);
        $cart = Cart::create(['user_id' => $user->id]);
        $cart->items()->create([
            'product_variant_id' => $variant->id,
            'quantity' => 2,
        ]);

        // 1. Order unpaid yang sudah melewati expired_at -> harus dibatalkan & restock +2
        $expiredOrder = Order::create([
            'user_id' => $user->id,
            'order_number' => 'RR-20261208-EXP001',
            'name' => 'Alya Putri',
            'email' => 'alya@rerun.test',
            'phone' => '081234567890',
            'address' => 'Jl. Rawamangun No. 1',
            'city' => 'Jakarta Timur',
            'postal_code' => '13220',
            'subtotal' => 498000,
            'discount_amount' => 0,
            'shipping_cost' => 0,
            'grand_total' => 498000,
            'status' => 'pending',
            'payment_method' => 'qris',
            'payment_status' => 'unpaid',
        ]);
        $expiredOrder->items()->create([
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'variant_size' => $variant->size,
            'unit_price' => $product->base_price,
            'quantity' => 2,
            'line_total' => 498000,
        ]);
        Payment::create([
            'order_id' => $expiredOrder->id,
            'payment_method' => 'qris',
            'payment_type' => 'qris',
            'gross_amount' => 498000,
            'transaction_status' => 'pending',
            'expired_at' => now()->subMinutes(5),
        ]);

        // 2. Order unpaid yang belum expired -> tidak boleh tersentuh
        $activeOrder = Order::create([
            'user_id' => null,
            'order_number' => 'RR-20261208-ACT001',
            'name' => 'Bima',
            'email' => 'bima@rerun.test',
            'phone' => '081234567891',
            'address' => 'Jl. Sudirman No. 2',
            'city' => 'Jakarta Pusat',
            'postal_code' => '10220',
            'subtotal' => 249000,
            'discount_amount' => 0,
            'shipping_cost' => 0,
            'grand_total' => 249000,
            'status' => 'pending',
            'payment_method' => 'va_bca',
            'payment_status' => 'unpaid',
        ]);
        Payment::create([
            'order_id' => $activeOrder->id,
            'payment_method' => 'va_bca',
            'payment_type' => 'bank_transfer',
            'gross_amount' => 249000,
            'transaction_status' => 'pending',
            'expired_at' => now()->addMinutes(10),
        ]);

        // 3. Order sudah paid meski expired_at lewat -> tidak boleh tersentuh
        $paidOrder = Order::create([
            'user_id' => null,
            'order_number' => 'RR-20261208-PID001',
            'name' => 'Citra',
            'email' => 'citra@rerun.test',
            'phone' => '081234567892',
            'address' => 'Jl. Melati No. 3',
            'city' => 'Bandung',
            'postal_code' => '40111',
            'subtotal' => 249000,
            'discount_amount' => 0,
            'shipping_cost' => 0,
            'grand_total' => 249000,
            'status' => 'processing',
            'payment_method' => 'qris',
            'payment_status' => 'paid',
        ]);
        Payment::create([
            'order_id' => $paidOrder->id,
            'payment_method' => 'qris',
            'payment_type' => 'qris',
            'gross_amount' => 249000,
            'transaction_status' => 'settlement',
            'expired_at' => now()->subMinutes(10),
            'paid_at' => now()->subMinutes(12),
        ]);

        // Jalankan pertama kali -> hanya $expiredOrder yang dibatalkan & stok kembali 4 -> 6
        $this->artisan('orders:expire-unpaid')
            ->expectsOutput('Berhasil membatalkan 1 pesanan kedaluwarsa.')
            ->assertSuccessful();

        $this->assertSame('cancelled', $expiredOrder->fresh()->status);
        $this->assertSame('expired', $expiredOrder->fresh()->payment_status);
        $this->assertSame('expire', $expiredOrder->payment->fresh()->transaction_status);
        $this->assertSame(6, $variant->fresh()->stock);
        $this->assertSame(1, $cart->items()->count());
        $this->assertSame(1, $expiredOrder->histories()->count());

        $this->assertSame('pending', $activeOrder->fresh()->status);
        $this->assertSame('unpaid', $activeOrder->fresh()->payment_status);
        $this->assertSame('processing', $paidOrder->fresh()->status);
        $this->assertSame('paid', $paidOrder->fresh()->payment_status);

        // Jalankan kedua kali (idempotency) -> tidak boleh restock ulang atau duplikasi history
        $this->artisan('orders:expire-unpaid')
            ->expectsOutput('Berhasil membatalkan 0 pesanan kedaluwarsa.')
            ->assertSuccessful();

        $this->assertSame(6, $variant->fresh()->stock);
        $this->assertSame(1, $expiredOrder->histories()->count());
    }
}
