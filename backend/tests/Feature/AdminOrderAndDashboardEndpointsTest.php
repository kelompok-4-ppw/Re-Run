<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Payment;
use App\Models\Product;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Database\Seeders\ProductSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminOrderAndDashboardEndpointsTest extends TestCase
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

        $this->admin = User::factory()->create(['role' => 'admin']);
    }

    private function createOrderWithPayment(array $overrides = []): Order
    {
        $product = Product::where('slug', 'aerofit-running-tee')->firstOrFail();
        $variant = $product->variants()->where('size', 'S')->firstOrFail();

        $createdAt = $overrides['created_at'] ?? null;
        unset($overrides['created_at']);

        $order = Order::create(array_merge([
            'user_id' => null,
            'order_number' => 'RR-20261204-'.strtoupper(bin2hex(random_bytes(3))),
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
        ], $overrides));

        if ($createdAt !== null) {
            $order->forceFill(['created_at' => $createdAt])->save();
        }

        $order->items()->create([
            'product_id' => $product->id,
            'product_variant_id' => $variant->id,
            'product_name' => $product->name,
            'variant_size' => $variant->size,
            'unit_price' => $product->base_price,
            'quantity' => 2,
            'line_total' => $product->base_price * 2,
        ]);

        $order->histories()->create([
            'status' => $order->status,
            'payment_status' => $order->payment_status,
            'note' => 'Pesanan dibuat.',
            'created_by' => null,
        ]);

        Payment::create([
            'order_id' => $order->id,
            'midtrans_transaction_id' => 'trx-'.$order->order_number,
            'payment_method' => $order->payment_method,
            'payment_type' => 'qris',
            'gross_amount' => $order->grand_total,
            'transaction_status' => $order->payment_status === 'paid' ? 'settlement' : 'pending',
            'paid_at' => $order->payment_status === 'paid' ? now() : null,
        ]);

        return $order;
    }

    public function test_non_admin_user_receives_403_on_admin_orders_and_dashboard_endpoints(): void
    {
        $customer = User::factory()->create(['role' => 'customer']);
        Sanctum::actingAs($customer);

        $this->getJson('/api/admin/dashboard')->assertForbidden();
        $this->getJson('/api/admin/orders')->assertForbidden();
        $this->getJson('/api/admin/orders/1')->assertForbidden();
        $this->patchJson('/api/admin/orders/1/status', ['status' => 'processing'])->assertForbidden();
    }

    public function test_admin_orders_index_returns_accurate_status_counts_and_supports_filters(): void
    {
        $this->createOrderWithPayment(['name' => 'Pending User', 'status' => 'pending', 'payment_status' => 'unpaid']);
        $this->createOrderWithPayment(['name' => 'Processing User', 'status' => 'processing', 'payment_status' => 'paid']);
        $this->createOrderWithPayment(['name' => 'Completed User', 'status' => 'completed', 'payment_status' => 'paid', 'grand_total' => 350000]);
        $this->createOrderWithPayment(['name' => 'Cancelled User', 'status' => 'cancelled', 'payment_status' => 'expired']);

        Sanctum::actingAs($this->admin);

        // Cek tab status_counts akurat untuk semua status
        $allResponse = $this->getJson('/api/admin/orders');
        $allResponse->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('meta.total', 4)
            ->assertJsonPath('meta.status_counts.all', 4)
            ->assertJsonPath('meta.status_counts.pending', 1)
            ->assertJsonPath('meta.status_counts.processing', 1)
            ->assertJsonPath('meta.status_counts.completed', 1)
            ->assertJsonPath('meta.status_counts.cancelled', 1);

        // Filter status=processing & payment_status=paid
        $this->getJson('/api/admin/orders?status=processing&payment_status=paid')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.name', 'Processing User');

        // Search berdasarkan nama customer
        $this->getJson('/api/admin/orders?search=Completed+User')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.status', 'completed');
    }

    public function test_admin_order_show_returns_full_relations_and_404_when_missing(): void
    {
        $order = $this->createOrderWithPayment([
            'status' => 'processing',
            'payment_status' => 'paid',
        ]);

        Sanctum::actingAs($this->admin);

        $this->getJson("/api/admin/orders/{$order->id}")
            ->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.order_number', $order->order_number)
            ->assertJsonPath('data.payment.midtrans_transaction_id', 'trx-'.$order->order_number)
            ->assertJsonCount(1, 'data.items')
            ->assertJsonCount(1, 'data.histories');

        $this->getJson('/api/admin/orders/999999')
            ->assertNotFound()
            ->assertJsonPath('status', false);
    }

    public function test_admin_update_order_status_logs_history_auto_restocks_and_prevents_double_restock(): void
    {
        $product = Product::where('slug', 'aerofit-running-tee')->firstOrFail();
        $variant = $product->variants()->where('size', 'S')->firstOrFail();
        $initialStock = $variant->stock; // 6

        $order = $this->createOrderWithPayment([
            'status' => 'pending',
            'payment_status' => 'paid',
        ]);

        Sanctum::actingAs($this->admin);

        // 1. Ubah pending -> processing
        $this->patchJson("/api/admin/orders/{$order->id}/status", [
            'status' => 'processing',
            'note' => 'Pesanan sedang dikemas gudang.',
        ])->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.status', 'processing')
            ->assertJsonCount(2, 'data.histories');

        // Stok tidak berubah saat processing
        $this->assertSame($initialStock, $variant->fresh()->stock);

        // 2. Ubah processing -> cancelled -> stok otomatis bertambah +2 (qty order item)
        $this->patchJson("/api/admin/orders/{$order->id}/status", [
            'status' => 'cancelled',
            'note' => 'Dibatalkan atas permintaan pelanggan.',
        ])->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonCount(3, 'data.histories');

        $this->assertSame($initialStock + 2, $variant->fresh()->stock);
        $this->assertDatabaseHas('order_histories', [
            'order_id' => $order->id,
            'status' => 'cancelled',
            'created_by' => $this->admin->id,
        ]);

        // 3. Ubah status lagi setelah cancelled -> ditolak 422 (cegah restock ganda!)
        $this->patchJson("/api/admin/orders/{$order->id}/status", [
            'status' => 'processing',
        ])->assertUnprocessable()
            ->assertJsonPath('status', false);

        $this->assertSame($initialStock + 2, $variant->fresh()->stock);
    }

    public function test_admin_dashboard_returns_accurate_summary_recent_orders_and_stock_alerts(): void
    {
        // Buat 4 pesanan minggu lalu (9 hari lalu) agar pembanding mingguan teruji (+50%)
        $lastWeek = now()->subDays(9);
        for ($i = 0; $i < 4; $i++) {
            $this->createOrderWithPayment([
                'status' => 'completed',
                'payment_status' => 'paid',
                'grand_total' => 100000,
                'created_at' => $lastWeek,
            ]);
        }

        // Buat 6 pesanan minggu ini (2 pending, 2 paid/processing, 1 paid/completed, 1 cancelled)
        $this->createOrderWithPayment(['status' => 'pending', 'payment_status' => 'unpaid', 'grand_total' => 100000]);
        $this->createOrderWithPayment(['status' => 'pending', 'payment_status' => 'unpaid', 'grand_total' => 120000]);
        $this->createOrderWithPayment(['status' => 'processing', 'payment_status' => 'paid', 'grand_total' => 200000]);
        $this->createOrderWithPayment(['status' => 'processing', 'payment_status' => 'paid', 'grand_total' => 150000]);
        $this->createOrderWithPayment(['status' => 'completed', 'payment_status' => 'paid', 'grand_total' => 300000]);
        $this->createOrderWithPayment(['status' => 'cancelled', 'payment_status' => 'expired', 'grand_total' => 90000]);

        Sanctum::actingAs($this->admin);

        $response = $this->getJson('/api/admin/dashboard');

        $response->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.summary.total_products', 11)
            ->assertJsonPath('data.summary.available_products', 8)
            ->assertJsonPath('data.summary.total_orders', 10)
            ->assertJsonPath('data.summary.pending_orders', 2)
            ->assertJsonPath('data.summary.total_revenue', 1050000)
            ->assertJsonPath('data.summary.new_products_this_month', 11)
            ->assertJsonPath('data.summary.in_stock_variants_percentage', 57.9)
            ->assertJsonPath('data.summary.orders_change_vs_last_week_percentage', 50)
            ->assertJsonCount(5, 'data.recent_orders')
            ->assertJsonCount(7, 'data.orders_last_7_days')
            ->assertJsonStructure([
                'status',
                'message',
                'data' => [
                    'summary' => [
                        'total_products',
                        'available_products',
                        'total_orders',
                        'pending_orders',
                        'total_revenue',
                        'new_products_this_month',
                        'in_stock_variants_percentage',
                        'orders_change_vs_last_week_percentage',
                    ],
                    'recent_orders' => [
                        '*' => ['id', 'order_number', 'name', 'grand_total', 'status', 'payment_status', 'items_count'],
                    ],
                    'low_stock_variants',
                    'out_of_stock_variants',
                    'orders_last_7_days',
                ],
            ]);

        $this->assertNotEmpty($response->json('data.low_stock_variants'));
        $this->assertNotEmpty($response->json('data.out_of_stock_variants'));
    }
}
