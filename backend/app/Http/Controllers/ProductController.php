<?php

namespace App\Http\Controllers;

use App\Models\Product;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Reference Controller (Fase 0) — Acuan standar penulisan bagi seluruh anggota tim:
 * 1. Validasi langsung di awal method via $request->validate([...])
 * 2. Query / logika Eloquent yang lurus & bebas N+1 query (with([...]))
 * 3. Return JSON seragam menggunakan trait ApiResponse (apiResponse, paginatedResponse, errorResponse)
 */
class ProductController extends Controller
{
    // GET /api/products
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'category' => ['nullable', 'string', 'max:100'],
            'badge' => ['nullable', 'in:new,pre_loved,limited'],
            'available' => ['nullable', 'boolean'],
            'sort' => ['nullable', 'in:latest,price_asc,price_desc'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:50'],
        ]);

        $query = Product::with(['category:id,name,slug', 'primaryImage', 'variants'])
            ->when($validated['search'] ?? null, function ($q, $search) {
                $q->where('name', 'like', "%{$search}%");
            })
            ->when($validated['category'] ?? null, function ($q, $categorySlug) {
                $q->whereHas('category', fn ($cat) => $cat->where('slug', $categorySlug));
            })
            ->when($validated['badge'] ?? null, function ($q, $badge) {
                $q->where('badge', $badge);
            })
            ->when($request->boolean('available'), function ($q) {
                $q->available();
            });

        match ($validated['sort'] ?? 'latest') {
            'price_asc' => $query->orderBy('base_price', 'asc'),
            'price_desc' => $query->orderBy('base_price', 'desc'),
            default => $query->latest(),
        };

        $products = $query->paginate($validated['per_page'] ?? 12);

        $user = $request->user('sanctum');
        $productIds = $products->getCollection()->pluck('id');
        $wishlistedIds = $user && $productIds->isNotEmpty()
            ? $user->wishlists()->whereIn('products.id', $productIds)->pluck('products.id')->all()
            : [];

        $products->getCollection()->each(function (Product $product) use ($wishlistedIds): void {
            $product->setAttribute('is_available', $product->variants->contains(fn ($variant) => $variant->stock > 0));
            $product->setAttribute('total_stock', (int) $product->variants->sum('stock'));
            $product->setAttribute('is_wishlisted', in_array($product->id, $wishlistedIds, true));
        });

        return $this->paginatedResponse($products, 'Daftar produk berhasil diambil');
    }

    // GET /api/products/{slug}
    public function show(Request $request, string $slug): JsonResponse
    {
        $product = Product::with(['category:id,name,slug', 'images', 'primaryImage', 'variants'])
            ->where('slug', $slug)
            ->first();

        if (! $product) {
            return $this->errorResponse('Produk tidak ditemukan', 404);
        }

        $relatedProducts = Product::with(['category:id,name,slug', 'primaryImage', 'variants'])
            ->where('category_id', $product->category_id)
            ->where('id', '!=', $product->id)
            ->latest()
            ->limit(4)
            ->get();

        $user = $request->user('sanctum');
        $productIds = $relatedProducts->pluck('id')->prepend($product->id)->unique()->values();
        $wishlistedIds = $user
            ? $user->wishlists()->whereIn('products.id', $productIds)->pluck('products.id')->all()
            : [];

        $appendMeta = function (Product $item) use ($wishlistedIds): void {
            $item->setAttribute('is_available', $item->variants->contains(fn ($variant) => $variant->stock > 0));
            $item->setAttribute('total_stock', (int) $item->variants->sum('stock'));
            $item->setAttribute('is_wishlisted', in_array($item->id, $wishlistedIds, true));
        };

        $appendMeta($product);
        $relatedProducts->each($appendMeta);

        return $this->apiResponse([
            'product' => $product,
            'related_products' => $relatedProducts,
        ], 'Detail produk berhasil diambil');
    }
}
