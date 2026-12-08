<?php

namespace App\Console\Commands;

use App\Models\Order;
use App\Models\Payment;
use App\Models\ProductVariant;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class ExpireUnpaidOrders extends Command
{
    /**
     * @var string
     */
    protected $signature = 'orders:expire-unpaid';

    /**
     * @var string
     */
    protected $description = 'Batalkan pesanan unpaid yang telah melewati expired_at dan kembalikan stok varian';

    public function handle(): int
    {
        $expiredOrderIds = Order::query()
            ->where('status', 'pending')
            ->where('payment_status', 'unpaid')
            ->whereHas('payment', function ($query): void {
                $query->whereNotNull('expired_at')
                    ->where('expired_at', '<=', now());
            })
            ->pluck('id');

        $expiredCount = 0;

        foreach ($expiredOrderIds as $orderId) {
            $wasExpired = false;

            DB::transaction(function () use ($orderId, &$wasExpired): void {
                $order = Order::with('items')
                    ->where('id', $orderId)
                    ->lockForUpdate()
                    ->first();

                if (! $order || $order->status !== 'pending' || $order->payment_status !== 'unpaid') {
                    return;
                }

                $payment = Payment::where('order_id', $order->id)
                    ->lockForUpdate()
                    ->first();

                if (! $payment || ! $payment->expired_at || $payment->expired_at->isFuture()) {
                    return;
                }

                $payment->update([
                    'transaction_status' => 'expire',
                ]);

                $order->update([
                    'status' => 'cancelled',
                    'payment_status' => 'expired',
                ]);

                // Auto-restock secara deterministik & biarkan cart_items user tetap utuh
                foreach ($order->items->sortBy('product_variant_id') as $item) {
                    if ($item->product_variant_id) {
                        $variant = ProductVariant::where('id', $item->product_variant_id)
                            ->lockForUpdate()
                            ->first();

                        if ($variant) {
                            $variant->increment('stock', (int) $item->quantity);
                        }
                    }
                }

                $order->histories()->create([
                    'status' => 'cancelled',
                    'payment_status' => 'expired',
                    'note' => 'Scheduler otomatis: pembayaran melewati batas waktu, stok dikembalikan.',
                    'created_by' => null,
                ]);

                $wasExpired = true;
            });

            if ($wasExpired) {
                $expiredCount++;
            }
        }

        $this->info("Berhasil membatalkan {$expiredCount} pesanan kedaluwarsa.");

        return self::SUCCESS;
    }
}
