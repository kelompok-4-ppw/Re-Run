<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\ProductVariant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class OrderController extends Controller
{
    // GET /api/admin/orders
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['nullable', 'in:all,pending,processing,completed,cancelled'],
            'payment_status' => ['nullable', 'in:unpaid,paid,expired,failed,refunded'],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date', 'after_or_equal:date_from'],
            'search' => ['nullable', 'string', 'max:100'],
            'sort' => ['nullable', 'in:latest,oldest,total_desc,total_asc'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:50'],
        ]);

        $rawCounts = Order::query()
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $statusCounts = [
            'all' => (int) $rawCounts->sum(),
            'pending' => (int) ($rawCounts['pending'] ?? 0),
            'processing' => (int) ($rawCounts['processing'] ?? 0),
            'completed' => (int) ($rawCounts['completed'] ?? 0),
            'cancelled' => (int) ($rawCounts['cancelled'] ?? 0),
        ];

        $query = Order::with(['items', 'payment'])
            ->withCount('items')
            ->when(
                ! empty($validated['status']) && $validated['status'] !== 'all',
                fn ($q) => $q->where('status', $validated['status'])
            )
            ->when($validated['payment_status'] ?? null, function ($q, $paymentStatus): void {
                $q->where('payment_status', $paymentStatus);
            })
            ->when($validated['date_from'] ?? null, function ($q, $dateFrom): void {
                $q->whereDate('created_at', '>=', $dateFrom);
            })
            ->when($validated['date_to'] ?? null, function ($q, $dateTo): void {
                $q->whereDate('created_at', '<=', $dateTo);
            })
            ->when($validated['search'] ?? null, function ($q, $search): void {
                $q->where(function ($subQuery) use ($search): void {
                    $subQuery->where('order_number', 'like', "%{$search}%")
                        ->orWhere('name', 'like', "%{$search}%")
                        ->orWhere('email', 'like', "%{$search}%")
                        ->orWhere('phone', 'like', "%{$search}%");
                });
            });

        match ($validated['sort'] ?? 'latest') {
            'oldest' => $query->oldest(),
            'total_desc' => $query->orderBy('grand_total', 'desc'),
            'total_asc' => $query->orderBy('grand_total', 'asc'),
            default => $query->latest(),
        };

        $orders = $query->paginate($validated['per_page'] ?? 15);

        return $this->apiResponse(
            $orders->items(),
            'Daftar pesanan admin berhasil diambil',
            200,
            [
                'current_page' => $orders->currentPage(),
                'last_page' => $orders->lastPage(),
                'per_page' => $orders->perPage(),
                'total' => $orders->total(),
                'from' => $orders->firstItem(),
                'to' => $orders->lastItem(),
                'status_counts' => $statusCounts,
            ]
        );
    }

    // GET /api/admin/orders/{id}
    public function show(string $id): JsonResponse
    {
        $order = Order::with([
            'user:id,name,email,phone',
            'items.product:id,name,slug',
            'items.product.primaryImage',
            'items.variant:id,size,sku,stock',
            'histories.createdBy:id,name,email',
            'payment',
        ])->find($id);

        if (! $order) {
            return $this->errorResponse('Pesanan tidak ditemukan.', 404);
        }

        return $this->apiResponse($order, 'Detail pesanan admin berhasil diambil');
    }

    // PATCH /api/admin/orders/{id}/status
    public function updateStatus(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'in:pending,processing,completed,cancelled'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $newStatus = $validated['status'];

        $result = DB::transaction(function () use ($id, $newStatus, $validated, $request): array {
            $order = Order::with('items')
                ->where('id', $id)
                ->lockForUpdate()
                ->first();

            if (! $order) {
                return ['error' => 'Pesanan tidak ditemukan.', 'code' => 404];
            }

            $previousStatus = $order->status;

            if ($previousStatus === $newStatus) {
                return ['error' => 'Status pesanan sudah berada pada status tersebut.', 'code' => 422];
            }

            // Cegah perubahan status pesanan final (termasuk cegah auto-restock ganda saat sudah cancelled)
            if (in_array($previousStatus, ['completed', 'cancelled'], true)) {
                return ['error' => 'Pesanan yang sudah selesai atau dibatalkan tidak dapat diubah statusnya.', 'code' => 422];
            }

            $order->update(['status' => $newStatus]);

            if ($newStatus === 'cancelled') {
                foreach ($order->items as $item) {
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

            $defaultNote = $newStatus === 'cancelled'
                ? "Status pesanan diubah oleh admin dari {$previousStatus} menjadi cancelled (stok dikembalikan)."
                : "Status pesanan diubah oleh admin dari {$previousStatus} menjadi {$newStatus}.";

            $order->histories()->create([
                'status' => $newStatus,
                'payment_status' => $order->payment_status,
                'note' => $validated['note'] ?? $defaultNote,
                'created_by' => $request->user()->id,
            ]);

            return ['order' => $order];
        });

        if (isset($result['error'])) {
            return $this->errorResponse($result['error'], $result['code']);
        }

        /** @var Order $order */
        $order = $result['order']->refresh()->load([
            'items',
            'histories.createdBy:id,name,email',
            'payment',
        ]);

        return $this->apiResponse($order, 'Status pesanan berhasil diperbarui');
    }
}
