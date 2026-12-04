<?php

namespace App\Http\Controllers;

use App\Models\Cart;
use App\Models\Order;
use App\Models\Payment;
use App\Models\ProductVariant;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Midtrans\Config as MidtransConfig;
use Midtrans\Transaction;

class PaymentController extends Controller
{
    // GET /api/payments/{order_number}/status (Public)
    public function checkStatus(string $order_number): JsonResponse
    {
        $order = Order::with(['items', 'histories', 'payment'])
            ->where('order_number', $order_number)
            ->first();

        if (! $order) {
            return $this->errorResponse('Pesanan tidak ditemukan.', 404);
        }

        if ($order->payment_status === 'unpaid') {
            try {
                $midtransStatus = $this->fetchMidtransStatus($order->order_number);
            } catch (\Throwable $e) {
                return $this->errorResponse(
                    'Gagal memeriksa status pembayaran ke Midtrans. Silakan coba beberapa saat lagi.',
                    502
                );
            }

            $this->syncPaymentFromMidtrans($order, $midtransStatus, 'status_check');
        }

        $order->refresh()->load([
            'items.product:id,name,slug',
            'items.product.primaryImage',
            'histories',
            'payment',
        ]);

        return $this->apiResponse([
            'order_number' => $order->order_number,
            'status' => $order->status,
            'payment_status' => $order->payment_status,
            'grand_total' => (int) $order->grand_total,
            'payment' => $order->payment,
            'order' => $order,
        ], 'Status pembayaran berhasil diperiksa');
    }

