<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductImage;
use App\Models\ProductVariant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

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
        $this->normalizeVariantsInput($request);

        $validated = $request->validate([
            'category_id' => ['required', 'integer', 'exists:categories,id'],
            'name' => ['required', 'string', 'max:150'],
            'slug' => ['nullable', 'string', 'max:170', 'unique:products,slug'],
            'description' => ['nullable', 'string'],
            'base_price' => ['required', 'integer', 'min:0'],
            'badge' => ['nullable', 'in:new,pre_loved,limited'],
            'condition' => ['nullable', 'string', 'max:100'],
            'material' => ['nullable', 'string', 'max:150'],
            'fit' => ['nullable', 'string', 'max:100'],
            'size_guide' => ['nullable', 'string'],
            'care_instructions' => ['nullable', 'string'],
            'shipping_return_info' => ['nullable', 'string'],
            'is_featured' => ['nullable', 'boolean'],
            'images' => ['nullable', 'array', 'max:10'],
            'images.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
            'variants' => ['required', 'array', 'min:1'],
            'variants.*.size' => ['required', 'string', 'max:20', 'distinct'],
            'variants.*.sku' => ['nullable', 'string', 'max:50', 'distinct', 'unique:product_variants,sku'],
            'variants.*.stock' => ['required', 'integer', 'min:0'],
            'variants.*.low_stock_threshold' => ['nullable', 'integer', 'min:0'],
        ]);

        $slug = filled($validated['slug'] ?? null)
            ? Str::slug($validated['slug'])
            : $this->generateUniqueSlug($validated['name']);

        $storedPaths = [];

        try {
            if ($request->hasFile('images')) {
                foreach ($request->file('images') as $imageFile) {
                    $storedPaths[] = $imageFile->store('products', 'public');
                }
            }

            $product = DB::transaction(function () use ($validated, $slug, $storedPaths, $request): Product {
                $product = Product::create([
                    'category_id' => $validated['category_id'],
                    'name' => $validated['name'],
                    'slug' => $slug,
                    'description' => $validated['description'] ?? null,
                    'base_price' => $validated['base_price'],
                    'badge' => $validated['badge'] ?? null,
                    'condition' => $validated['condition'] ?? null,
                    'material' => $validated['material'] ?? null,
                    'fit' => $validated['fit'] ?? null,
                    'size_guide' => $validated['size_guide'] ?? null,
                    'care_instructions' => $validated['care_instructions'] ?? null,
                    'shipping_return_info' => $validated['shipping_return_info'] ?? null,
                    'is_featured' => $request->boolean('is_featured'),
                ]);

                foreach ($validated['variants'] as $variantData) {
                    $sku = isset($variantData['sku']) ? trim((string) $variantData['sku']) : null;

                    $product->variants()->create([
                        'size' => trim($variantData['size']),
                        'sku' => $sku !== '' ? $sku : null,
                        'stock' => (int) $variantData['stock'],
                        'low_stock_threshold' => isset($variantData['low_stock_threshold'])
                            ? (int) $variantData['low_stock_threshold']
                            : 5,
                    ]);
                }

                foreach ($storedPaths as $index => $path) {
                    $product->images()->create([
                        'image_path' => $path,
                        'is_primary' => $index === 0,
                        'sort_order' => $index,
                    ]);
                }

                return $product;
            });
        } catch (\Throwable $e) {
            foreach ($storedPaths as $path) {
                Storage::disk('public')->delete($path);
            }

            throw $e;
        }

        $product->load(['category:id,name,slug', 'images', 'primaryImage', 'variants']);
        $this->appendProductMeta($product);

        return $this->apiResponse($product, 'Produk berhasil dibuat', 201);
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
        $product = Product::with(['images', 'variants'])->find($id);

        if (! $product) {
            return $this->errorResponse('Produk tidak ditemukan.', 404);
        }

        $this->normalizeVariantsInput($request);

        $validated = $request->validate([
            'category_id' => ['sometimes', 'required', 'integer', 'exists:categories,id'],
            'name' => ['sometimes', 'required', 'string', 'max:150'],
            'slug' => [
                'sometimes',
                'nullable',
                'string',
                'max:170',
                Rule::unique('products', 'slug')->ignore($product->id),
            ],
            'description' => ['sometimes', 'nullable', 'string'],
            'base_price' => ['sometimes', 'required', 'integer', 'min:0'],
            'badge' => ['sometimes', 'nullable', 'in:new,pre_loved,limited'],
            'condition' => ['sometimes', 'nullable', 'string', 'max:100'],
            'material' => ['sometimes', 'nullable', 'string', 'max:150'],
            'fit' => ['sometimes', 'nullable', 'string', 'max:100'],
            'size_guide' => ['sometimes', 'nullable', 'string'],
            'care_instructions' => ['sometimes', 'nullable', 'string'],
            'shipping_return_info' => ['sometimes', 'nullable', 'string'],
            'is_featured' => ['sometimes', 'boolean'],
            'images' => ['nullable', 'array', 'max:10'],
            'images.*' => ['image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
            'variants' => ['sometimes', 'array', 'min:1'],
            'variants.*.id' => ['nullable', 'integer'],
            'variants.*.size' => ['required', 'string', 'max:20', 'distinct'],
            'variants.*.sku' => ['nullable', 'string', 'max:50', 'distinct'],
            'variants.*.stock' => ['required', 'integer', 'min:0'],
            'variants.*.low_stock_threshold' => ['nullable', 'integer', 'min:0'],
        ]);

        if (isset($validated['variants'])) {
            foreach ($validated['variants'] as $index => $variantData) {
                $sku = isset($variantData['sku']) ? trim((string) $variantData['sku']) : null;

                if ($sku === null || $sku === '') {
                    continue;
                }

                $matchedVariant = $this->findMatchingVariant($product, $variantData);
                $skuTaken = ProductVariant::query()
                    ->where('sku', $sku)
                    ->when($matchedVariant, fn ($q) => $q->where('id', '!=', $matchedVariant->id))
                    ->exists();

                if ($skuTaken) {
                    return $this->errorResponse(
                        'Validasi input gagal.',
                        422,
                        ["variants.{$index}.sku" => ['SKU sudah digunakan oleh varian lain.']]
                    );
                }
            }
        }

        $storedPaths = [];

        try {
            if ($request->hasFile('images')) {
                foreach ($request->file('images') as $imageFile) {
                    $storedPaths[] = $imageFile->store('products', 'public');
                }
            }

            DB::transaction(function () use ($product, $validated, $storedPaths, $request): void {
                $updateFields = array_intersect_key($validated, array_flip([
                    'category_id',
                    'name',
                    'description',
                    'base_price',
                    'badge',
                    'condition',
                    'material',
                    'fit',
                    'size_guide',
                    'care_instructions',
                    'shipping_return_info',
                ]));

                if (array_key_exists('slug', $validated)) {
                    $updateFields['slug'] = filled($validated['slug'])
                        ? Str::slug($validated['slug'])
                        : $this->generateUniqueSlug($validated['name'] ?? $product->name, $product->id);
                }

                if ($request->has('is_featured')) {
                    $updateFields['is_featured'] = $request->boolean('is_featured');
                }

                if (! empty($updateFields)) {
                    $product->update($updateFields);
                }

                if (isset($validated['variants'])) {
                    $matchedIds = [];
                    $toUpdate = [];
                    $toCreate = [];

                    foreach ($validated['variants'] as $variantData) {
                        $matchedVariant = $this->findMatchingVariant($product, $variantData);

                        if ($matchedVariant) {
                            $matchedIds[] = $matchedVariant->id;
                            $toUpdate[] = [$matchedVariant, $variantData];
                        } else {
                            $toCreate[] = $variantData;
                        }
                    }

                    $removedVariants = $product->variants()
                        ->when(! empty($matchedIds), fn ($q) => $q->whereNotIn('id', $matchedIds))
                        ->get();

                    foreach ($removedVariants as $removedVariant) {
                        if ($removedVariant->orderItems()->exists()) {
                            $removedVariant->update(['stock' => 0]);
                        } else {
                            $removedVariant->delete();
                        }
                    }

                    foreach ($toUpdate as [$existingVariant, $variantData]) {
                        $sku = isset($variantData['sku']) ? trim((string) $variantData['sku']) : null;

                        $existingVariant->update([
                            'size' => trim($variantData['size']),
                            'sku' => array_key_exists('sku', $variantData) ? ($sku !== '' ? $sku : null) : $existingVariant->sku,
                            'stock' => (int) $variantData['stock'],
                            'low_stock_threshold' => isset($variantData['low_stock_threshold'])
                                ? (int) $variantData['low_stock_threshold']
                                : $existingVariant->low_stock_threshold,
                        ]);
                    }

                    foreach ($toCreate as $variantData) {
                        $sku = isset($variantData['sku']) ? trim((string) $variantData['sku']) : null;

                        $product->variants()->create([
                            'size' => trim($variantData['size']),
                            'sku' => $sku !== '' ? $sku : null,
                            'stock' => (int) $variantData['stock'],
                            'low_stock_threshold' => isset($variantData['low_stock_threshold'])
                                ? (int) $variantData['low_stock_threshold']
                                : 5,
                        ]);
                    }
                }

                if (! empty($storedPaths)) {
                    $hasPrimary = $product->images()->where('is_primary', true)->exists();
                    $nextSortOrder = (int) ($product->images()->max('sort_order') ?? -1) + 1;

                    foreach ($storedPaths as $index => $path) {
                        $product->images()->create([
                            'image_path' => $path,
                            'is_primary' => ! $hasPrimary && $index === 0,
                            'sort_order' => $nextSortOrder + $index,
                        ]);
                    }
                }
            });
        } catch (\Throwable $e) {
            foreach ($storedPaths as $path) {
                Storage::disk('public')->delete($path);
            }

            throw $e;
        }

        $product->refresh()->load(['category:id,name,slug', 'images', 'primaryImage', 'variants']);
        $this->appendProductMeta($product);

        return $this->apiResponse($product, 'Produk berhasil diperbarui');
    }

    // DELETE /api/admin/products/{id}
    public function destroy(string $id): JsonResponse
    {
        $product = Product::find($id);

        if (! $product) {
            return $this->errorResponse('Produk tidak ditemukan.', 404);
        }

        $product->delete();

        return $this->apiResponse(null, 'Produk berhasil dihapus');
    }

    // DELETE /api/admin/products/images/{imageId}
    public function destroyImage(string $imageId): JsonResponse
    {
        $image = ProductImage::find($imageId);

        if (! $image) {
            return $this->errorResponse('Gambar produk tidak ditemukan.', 404);
        }

        $productId = $image->product_id;
        $wasPrimary = (bool) $image->is_primary;
        $imagePath = $image->image_path;
        $promotedImage = null;

        DB::transaction(function () use ($image, $productId, $wasPrimary, &$promotedImage): void {
            $image->delete();

            if ($wasPrimary) {
                $promotedImage = ProductImage::query()
                    ->where('product_id', $productId)
                    ->orderBy('sort_order')
                    ->orderBy('id')
                    ->first();

                if ($promotedImage) {
                    $promotedImage->update(['is_primary' => true]);
                }
            }
        });

        if ($imagePath && Storage::disk('public')->exists($imagePath)) {
            Storage::disk('public')->delete($imagePath);
        }

        $remainingImages = ProductImage::query()
            ->where('product_id', $productId)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();

        $remainingImages->each(function (ProductImage $item): void {
            $item->setAttribute('image_url', Storage::disk('public')->url($item->image_path));
        });

        return $this->apiResponse([
            'deleted_image_id' => (int) $imageId,
            'promoted_primary_image_id' => $promotedImage?->id,
            'images' => $remainingImages,
        ], 'Gambar produk berhasil dihapus');
    }

    /**
     * Dukung input variants berbentuk JSON string saat dikirim lewat multipart/form-data.
     */
    private function normalizeVariantsInput(Request $request): void
    {
        if ($request->has('variants') && is_string($request->input('variants'))) {
            $decoded = json_decode($request->input('variants'), true);

            if (json_last_error() === JSON_ERROR_NONE && is_array($decoded)) {
                $request->merge(['variants' => $decoded]);
            }
        }
    }

    /**
     * Buat slug unik dengan memperhitungkan produk yang sudah di-soft delete.
     */
    private function generateUniqueSlug(string $name, ?int $ignoreProductId = null): string
    {
        $baseSlug = Str::slug($name) ?: 'product';
        $slug = $baseSlug;
        $counter = 2;

        while (
            Product::withTrashed()
                ->where('slug', $slug)
                ->when($ignoreProductId, fn ($q) => $q->where('id', '!=', $ignoreProductId))
                ->exists()
        ) {
            $slug = "{$baseSlug}-{$counter}";
            $counter++;
        }

        return $slug;
    }

    /**
     * Cocokkan varian dari payload update berdasarkan ID atau ukuran pada produk yang sama.
     *
     * @param  array<string, mixed>  $variantData
     */
    private function findMatchingVariant(Product $product, array $variantData): ?ProductVariant
    {
        if (! empty($variantData['id'])) {
            $byId = $product->variants->firstWhere('id', (int) $variantData['id']);

            if ($byId) {
                return $byId;
            }
        }

        $size = trim((string) ($variantData['size'] ?? ''));

        return $product->variants->first(
            fn (ProductVariant $variant) => strcasecmp($variant->size, $size) === 0
        );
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
