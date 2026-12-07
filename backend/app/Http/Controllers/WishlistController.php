<?php

namespace App\Http\Controllers;

use App\Models\Product;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WishlistController extends Controller
{
    /**
     * GET /api/wishlist (auth:sanctum)
     * Mengambil daftar produk wishlist milik user beserta varian & status stok.
     */
    public function index(Request $request): JsonResponse
    {
        $products = $request->user()
            ->wishlists()
            ->with(['category:id,name,slug', 'primaryImage', 'variants'])
            ->orderByPivot('created_at', 'desc')
            ->get();

        $products->each(function (Product $product): void {
            $product->setAttribute('is_available', $product->variants->contains(fn ($variant) => $variant->stock > 0));
            $product->setAttribute('total_stock', (int) $product->variants->sum('stock'));
            $product->setAttribute('is_wishlisted', true);
        });

        return $this->apiResponse($products, 'Daftar wishlist berhasil diambil.', 200);
    }

    /**
     * POST /api/wishlist/toggle (auth:sanctum)
     * Menambahkan atau menghapus produk dari wishlist user.
     */
    public function toggle(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'product_id' => ['required', 'integer', 'exists:products,id,deleted_at,NULL'],
        ]);

        $changes = $request->user()->wishlists()->toggle($validated['product_id']);
        $isWishlisted = ! empty($changes['attached']);

        return $this->apiResponse([
            'product_id'    => (int) $validated['product_id'],
            'is_wishlisted' => $isWishlisted,
        ], $isWishlisted ? 'Produk ditambahkan ke wishlist.' : 'Produk dihapus dari wishlist.', 200);
    }
}