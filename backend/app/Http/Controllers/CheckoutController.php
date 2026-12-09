<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\Payment;
use App\Models\ProductVariant;
use App\Models\Promo;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Midtrans\Config as MidtransConfig;
use Midtrans\CoreApi;

class CheckoutController extends Controller
{
    // POST /api/checkout (Public / Optional Auth)
    public function store(Request $request): JsonResponse
    {
        $user = $request->user('sanctum');

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'string', 'email', 'max:255'],
            'phone' => ['required', 'string', 'max:20'],
            'address' => ['required', 'string', 'max:500'],
            'city' => ['required', 'string', 'max:100'],
            'postal_code' => ['required', 'string', 'max:10'],
            'notes' => ['nullable', 'string', 'max:500'],
            'promo_code' => ['nullable', 'string', 'max:50'],
            'shipping_cost' => ['nullable', 'integer', 'min:0'],
            'payment_method' => ['required', 'in:qris,va_bca,va_bni,va_bri,va_mandiri,gopay,shopeepay,ovo,dana'],
            'items' => [$user ? 'nullable' : 'required', 'array', 'min:1'],
            'items.*.product_variant_id' => ['required_with:items', 'integer', 'exists:product_variants,id'],
            'items.*.quantity' => ['required_with:items', 'integer', 'min:1'],
        ]);

        // Kumpulkan item dari payload guest atau keranjang user login (tanpa menghapus cart)
        $requestedQuantities = $this->resolveRequestedQuantities($user, $validated['items'] ?? null);

        if (empty($requestedQuantities)) {
            return $this->errorResponse(
                'Keranjang belanja masih kosong.',
                422,
                ['items' => ['Tambahkan minimal satu item sebelum melakukan checkout.']]
            );
        }

        $shippingCost = (int) ($validated['shipping_cost'] ?? 0);

        // Tahap 1: Kunci stok, validasi ulang promo, potong stok, & buat order (cart tetap utuh!)
        $order = DB::transaction(function () use ($user, $validated, $requestedQuantities, $shippingCost): Order {
            $variantIds = array_keys($requestedQuantities);
            sort($variantIds);

            $variants = ProductVariant::with('product')
                ->whereIn('id', $variantIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $orderItemsPayload = [];
            $subtotal = 0;

            foreach ($requestedQuantities as $variantId => $quantity) {
                $variant = $variants->get($variantId);

                if (! $variant || ! $variant->product) {
                    throw ValidationException::withMessages([
                        'items' => ['Salah satu produk sudah tidak tersedia.'],
                    ]);
                }

                if ($variant->stock < $quantity) {
                    throw ValidationException::withMessages([
                        'items' => ["Stok {$variant->product->name} ukuran {$variant->size} tidak mencukupi (tersisa {$variant->stock})."],
                    ]);
                }

                $unitPrice = (int) $variant->product->base_price;
                $lineTotal = $unitPrice * $quantity;
                $subtotal += $lineTotal;

                $orderItemsPayload[] = [
                    'product_id' => $variant->product_id,
                    'product_variant_id' => $variant->id,
                    'product_name' => $variant->product->name,
                    'variant_size' => $variant->size,
                    'unit_price' => $unitPrice,
                    'quantity' => $quantity,
                    'line_total' => $lineTotal,
                ];
            }

            [$appliedPromoCode, $discountAmount] = $this->evaluatePromo(
                $validated['promo_code'] ?? null,
                $subtotal
            );

            $grandTotal = max(0, $subtotal - $discountAmount + $shippingCost);

            if ($grandTotal <= 0) {
                throw ValidationException::withMessages([
                    'grand_total' => ['Total tagihan harus lebih dari Rp0 untuk diproses melalui Midtrans.'],
                ]);
            }

            // Potong stok seluruh varian setelah seluruh validasi lolos
            foreach ($requestedQuantities as $variantId => $quantity) {
                $variants->get($variantId)->decrement('stock', $quantity);
            }

            $order = Order::create([
                'user_id' => $user?->id,
                'order_number' => $this->generateUniqueOrderNumber(),
                'name' => $validated['name'],
                'email' => $validated['email'],
                'phone' => $validated['phone'],
                'address' => $validated['address'],
                'city' => $validated['city'],
                'postal_code' => $validated['postal_code'],
                'notes' => $validated['notes'] ?? null,
                'promo_code' => $appliedPromoCode,
                'subtotal' => $subtotal,
                'discount_amount' => $discountAmount,
                'shipping_cost' => $shippingCost,
                'grand_total' => $grandTotal,
                'status' => 'pending',
                'payment_method' => $validated['payment_method'],
                'payment_status' => 'unpaid',
            ]);

            foreach ($orderItemsPayload as $itemPayload) {
                $order->items()->create($itemPayload);
            }

            $order->histories()->create([
                'status' => 'pending',
                'payment_status' => 'unpaid',
                'note' => 'Pesanan dibuat, menunggu pembayaran.',
                'created_by' => $user?->id,
            ]);

            return $order;
        });

        // Tahap 2: Panggil Midtrans Core API di luar transaksi DB agar tidak menahan row lock
        $chargePayload = $this->buildMidtransChargePayload($order->load('items'));

        try {
            $midtransResponse = $this->chargeMidtrans($chargePayload);
        } catch (\Throwable $e) {
            $this->compensateFailedCharge($order, $e->getMessage());

            return $this->errorResponse(
                'Gagal membuat transaksi pembayaran di Midtrans. Stok telah dikembalikan, silakan coba lagi.',
                502
            );
        }

        $payment = $this->storePaymentRecord($order, $chargePayload, $midtransResponse);

        $order->refresh()->load([
            'items.product:id,name,slug',
            'items.product.primaryImage',
            'histories',
            'payment',
        ]);

        return $this->apiResponse([
            'order' => $order,
            'payment' => $payment,
            'payment_instruction' => $this->formatPaymentInstruction($order, $payment),
        ], 'Pesanan berhasil dibuat. Silakan selesaikan pembayaran.', 201);
    }

    /**
     * Panggil Midtrans Core API charge() dan kembalikan sebagai array asosiatif.
     *
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    protected function chargeMidtrans(array $payload): array
    {
        $serverKey = (string) config('midtrans.server_key');

        if ($serverKey === '') {
            throw new \RuntimeException('MIDTRANS_SERVER_KEY belum dikonfigurasi.');
        }

        MidtransConfig::$serverKey = $serverKey;
        MidtransConfig::$isProduction = (bool) config('midtrans.is_production', false);
        MidtransConfig::$isSanitized = (bool) config('midtrans.is_sanitized', true);
        MidtransConfig::$is3ds = (bool) config('midtrans.is_3ds', true);

        $response = CoreApi::charge($payload);

        return json_decode(json_encode($response, JSON_THROW_ON_ERROR), true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * Gabungkan jumlah permintaan per product_variant_id dari payload atau keranjang user.
     *
     * @param  array<int, array<string, mixed>>|null  $payloadItems
     * @return array<int, int>
     */
    private function resolveRequestedQuantities(mixed $user, ?array $payloadItems): array
    {
        $quantities = [];

        if (! empty($payloadItems)) {
            foreach ($payloadItems as $item) {
                $variantId = (int) $item['product_variant_id'];
                $quantities[$variantId] = ($quantities[$variantId] ?? 0) + (int) $item['quantity'];
            }

            return $quantities;
        }

        if ($user) {
            $cart = $user->cart()->with('items')->first();

            if ($cart) {
                foreach ($cart->items as $cartItem) {
                    $variantId = (int) $cartItem->product_variant_id;
                    $quantities[$variantId] = ($quantities[$variantId] ?? 0) + (int) $cartItem->quantity;
                }
            }
        }

        return $quantities;
    }

    /**
     * Validasi ulang kode promo di dalam transaksi checkout.
     *
     * @return array{0: ?string, 1: int}
     */
    private function evaluatePromo(?string $promoCode, int $subtotal): array
    {
        if (! filled($promoCode)) {
            return [null, 0];
        }

        $normalizedCode = strtoupper(trim($promoCode));
        $promo = Promo::query()->whereRaw('UPPER(code) = ?', [$normalizedCode])->first();

        if (! $promo) {
            throw ValidationException::withMessages([
                'promo_code' => ['Kode promo tidak ditemukan.'],
            ]);
        }

        if (! $promo->is_active) {
            throw ValidationException::withMessages([
                'promo_code' => ['Kode promo sudah tidak aktif.'],
            ]);
        }

        if ($promo->isExpired()) {
            throw ValidationException::withMessages([
                'promo_code' => ['Kode promo telah kedaluwarsa.'],
            ]);
        }

        if ($subtotal < $promo->min_purchase) {
            $minFormatted = number_format($promo->min_purchase, 0, ',', '.');

            throw ValidationException::withMessages([
                'promo_code' => ["Minimal pembelian untuk promo {$promo->code} adalah Rp{$minFormatted}."],
            ]);
        }

        $discountAmount = match ($promo->discount_type) {
            'percentage' => (int) floor(($subtotal * $promo->discount_value) / 100),
            'fixed' => (int) $promo->discount_value,
            default => 0,
        };

        return [$promo->code, min($discountAmount, $subtotal)];
    }

    /**
     * Hasilkan order_number acak yang unik sekaligus dipakai sebagai order_id Midtrans.
     */
    private function generateUniqueOrderNumber(): string
    {
        do {
            $orderNumber = 'RR-'.now()->format('Ymd').'-'.strtoupper(Str::random(6));
        } while (Order::where('order_number', $orderNumber)->exists());

        return $orderNumber;
    }

    /**
     * Susun payload Midtrans Core API sesuai pemetaan metode pembayaran (Modul Bagian 7.A).
     *
     * @return array<string, mixed>
     */
    private function buildMidtransChargePayload(Order $order): array
    {
        $itemDetails = [];

        foreach ($order->items as $item) {
            $itemDetails[] = [
                'id' => (string) ($item->product_variant_id ?? $item->id),
                'price' => (int) $item->unit_price,
                'quantity' => (int) $item->quantity,
                'name' => Str::limit("{$item->product_name} ({$item->variant_size})", 50, ''),
            ];
        }

        if ($order->discount_amount > 0) {
            $itemDetails[] = [
                'id' => 'DISCOUNT',
                'price' => -((int) $order->discount_amount),
                'quantity' => 1,
                'name' => Str::limit('Promo '.($order->promo_code ?? 'Discount'), 50, ''),
            ];
        }

        if ($order->shipping_cost > 0) {
            $itemDetails[] = [
                'id' => 'SHIPPING',
                'price' => (int) $order->shipping_cost,
                'quantity' => 1,
                'name' => 'Biaya Pengiriman',
            ];
        }

        $frontendUrl = rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/');
        $callbackUrl = "{$frontendUrl}/orders/{$order->order_number}";

        $payload = [
            'transaction_details' => [
                'order_id' => $order->order_number,
                'gross_amount' => (int) $order->grand_total,
            ],
            'customer_details' => [
                'first_name' => $order->name,
                'email' => $order->email,
                'phone' => $order->phone,
                'shipping_address' => [
                    'first_name' => $order->name,
                    'phone' => $order->phone,
                    'address' => $order->address,
                    'city' => $order->city,
                    'postal_code' => $order->postal_code,
                    'country_code' => 'IDN',
                ],
            ],
            'item_details' => $itemDetails,
            'custom_expiry' => [
                'expiry_duration' => (int) config('midtrans.expiry_duration', 15),
                'unit' => 'minute',
            ],
        ];

        return match ($order->payment_method) {
            'qris', 'ovo', 'dana' => $payload + [
                'payment_type' => 'qris',
                'qris' => ['acquirer' => 'gopay'],
            ],
            'va_bca' => $payload + [
                'payment_type' => 'bank_transfer',
                'bank_transfer' => ['bank' => 'bca'],
            ],
            'va_bni' => $payload + [
                'payment_type' => 'bank_transfer',
                'bank_transfer' => ['bank' => 'bni'],
            ],
            'va_bri' => $payload + [
                'payment_type' => 'bank_transfer',
                'bank_transfer' => ['bank' => 'bri'],
            ],
            'va_mandiri' => $payload + [
                'payment_type' => 'echannel',
                'echannel' => [
                    'bill_info1' => 'Payment:',
                    'bill_info2' => 'Re-Run Order',
                ],
            ],
            'gopay' => $payload + [
                'payment_type' => 'gopay',
                'gopay' => [
                    'enable_callback' => true,
                    'callback_url' => $callbackUrl,
                ],
            ],
            'shopeepay' => $payload + [
                'payment_type' => 'shopeepay',
                'shopeepay' => [
                    'callback_url' => $callbackUrl,
                ],
            ],
        };
    }

    /**
     * Kembalikan stok dan tandai pesanan gagal apabila charge ke Midtrans gagal.
     */
    private function compensateFailedCharge(Order $order, string $reason): void
    {
        DB::transaction(function () use ($order, $reason): void {
            $lockedOrder = Order::with('items')
                ->where('id', $order->id)
                ->lockForUpdate()
                ->first();

            if (! $lockedOrder || $lockedOrder->status === 'cancelled') {
                return;
            }

            foreach ($lockedOrder->items as $item) {
                if ($item->product_variant_id) {
                    $variant = ProductVariant::where('id', $item->product_variant_id)
                        ->lockForUpdate()
                        ->first();

                    if ($variant) {
                        $variant->increment('stock', (int) $item->quantity);
                    }
                }
            }

            $lockedOrder->update([
                'status' => 'cancelled',
                'payment_status' => 'failed',
            ]);

            $lockedOrder->histories()->create([
                'status' => 'cancelled',
                'payment_status' => 'failed',
                'note' => Str::limit("Charge Midtrans gagal, stok dikembalikan: {$reason}", 250),
                'created_by' => null,
            ]);
        });
    }

    /**
     * Simpan respons Midtrans Core API ke tabel payments.
     *
     * @param  array<string, mixed>  $chargePayload
     * @param  array<string, mixed>  $midtransResponse
     */
    private function storePaymentRecord(Order $order, array $chargePayload, array $midtransResponse): Payment
    {
        $actions = collect($midtransResponse['actions'] ?? []);
        $qrAction = $actions->firstWhere('name', 'generate-qr-code');
        $deeplinkAction = $actions->firstWhere('name', 'deeplink-redirect');

        $vaNumber = $midtransResponse['va_numbers'][0]['va_number']
            ?? $midtransResponse['permata_va_number']
            ?? $midtransResponse['bill_key']
            ?? null;

        $expiredAt = isset($midtransResponse['expiry_time'])
            ? Carbon::parse($midtransResponse['expiry_time'])
            : now()->addMinutes((int) config('midtrans.expiry_duration', 15));

        return Payment::create([
            'order_id' => $order->id,
            'midtrans_transaction_id' => $midtransResponse['transaction_id'] ?? null,
            'payment_method' => $order->payment_method,
            'payment_type' => $midtransResponse['payment_type'] ?? ($chargePayload['payment_type'] ?? null),
            'gross_amount' => (int) $order->grand_total,
            'transaction_status' => $midtransResponse['transaction_status'] ?? 'pending',
            'fraud_status' => $midtransResponse['fraud_status'] ?? null,
            'va_number' => $vaNumber,
            'biller_code' => $midtransResponse['biller_code'] ?? null,
            'qr_url' => is_array($qrAction) ? ($qrAction['url'] ?? null) : null,
            'qr_string' => $midtransResponse['qr_string'] ?? null,
            'deeplink_url' => is_array($deeplinkAction) ? ($deeplinkAction['url'] ?? null) : null,
            'expired_at' => $expiredAt,
            'paid_at' => null,
            'raw_payload' => $midtransResponse,
        ]);
    }

    /**
     * Ringkas instruksi bayar terstruktur untuk halaman Pembayaran Frontend.
     *
     * @return array<string, mixed>
     */
    private function formatPaymentInstruction(Order $order, Payment $payment): array
    {
        $bank = match ($order->payment_method) {
            'va_bca' => 'bca',
            'va_bni' => 'bni',
            'va_bri' => 'bri',
            'va_mandiri' => 'mandiri',
            default => null,
        };

        $paymentFlow = match ($order->payment_method) {
            'qris', 'ovo', 'dana' => 'qris',
            'va_bca', 'va_bni', 'va_bri', 'va_mandiri' => 'va',
            'gopay', 'shopeepay' => 'ewallet',
            default => $payment->payment_type,
        };

        return [
            'order_number' => $order->order_number,
            'payment_method' => $order->payment_method,
            'payment_type' => $payment->payment_type,
            'payment_flow' => $paymentFlow,
            'bank' => $bank,
            'gross_amount' => (int) $payment->gross_amount,
            'va_number' => $payment->va_number,
            'biller_code' => $payment->biller_code,
            'qr_url' => $payment->qr_url,
            'qr_string' => $payment->qr_string,
            'deeplink_url' => $payment->deeplink_url,
            'expired_at' => $payment->expired_at?->toIso8601String(),
        ];
    }
}
