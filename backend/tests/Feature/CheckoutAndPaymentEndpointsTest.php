<?php

namespace Tests\Feature;

use App\Http\Controllers\CheckoutController;
use App\Http\Controllers\PaymentController;
use App\Models\Cart;
use App\Models\Order;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Database\Seeders\ProductSeeder;
use Database\Seeders\PromoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CheckoutAndPaymentEndpointsTest extends TestCase
{
    use RefreshDatabase;

    private ?\Closure $chargeHandler = null;

    private ?\Closure $statusHandler = null;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed([
            CategorySeeder::class,
            ProductSeeder::class,
            PromoSeeder::class,
        ]);

        config()->set('midtrans.server_key', 'SB-Mid-server-test-key-123');
        config()->set('midtrans.signature_secret', null);
        config()->set('midtrans.expiry_duration', 15);
    }

    private function fakeMidtransCharge(callable $handler): void
    {
        $this->chargeHandler = \Closure::fromCallable($handler);
        $testCase = $this;

        $this->app->bind(CheckoutController::class, function () use ($testCase) {
            return new class($testCase) extends CheckoutController
            {
                public function __construct(private readonly CheckoutAndPaymentEndpointsTest $testCase) {}

                protected function chargeMidtrans(array $payload): array
                {
                    return $this->testCase->invokeChargeHandler($payload);
                }
            };
        });
    }

    private function fakeMidtransStatus(callable $handler): void
    {
        $this->statusHandler = \Closure::fromCallable($handler);
        $testCase = $this;

        $this->app->bind(PaymentController::class, function () use ($testCase) {
            return new class($testCase) extends PaymentController
            {
                public function __construct(private readonly CheckoutAndPaymentEndpointsTest $testCase) {}

                protected function fetchMidtransStatus(string $orderNumber): array
                {
                    return $this->testCase->invokeStatusHandler($orderNumber);
                }
            };
        });
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function invokeChargeHandler(array $payload): array
    {
        return ($this->chargeHandler)($payload);
    }

    /**
     * @return array<string, mixed>
     */
    public function invokeStatusHandler(string $orderNumber): array
    {
        return ($this->statusHandler)($orderNumber);
    }

    public function test_logged_in_checkout_qris_deducts_stock_applies_promo_and_keeps_cart_intact(): void
    {
        $capturedPayload = null;

        $this->fakeMidtransCharge(function (array $payload) use (&$capturedPayload): array {
            $capturedPayload = $payload;

            return [
                'status_code' => '201',
                'transaction_id' => 'midtrans-qris-001',
                'order_id' => $payload['transaction_details']['order_id'],
                'payment_type' => 'qris',
                'transaction_status' => 'pending',
                'gross_amount' => (string) $payload['transaction_details']['gross_amount'].'.00',
                'qr_string' => '00020101021226620014ID.CO.QRIS',
                'expiry_time' => now()->addMinutes(15)->format('Y-m-d H:i:s'),
                'actions' => [
                    [
                        'name' => 'generate-qr-code',
                        'method' => 'GET',
                        'url' => 'https://api.sandbox.midtrans.com/v2/qris/midtrans-qris-001/qr-code',
                    ],
                ],
            ];
        });

        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $product = Product::where('slug', 'aerofit-running-tee')->firstOrFail(); // 249000
        $variant = ProductVariant::where('product_id', $product->id)
            ->where('size', 'S')
            ->firstOrFail(); // stock = 6

        $cart = Cart::create(['user_id' => $user->id]);
        $cart->items()->create([
            'product_variant_id' => $variant->id,
            'quantity' => 2, // subtotal = 498000
        ]);

        $response = $this->postJson('/api/checkout', [
            'name' => 'Alya Putri',
            'email' => 'alya@rerun.test',
            'phone' => '081234567890',
            'address' => 'Jl. Rawamangun Muka No. 1',
            'city' => 'Jakarta Timur',
            'postal_code' => '13220',
            'promo_code' => 'WELCOME10', // 10% = 49800
            'shipping_cost' => 15000,
            'payment_method' => 'qris',
        ]);

        $response->assertCreated()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.order.status', 'pending')
            ->assertJsonPath('data.order.payment_status', 'unpaid')
            ->assertJsonPath('data.order.subtotal', 498000)
            ->assertJsonPath('data.order.discount_amount', 49800)
            ->assertJsonPath('data.order.shipping_cost', 15000)
            ->assertJsonPath('data.order.grand_total', 463200)
            ->assertJsonPath('data.payment.midtrans_transaction_id', 'midtrans-qris-001')
            ->assertJsonPath('data.payment_instruction.payment_flow', 'qris')
            ->assertJsonPath('data.payment_instruction.qr_url', 'https://api.sandbox.midtrans.com/v2/qris/midtrans-qris-001/qr-code');

        // Pastikan sum item_details yang dikirim ke Midtrans sama persis dengan grand_total
        $itemSum = collect($capturedPayload['item_details'])
            ->sum(fn ($item) => $item['price'] * $item['quantity']);
        $this->assertSame(463200, $itemSum);

        // Stok berkurang dari 6 menjadi 4
        $this->assertSame(4, $variant->fresh()->stock);

        // KRUSIAL: cart_items TIDAK boleh dihapus saat masih pending/unpaid!
        $this->assertSame(1, $cart->items()->count());
    }

    public function test_guest_checkout_supports_va_bca_va_mandiri_gopay_and_ovo_qris_fallback(): void
    {
        $product = Product::where('slug', 'seamless-run-tee')->firstOrFail(); // 199000
        $variant = ProductVariant::where('product_id', $product->id)
            ->where('size', 'M')
            ->firstOrFail(); // stock = 6

        $basePayload = [
            'name' => 'Guest Pembeli',
            'email' => 'guest@rerun.test',
            'phone' => '081200009999',
            'address' => 'Jl. Sudirman No. 10',
            'city' => 'Jakarta Pusat',
            'postal_code' => '10220',
            'items' => [
                ['product_variant_id' => $variant->id, 'quantity' => 1],
            ],
        ];

        // 1. VA BCA
        $this->fakeMidtransCharge(fn (array $p): array => [
            'transaction_id' => 'trx-bca-1',
            'payment_type' => 'bank_transfer',
            'transaction_status' => 'pending',
            'va_numbers' => [['bank' => 'bca', 'va_number' => '12345678901']],
        ]);

        $this->postJson('/api/checkout', $basePayload + ['payment_method' => 'va_bca'])
            ->assertCreated()
            ->assertJsonPath('data.order.user_id', null)
            ->assertJsonPath('data.payment.va_number', '12345678901')
            ->assertJsonPath('data.payment_instruction.bank', 'bca')
            ->assertJsonPath('data.payment_instruction.payment_flow', 'va');

        // 2. VA Mandiri (echannel)
        $this->fakeMidtransCharge(fn (array $p): array => [
            'transaction_id' => 'trx-mandiri-1',
            'payment_type' => 'echannel',
            'transaction_status' => 'pending',
            'biller_code' => '70012',
            'bill_key' => '998877665544',
        ]);

        $this->postJson('/api/checkout', $basePayload + ['payment_method' => 'va_mandiri'])
            ->assertCreated()
            ->assertJsonPath('data.payment.biller_code', '70012')
            ->assertJsonPath('data.payment.va_number', '998877665544')
            ->assertJsonPath('data.payment_instruction.bank', 'mandiri');

        // 3. GoPay (deeplink)
        $this->fakeMidtransCharge(fn (array $p): array => [
            'transaction_id' => 'trx-gopay-1',
            'payment_type' => 'gopay',
            'transaction_status' => 'pending',
            'actions' => [
                ['name' => 'deeplink-redirect', 'url' => 'https://simulator.sandbox.midtrans.com/gopay/pay'],
            ],
        ]);

        $this->postJson('/api/checkout', $basePayload + ['payment_method' => 'gopay'])
            ->assertCreated()
            ->assertJsonPath('data.payment.deeplink_url', 'https://simulator.sandbox.midtrans.com/gopay/pay')
            ->assertJsonPath('data.payment_instruction.payment_flow', 'ewallet');

        // 4. OVO -> QRIS fallback
        $this->fakeMidtransCharge(fn (array $p): array => [
            'transaction_id' => 'trx-ovo-qris-1',
            'payment_type' => 'qris',
            'transaction_status' => 'pending',
            'actions' => [
                ['name' => 'generate-qr-code', 'url' => 'https://api.sandbox.midtrans.com/v2/qris/ovo/qr-code'],
            ],
        ]);

        $this->postJson('/api/checkout', $basePayload + ['payment_method' => 'ovo'])
            ->assertCreated()
            ->assertJsonPath('data.payment.payment_type', 'qris')
            ->assertJsonPath('data.payment_instruction.payment_flow', 'qris');

        $this->assertSame(2, $variant->fresh()->stock);
    }

    public function test_checkout_rejects_out_of_stock_and_restores_stock_on_midtrans_502_failure(): void
    {
        $product = Product::where('slug', 'pace-lite-tee')->firstOrFail();
        $outOfStockVariant = $product->variants()->firstOrFail(); // stock = 0

        $this->postJson('/api/checkout', [
            'name' => 'Buyer',
            'email' => 'buyer@rerun.test',
            'phone' => '08123456789',
            'address' => 'Jl. Melati No. 1',
            'city' => 'Bandung',
            'postal_code' => '40111',
            'payment_method' => 'qris',
            'items' => [
                ['product_variant_id' => $outOfStockVariant->id, 'quantity' => 1],
            ],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['items']);

        // Simulasi Midtrans charge gagal -> harus 502 dan stok kembali utuh
        $availableVariant = Product::where('slug', 'aerofit-running-tee')
            ->firstOrFail()
            ->variants()
            ->where('size', 'L')
            ->firstOrFail(); // stock = 5

        $this->fakeMidtransCharge(function (): array {
            throw new \RuntimeException('Midtrans sandbox timeout');
        });

        $this->postJson('/api/checkout', [
            'name' => 'Buyer',
            'email' => 'buyer@rerun.test',
            'phone' => '08123456789',
            'address' => 'Jl. Melati No. 1',
            'city' => 'Bandung',
            'postal_code' => '40111',
            'payment_method' => 'qris',
            'items' => [
                ['product_variant_id' => $availableVariant->id, 'quantity' => 3],
            ],
        ])->assertStatus(502)
            ->assertJsonPath('status', false);

        $this->assertSame(5, $availableVariant->fresh()->stock);
        $this->assertDatabaseHas('orders', [
            'status' => 'cancelled',
            'payment_status' => 'failed',
        ]);
    }

    public function test_webhook_rejects_invalid_signature_and_handles_settlement_idempotently(): void
    {
        $this->fakeMidtransCharge(fn (array $p): array => [
            'transaction_id' => 'trx-settle-1',
            'payment_type' => 'qris',
            'transaction_status' => 'pending',
        ]);

        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $variant = Product::where('slug', 'aerofit-running-tee')
            ->firstOrFail()
            ->variants()
            ->where('size', 'S')
            ->firstOrFail(); // stock = 6

        $cart = Cart::create(['user_id' => $user->id]);
        $cart->items()->create([
            'product_variant_id' => $variant->id,
            'quantity' => 2,
        ]);

        $checkout = $this->postJson('/api/checkout', [
            'name' => 'Alya',
            'email' => 'alya@rerun.test',
            'phone' => '08123456789',
            'address' => 'Jl. Kenanga',
            'city' => 'Jakarta',
            'postal_code' => '13220',
            'payment_method' => 'qris',
        ])->assertCreated();

        $orderNumber = $checkout->json('data.order.order_number');
        $grossAmount = (string) $checkout->json('data.order.grand_total').'.00';

        // 1. Signature palsu -> 403 Forbidden
        $this->postJson('/api/payments/midtrans/notification', [
            'order_id' => $orderNumber,
            'status_code' => '200',
            'gross_amount' => $grossAmount,
            'signature_key' => 'signature-palsu',
            'transaction_status' => 'settlement',
        ])->assertForbidden()
            ->assertJsonPath('status', false);

        // 2. Signature valid -> settlement -> paid + processing + cart dikosongkan
        $validSignature = hash('sha512', $orderNumber.'200'.$grossAmount.'SB-Mid-server-test-key-123');

        $webhookPayload = [
            'order_id' => $orderNumber,
            'status_code' => '200',
            'gross_amount' => $grossAmount,
            'signature_key' => $validSignature,
            'transaction_id' => 'trx-settle-1',
            'payment_type' => 'qris',
            'transaction_status' => 'settlement',
            'settlement_time' => now()->format('Y-m-d H:i:s'),
        ];

        $this->postJson('/api/payments/midtrans/notification', $webhookPayload)
            ->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.payment_status', 'paid')
            ->assertJsonPath('data.status', 'processing');

        $order = Order::where('order_number', $orderNumber)->firstOrFail();
        $this->assertNotNull($order->payment->paid_at);
        $this->assertSame(0, $cart->items()->count());
        $historyCountAfterFirst = $order->histories()->count();

        // 3. Pengiriman webhook ganda (idempotency) tidak menduplikasi history
        $this->postJson('/api/payments/midtrans/notification', $webhookPayload)->assertOk();
        $this->assertSame($historyCountAfterFirst, $order->histories()->count());
    }

    public function test_webhook_expire_auto_restocks_once_and_keeps_user_cart_intact(): void
    {
        $this->fakeMidtransCharge(fn (array $p): array => [
            'transaction_id' => 'trx-expire-1',
            'payment_type' => 'bank_transfer',
            'transaction_status' => 'pending',
            'va_numbers' => [['bank' => 'bca', 'va_number' => '888811112222']],
        ]);

        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $variant = Product::where('slug', 'aerofit-running-tee')
            ->firstOrFail()
            ->variants()
            ->where('size', 'L')
            ->firstOrFail(); // stock = 5

        $cart = Cart::create(['user_id' => $user->id]);
        $cart->items()->create([
            'product_variant_id' => $variant->id,
            'quantity' => 2,
        ]);

        $checkout = $this->postJson('/api/checkout', [
            'name' => 'Bima',
            'email' => 'bima@rerun.test',
            'phone' => '08123456789',
            'address' => 'Jl. Mawar',
            'city' => 'Jakarta',
            'postal_code' => '13220',
            'payment_method' => 'va_bca',
        ])->assertCreated();

        // Stok sementara terpotong 5 -> 3
        $this->assertSame(3, $variant->fresh()->stock);

        $orderNumber = $checkout->json('data.order.order_number');
        $grossAmount = (string) $checkout->json('data.order.grand_total').'.00';
        $signature = hash('sha512', $orderNumber.'202'.$grossAmount.'SB-Mid-server-test-key-123');

        $expirePayload = [
            'order_id' => $orderNumber,
            'status_code' => '202',
            'gross_amount' => $grossAmount,
            'signature_key' => $signature,
            'transaction_id' => 'trx-expire-1',
            'payment_type' => 'bank_transfer',
            'transaction_status' => 'expire',
        ];

        $this->postJson('/api/payments/midtrans/notification', $expirePayload)
            ->assertOk()
            ->assertJsonPath('data.payment_status', 'expired')
            ->assertJsonPath('data.status', 'cancelled');

        // Stok kembali ke 5 dan cart tetap utuh untuk tombol "Try Again"
        $this->assertSame(5, $variant->fresh()->stock);
        $this->assertSame(1, $cart->items()->count());

        // Kirim webhook expire kedua kali -> stok TIDAK boleh bertambah jadi 7!
        $this->postJson('/api/payments/midtrans/notification', $expirePayload)->assertOk();
        $this->assertSame(5, $variant->fresh()->stock);
    }

    public function test_check_payment_status_syncs_midtrans_and_skips_remote_call_once_paid(): void
    {
        $this->fakeMidtransCharge(fn (array $p): array => [
            'transaction_id' => 'trx-poll-1',
            'payment_type' => 'qris',
            'transaction_status' => 'pending',
        ]);

        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $variant = Product::where('slug', 'aerofit-running-tee')
            ->firstOrFail()
            ->variants()
            ->where('size', 'S')
            ->firstOrFail(); // stock = 6

        $cart = Cart::create(['user_id' => $user->id]);
        $cart->items()->create([
            'product_variant_id' => $variant->id,
            'quantity' => 1,
        ]);

        $checkout = $this->postJson('/api/checkout', [
            'name' => 'Citra',
            'email' => 'citra@rerun.test',
            'phone' => '08123456789',
            'address' => 'Jl. Anggrek',
            'city' => 'Jakarta',
            'postal_code' => '13220',
            'payment_method' => 'qris',
        ])->assertCreated();

        $orderNumber = $checkout->json('data.order.order_number');
        $midtransCalls = 0;

        $this->fakeMidtransStatus(function (string $num) use (&$midtransCalls): array {
            $midtransCalls++;

            return [
                'order_id' => $num,
                'transaction_id' => 'trx-poll-1',
                'payment_type' => 'qris',
                'transaction_status' => 'settlement',
                'settlement_time' => now()->format('Y-m-d H:i:s'),
            ];
        });

        // Panggilan pertama (masih unpaid) -> memanggil Midtrans & sinkronisasi menjadi paid + kosongkan cart
        $this->getJson("/api/payments/{$orderNumber}/status")
            ->assertOk()
            ->assertJsonPath('status', true)
            ->assertJsonPath('data.payment_status', 'paid')
            ->assertJsonPath('data.status', 'processing');

        $this->assertSame(1, $midtransCalls);
        $this->assertSame(0, $cart->items()->count());

        // Panggilan kedua (sudah paid) -> tidak memanggil Midtrans lagi
        $this->getJson("/api/payments/{$orderNumber}/status")
            ->assertOk()
            ->assertJsonPath('data.payment_status', 'paid');

        $this->assertSame(1, $midtransCalls);

        // Order tidak ditemukan -> 404
        $this->getJson('/api/payments/RR-TIDAK-ADA/status')->assertNotFound();
    }

    public function test_webhook_uses_dedicated_signature_secret_when_configured(): void
    {
        config()->set('midtrans.signature_secret', 'dedicated-webhook-secret-999');

        $this->fakeMidtransCharge(fn (array $p): array => [
            'transaction_id' => 'trx-sig-secret-1',
            'payment_type' => 'qris',
            'transaction_status' => 'pending',
        ]);

        $variant = Product::where('slug', 'aerofit-running-tee')
            ->firstOrFail()
            ->variants()
            ->where('size', 'S')
            ->firstOrFail();

        $checkout = $this->postJson('/api/checkout', [
            'name' => 'Signature Tester',
            'email' => 'sig@rerun.test',
            'phone' => '08123456789',
            'address' => 'Jl. Signature',
            'city' => 'Jakarta',
            'postal_code' => '13220',
            'payment_method' => 'qris',
            'items' => [
                ['product_variant_id' => $variant->id, 'quantity' => 1],
            ],
        ])->assertCreated();

        $orderNumber = $checkout->json('data.order.order_number');
        $grossAmount = (string) $checkout->json('data.order.grand_total').'.00';

        // Signature memakai server_key harus ditolak saat signature_secret dikonfigurasi
        $serverKeySig = hash('sha512', $orderNumber.'200'.$grossAmount.'SB-Mid-server-test-key-123');
        $this->postJson('/api/payments/midtrans/notification', [
            'order_id' => $orderNumber,
            'status_code' => '200',
            'gross_amount' => $grossAmount,
            'signature_key' => $serverKeySig,
            'transaction_status' => 'settlement',
        ])->assertForbidden();

        // Signature memakai signature_secret harus diterima 200 OK
        $secretSig = hash('sha512', $orderNumber.'200'.$grossAmount.'dedicated-webhook-secret-999');
        $this->postJson('/api/payments/midtrans/notification', [
            'order_id' => $orderNumber,
            'status_code' => '200',
            'gross_amount' => $grossAmount,
            'signature_key' => $secretSig,
            'transaction_status' => 'settlement',
        ])->assertOk()
            ->assertJsonPath('data.payment_status', 'paid')
            ->assertJsonPath('data.status', 'processing');
    }
}
