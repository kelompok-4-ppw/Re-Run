<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\ProductVariant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class InventoryController extends Controller
{
    /**
     * GET /api/admin/inventory (auth:sanctum, role:admin)
     * Ringkasan stok & daftar seluruh varian produk beserta status stoknya.
     */
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search'       => ['nullable', 'string', 'max:100'],
            'status'       => ['nullable', 'in:in_stock,low_stock,out_of_stock'],
            'stock_status' => ['nullable', 'in:in_stock,low_stock,out_of_stock'],
        ]);

        $baseQuery = ProductVariant::whereHas('product');

        $summary = [
            'total_stock'    => (int) (clone $baseQuery)->sum('stock'),
            'total_variants' => (clone $baseQuery)->count(),
            'in_stock'       => (clone $baseQuery)->whereColumn('stock', '>', 'low_stock_threshold')->count(),
            'low_stock'      => (clone $baseQuery)->where('stock', '>', 0)->whereColumn('stock', '<=', 'low_stock_threshold')->count(),
            'out_of_stock'   => (clone $baseQuery)->where('stock', '<=', 0)->count(),
        ];

        $statusFilter = $validated['status'] ?? $validated['stock_status'] ?? null;

        $variants = ProductVariant::with([
                'product:id,category_id,name,slug,base_price,badge',
                'product.category:id,name,slug',
                'product.primaryImage',
            ])
            ->whereHas('product')
            ->when($validated['search'] ?? null, function ($query, $search) {
                $query->where(function ($q) use ($search) {
                    $q->where('sku', 'like', "%{$search}%")
                        ->orWhere('size', 'like', "%{$search}%")
                        ->orWhereHas('product', fn ($prod) => $prod->where('name', 'like', "%{$search}%"));
                });
            })
            ->when($statusFilter, function ($query, $status) {
                match ($status) {
                    'out_of_stock' => $query->where('stock', '<=', 0),
                    'low_stock'    => $query->where('stock', '>', 0)->whereColumn('stock', '<=', 'low_stock_threshold'),
                    'in_stock'     => $query->whereColumn('stock', '>', 'low_stock_threshold'),
                };
            })
            ->orderBy('stock', 'asc')
            ->orderBy('id', 'asc')
            ->get();

        $variants->each(fn (ProductVariant $variant) => $variant->append('stock_status'));

        return $this->apiResponse([
            'summary'  => $summary,
            'variants' => $variants,
        ], 'Data inventori berhasil diambil.', 200);
    }

    /**
     * PATCH /api/admin/inventory/{variantId} (auth:sanctum, role:admin)
     * Pembaruan cepat stok dan/atau batas low_stock_threshold per varian.
     */
    public function updateStock(Request $request, string $variantId): JsonResponse
    {
        $variant = ProductVariant::with('product:id,name,slug')->find($variantId);

        if (! $variant) {
            return $this->errorResponse('Varian produk tidak ditemukan.', 404);
        }

        $validated = $request->validate([
            'stock'               => ['sometimes', 'required', 'integer', 'min:0'],
            'low_stock_threshold' => ['sometimes', 'required', 'integer', 'min:0'],
        ]);

        if (empty($validated)) {
            return $this->errorResponse('Minimal satu field (stock atau low_stock_threshold) harus diisi.', 422);
        }

        $variant->update($validated);
        $variant->append('stock_status');

        return $this->apiResponse($variant, 'Stok inventori berhasil diperbarui.', 200);
    }
}