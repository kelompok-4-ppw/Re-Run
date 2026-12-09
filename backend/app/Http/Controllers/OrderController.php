<?php

namespace App\Http\Controllers;

use App\Models\Order;
use App\Models\Payment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class OrderController extends Controller
{
    /**
     * GET /api/orders (auth:sanctum)
     * Mengambil daftar riwayat pesanan milik user yang sedang login.
     * Mendukung ?limit= untuk ringkasan pesanan terbaru di halaman Profil.
     */
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'limit'    => ['nullable', 'integer', 'min:1', 'max:50'],
            'status'   => ['nullable', 'string', 'max:30'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:50'],
        ]);

        $query = $request->user()
            ->orders()
            ->with([
                'items.product:id,name,slug',
                'items.product.primaryImage',
                'payment',
            ])
            ->withCount('items')
            ->when($validated['status'] ?? null, fn ($q, $status) => $q->where('status', $status))
            ->latest();

        if (! empty($validated['limit'])) {
            $orders = $query->limit((int) $validated['limit'])->get();
            $orders->each(fn (Order $order) => $this->appendPaymentMeta($order));

            return $this->apiResponse($orders, 'Riwayat pesanan berhasil diambil.', 200);
        }

        $orders = $query->paginate((int) ($validated['per_page'] ?? 10));
        $orders->getCollection()->each(fn (Order $order) => $this->appendPaymentMeta($order));

        return $this->paginatedResponse($orders, 'Riwayat pesanan berhasil diambil.', 200);
    }

    /**
     * GET /api/orders/{order_number} (Public)
     * Mengambil ringkasan pesanan lengkap beserta objek payment & instruksi bayar
     * untuk halaman Pembayaran (saat reload) maupun halaman Order Success.
     */
    public function showByNumber(string $order_number): JsonResponse
    {
        $order = Order::with([
            'items.product:id,name,slug',
            'items.product.primaryImage',
            'histories',
            'payment',
        ])->where('order_number', $order_number)->first();

        if (! $order) {
            return $this->errorResponse('Pesanan tidak ditemukan.', 404);
        }

        $this->appendPaymentMeta($order);

        return $this->apiResponse($order, 'Detail pesanan berhasil diambil.', 200);
    }

    private function appendPaymentMeta(Order $order): void
    {
        if (! $order->payment) {
            return;
        }

        $order->payment->setAttribute('payment_status', $order->payment_status);
        $order->payment->setAttribute('instructions', $this->buildPaymentInstructions($order->payment));
    }

    private function buildPaymentInstructions(Payment $payment): array
    {
        return match ($payment->payment_method) {
            'qris' => [
                'title' => 'Pembayaran QRIS',
                'steps' => [
                    'Buka aplikasi e-wallet atau mobile banking yang mendukung QRIS (GoPay, OVO, DANA, ShopeePay, BCA Mobile, dll).',
                    'Scan kode QR yang tampil di layar.',
                    'Periksa nominal pembayaran dan selesaikan transaksi sebelum batas waktu berakhir.',
                ],
            ],
            'va_bca', 'va_bni', 'va_bri' => [
                'title' => 'Transfer Virtual Account ' . strtoupper(str_replace('va_', '', $payment->payment_method)),
                'steps' => [
                    'Buka aplikasi mobile banking atau ATM bank terkait.',
                    'Pilih menu Transfer > Virtual Account.',
                    'Masukkan nomor Virtual Account: ' . ($payment->va_number ?? '-'),
                    'Pastikan nominal sesuai tagihan lalu konfirmasi pembayaran.',
                ],
            ],
            'va_mandiri' => [
                'title' => 'Mandiri Bill Payment',
                'steps' => [
                    'Buka aplikasi Livin\' by Mandiri atau ATM Mandiri.',
                    'Pilih menu Bayar > Multipayment.',
                    'Masukkan Kode Perusahaan / Biller Code: ' . ($payment->biller_code ?? '70012'),
                    'Masukkan Kode Bayar / Virtual Account: ' . ($payment->va_number ?? '-'),
                    'Konfirmasi detail tagihan dan selesaikan pembayaran.',
                ],
            ],
            'gopay', 'shopeepay' => [
                'title' => 'Pembayaran ' . ucfirst($payment->payment_method),
                'steps' => [
                    'Klik tombol lanjutkan pembayaran untuk membuka aplikasi ' . ucfirst($payment->payment_method) . '.',
                    'Periksa rincian tagihan Re-Run dan masukkan PIN Anda.',
                ],
            ],
            default => [
                'title' => 'Instruksi Pembayaran',
                'steps' => [
                    'Selesaikan pembayaran sesuai metode yang dipilih sebelum waktu kedaluwarsa.',
                ],
            ],
        };
    }
}