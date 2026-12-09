<?php

namespace App\Http\Controllers;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class HomeController extends Controller
{
    // GET /api/home
    public function index(Request $request): JsonResponse
    {
        $featuredProducts = Product::with(['category:id,name,slug', 'primaryImage', 'variants'])
            ->where('is_featured', true)
            ->latest()
            ->limit(8)
            ->get();

        $newArrivals = Product::with(['category:id,name,slug', 'primaryImage', 'variants'])
            ->latest()
            ->limit(8)
            ->get();

        $categories = Category::query()
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name', 'slug']);

        $user = $request->user('sanctum');
        $productIds = $featuredProducts->pluck('id')
            ->merge($newArrivals->pluck('id'))
            ->unique()
            ->values();

        $wishlistedIds = $user && $productIds->isNotEmpty()
            ? $user->wishlists()->whereIn('products.id', $productIds)->pluck('products.id')->all()
            : [];

        $appendMeta = function (Product $product) use ($wishlistedIds): void {
            $product->setAttribute('is_available', $product->variants->contains(fn ($variant) => $variant->stock > 0));
            $product->setAttribute('total_stock', (int) $product->variants->sum('stock'));
            $product->setAttribute('is_wishlisted', in_array($product->id, $wishlistedIds, true));
        };

        $featuredProducts->each($appendMeta);
        $newArrivals->each($appendMeta);

        return $this->apiResponse([
            'featured_products' => $featuredProducts,
            'new_arrivals' => $newArrivals,
            'categories' => $categories,
        ], 'Data halaman utama berhasil diambil');
    }
}
