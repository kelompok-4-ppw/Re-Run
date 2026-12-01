<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class ProductController extends Controller
{
    // GET /api/admin/products
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'category' => ['nullable', 'string', 'max:100'],
            'category_id' => ['nullable', 'integer', 'exists:categories,id'],
            'stock_status' => ['nullable', 'in:in_stock,low_stock,out_of_stock'],
            'badge' => ['nullable', 'in:new,pre_loved,limited'],
            'sort' => ['nullable', 'in:latest,oldest,price_asc,price_desc,name_asc,name_desc'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:50'],
        ]);

        $query = Product::with(['category:id,name,slug', 'primaryImage', 'images', 'variants'])
            ->when($validated['search'] ?? null, function ($q, $search): void {
                $q->where(function ($subQuery) use ($search): void {
                    $subQuery->where('name', 'like', "%{$search}%")
                        ->orWhere('slug', 'like', "%{$search}%")
                        ->orWhereHas('variants', fn ($v) => $v->where('sku', 'like', "%{$search}%"));
                });
            })
            ->when($validated['category_id'] ?? null, function ($q, $categoryId): void {
                $q->where('category_id', $categoryId);
            })
            ->when($validated['category'] ?? null, function ($q, $category): void {
                if (ctype_digit($category)) {
                    $q->where('category_id', (int) $category);
                } else {
                    $q->whereHas('category', fn ($cat) => $cat->where('slug', $category));
                }
            })
            ->when($validated['badge'] ?? null, function ($q, $badge): void {
                $q->where('badge', $badge);
            })
            ->when($validated['stock_status'] ?? null, function ($q, $stockStatus): void {
                if ($stockStatus === 'out_of_stock') {
                    $q->whereDoesntHave('variants', fn ($v) => $v->where('stock', '>', 0));
                } elseif ($stockStatus === 'low_stock') {
                    $q->whereHas('variants', fn ($v) => $v->where('stock', '>', 0))
                        ->whereHas('variants', fn ($v) => $v->whereColumn('stock', '<=', 'low_stock_threshold'));
                } elseif ($stockStatus === 'in_stock') {
                    $q->whereHas('variants', fn ($v) => $v->where('stock', '>', 0))
                        ->whereDoesntHave('variants', fn ($v) => $v->whereColumn('stock', '<=', 'low_stock_threshold'));
                }
            });

        match ($validated['sort'] ?? 'latest') {
            'oldest' => $query->oldest(),
            'price_asc' => $query->orderBy('base_price', 'asc'),
            'price_desc' => $query->orderBy('base_price', 'desc'),
            'name_asc' => $query->orderBy('name', 'asc'),
            'name_desc' => $query->orderBy('name', 'desc'),
            default => $query->latest(),
        };

        $products = $query->paginate($validated['per_page'] ?? 15);
        $products->getCollection()->each(fn (Product $product) => $this->appendProductMeta($product));

        return $this->paginatedResponse($products, 'Daftar produk admin berhasil diambil');
    }

    // POST /api/admin/products
    public function store(Request $request): JsonResponse
    {
        return $this->errorResponse('Endpoint belum diimplementasikan.', 501);
    }

    // GET /api/admin/products/{id}
    public function show(string $id): JsonResponse
    {
        $product = Product::with(['category:id,name,slug', 'images', 'primaryImage', 'variants'])
            ->find($id);

        if (! $product) {
            return $this->errorResponse('Produk tidak ditemukan.', 404);
        }

        $this->appendProductMeta($product);

        return $this->apiResponse($product, 'Detail produk admin berhasil diambil');
    }

    // POST /api/admin/products/{id} (_method=PUT)
    public function update(Request $request, string $id): JsonResponse
    {
        return $this->errorResponse('Endpoint belum diimplementasikan.', 501);
    }

    // DELETE /api/admin/products/{id}
    public function destroy(string $id): JsonResponse
    {
        return $this->errorResponse('Endpoint belum diimplementasikan.', 501);
    }

    // DELETE /api/admin/products/images/{imageId}
    public function destroyImage(string $imageId): JsonResponse
    {
        return $this->errorResponse('Endpoint belum diimplementasikan.', 501);
    }

    /**
     * Tambahkan metadata stok & URL publik gambar untuk kebutuhan tampilan Admin.
     */
    private function appendProductMeta(Product $product): void
    {
        $hasAvailableVariant = $product->variants->contains(fn ($variant) => $variant->stock > 0);
        $hasLowOrEmptyVariant = $product->variants->contains(
            fn ($variant) => $variant->stock <= $variant->low_stock_threshold
        );

        $stockStatus = 'in_stock';
        if (! $hasAvailableVariant) {
            $stockStatus = 'out_of_stock';
        } elseif ($hasLowOrEmptyVariant) {
            $stockStatus = 'low_stock';
        }

        $product->setAttribute('is_available', $hasAvailableVariant);
        $product->setAttribute('total_stock', (int) $product->variants->sum('stock'));
        $product->setAttribute('stock_status', $stockStatus);

        $product->variants->each(function ($variant): void {
            $variant->setAttribute('stock_status', $variant->stock_status);
        });

        if ($product->relationLoaded('images')) {
            $product->images->each(function ($image): void {
                $image->setAttribute('image_url', Storage::disk('public')->url($image->image_path));
            });
        }

        if ($product->relationLoaded('primaryImage') && $product->primaryImage) {
            $product->primaryImage->setAttribute(
                'image_url',
                Storage::disk('public')->url($product->primaryImage->image_path)
            );
        }
    }
}