    // POST /api/payments/midtrans/notification (Public Webhook)
    public function handleNotification(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'order_id' => ['required', 'string', 'max:60'],
            'status_code' => ['required'],
            'gross_amount' => ['required'],
            'signature_key' => ['required', 'string'],
            'transaction_status' => ['required', 'string', 'max:40'],
            'fraud_status' => ['nullable', 'string', 'max:40'],
            'transaction_id' => ['nullable', 'string', 'max:100'],
            'payment_type' => ['nullable', 'string', 'max:50'],
            'settlement_time' => ['nullable', 'string'],
        ]);

        $signatureSecret = (string) (config('midtrans.signature_secret') ?: config('midtrans.server_key'));
        $rawSignatureInput = (string) $validated['order_id']
            .(string) $validated['status_code']
            .(string) $validated['gross_amount']
            .$signatureSecret;

        $expectedSignature = hash('sha512', $rawSignatureInput);

        if ($signatureSecret === '' || ! hash_equals($expectedSignature, (string) $validated['signature_key'])) {
            return $this->errorResponse('Signature key Midtrans tidak valid.', 403);
        }

        $order = Order::where('order_number', $validated['order_id'])->first();

        if (! $order) {
            return $this->errorResponse('Pesanan tidak ditemukan.', 404);
        }

        $this->syncPaymentFromMidtrans($order, $request->all(), 'webhook');

        $order->refresh()->load('payment');

        return $this->apiResponse([
            'order_number' => $order->order_number,
            'status' => $order->status,
            'payment_status' => $order->payment_status,
            'payment' => $order->payment,
        ], 'Notifikasi pembayaran berhasil diproses');
    }

    /**
     * Ambil status transaksi terbaru dari Midtrans Transaction::status().
     *
     * @return array<string, mixed>
     */
    protected function fetchMidtransStatus(string $orderNumber): array
    {
        $serverKey = (string) config('midtrans.server_key');

        if ($serverKey === '') {
            throw new \RuntimeException('MIDTRANS_SERVER_KEY belum dikonfigurasi.');
        }

        MidtransConfig::$serverKey = $serverKey;
        MidtransConfig::$isProduction = (bool) config('midtrans.is_production', false);
        MidtransConfig::$isSanitized = (bool) config('midtrans.is_sanitized', true);
        MidtransConfig::$is3ds = (bool) config('midtrans.is_3ds', true);

        $response = Transaction::status($orderNumber);

        return json_decode(json_encode($response, JSON_THROW_ON_ERROR), true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * Sinkronisasi status pembayaran & order secara idempotent di dalam DB::transaction + lockForUpdate().
     * - Menjadi paid: catat paid_at, kosongkan cart user, & catat order_histories.
     * - Menjadi expired/failed: jalankan auto-restock (sekali saja) & biarkan cart tetap utuh.
     *
     * @param  array<string, mixed>  $payload
     */
    private function syncPaymentFromMidtrans(Order $order, array $payload, string $source): void
    {
        DB::transaction(function () use ($order, $payload, $source): void {
            $lockedOrder = Order::with('items')
                ->where('id', $order->id)
                ->lockForUpdate()
                ->first();

            if (! $lockedOrder) {
                return;
            }

            $payment = Payment::where('order_id', $lockedOrder->id)
                ->lockForUpdate()
                ->first();

            $transactionStatus = strtolower((string) ($payload['transaction_status'] ?? 'pending'));
            $fraudStatus = isset($payload['fraud_status']) ? strtolower((string) $payload['fraud_status']) : null;

            $previousStatus = $lockedOrder->status;
            $previousPaymentStatus = $lockedOrder->payment_status;

            [$newPaymentStatus, $mappedOrderStatus] = $this->mapMidtransStatuses(
                $transactionStatus,
                $fraudStatus,
                $previousPaymentStatus,
                $previousStatus
            );

            // Jangan turunkan pesanan yang sudah selesai atau dibatalkan oleh notifikasi terlambat
            $newOrderStatus = $mappedOrderStatus;
            if ($previousStatus === 'completed' && $newPaymentStatus === 'paid') {
                $newOrderStatus = 'completed';
            }

            $becamePaid = $previousPaymentStatus !== 'paid' && $newPaymentStatus === 'paid';
            $becameCancelled = $previousStatus !== 'cancelled' && $newOrderStatus === 'cancelled';
            $statusChanged = $previousStatus !== $newOrderStatus || $previousPaymentStatus !== $newPaymentStatus;

            $paidAt = $payment?->paid_at;
            if ($becamePaid) {
                $paidAt = isset($payload['settlement_time'])
                    ? Carbon::parse($payload['settlement_time'])
                    : now();
            }

            if ($payment) {
                $payment->update([
                    'midtrans_transaction_id' => $payload['transaction_id'] ?? $payment->midtrans_transaction_id,
                    'payment_type' => $payload['payment_type'] ?? $payment->payment_type,
                    'transaction_status' => $transactionStatus,
                    'fraud_status' => $fraudStatus ?? $payment->fraud_status,
                    'paid_at' => $paidAt,
                    'raw_payload' => $payload,
                ]);
            } else {
                Payment::create([
                    'order_id' => $lockedOrder->id,
                    'midtrans_transaction_id' => $payload['transaction_id'] ?? null,
                    'payment_method' => $lockedOrder->payment_method,
                    'payment_type' => $payload['payment_type'] ?? null,
                    'gross_amount' => (int) $lockedOrder->grand_total,
                    'transaction_status' => $transactionStatus,
                    'fraud_status' => $fraudStatus,
                    'paid_at' => $paidAt,
                    'raw_payload' => $payload,
                ]);
            }

            if ($statusChanged) {
                $lockedOrder->update([
                    'status' => $newOrderStatus,
                    'payment_status' => $newPaymentStatus,
                ]);
            }

            // Saat pembayaran lunas (pertama kali): kosongkan keranjang milik user login
            if ($becamePaid && $lockedOrder->user_id !== null) {
                $cart = Cart::where('user_id', $lockedOrder->user_id)->first();

                if ($cart) {
                    $cart->items()->delete();
                }
            }

            // Saat pembayaran kedaluwarsa / gagal (pertama kali): auto-restock & biarkan cart utuh
            if ($becameCancelled) {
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
            }

            if ($statusChanged) {
                $sourceLabel = $source === 'webhook' ? 'Webhook Midtrans' : 'Sinkronisasi status Midtrans';

                $note = match ($newPaymentStatus) {
                    'paid' => "{$sourceLabel}: pembayaran berhasil ({$transactionStatus}).",
                    'expired' => "{$sourceLabel}: pembayaran kedaluwarsa, stok dikembalikan.",
                    'failed' => "{$sourceLabel}: pembayaran gagal/dibatalkan ({$transactionStatus}), stok dikembalikan.",
                    'refunded' => "{$sourceLabel}: pembayaran dikembalikan ({$transactionStatus}).",
                    default => "{$sourceLabel}: status transaksi {$transactionStatus}.",
                };

                $lockedOrder->histories()->create([
                    'status' => $newOrderStatus,
                    'payment_status' => $newPaymentStatus,
                    'note' => $note,
                    'created_by' => null,
                ]);
            }
        });
    }

    /**
     * Petakan transaction_status & fraud_status Midtrans sesuai Modul Bagian 7.D.
     *
     * @return array{0: string, 1: string}
     */
    private function mapMidtransStatuses(
        string $transactionStatus,
        ?string $fraudStatus,
        string $currentPaymentStatus,
        string $currentOrderStatus
    ): array {
        return match ($transactionStatus) {
            'settlement' => ['paid', 'processing'],
            'capture' => match ($fraudStatus) {
                'challenge' => ['unpaid', 'pending'],
                'deny' => ['failed', 'cancelled'],
                default => ['paid', 'processing'],
            },
            'pending' => ['unpaid', 'pending'],
            'expire' => ['expired', 'cancelled'],
            'cancel', 'deny' => ['failed', 'cancelled'],
            'refund', 'partial_refund' => ['refunded', $currentOrderStatus],
            default => [$currentPaymentStatus, $currentOrderStatus],
        };
    }
}
