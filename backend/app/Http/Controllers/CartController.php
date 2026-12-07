<?php

namespace App\Http\Controllers;

use App\Models\Cart;
use App\Models\ProductVariant;
use App\Models\Promo;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CartController extends Controller
{
    // GET /api/cart
    public function index(Request $request): JsonResponse
    {
        $cart = $request->user()->cart()->first();

        return $this->apiResponse(
            $this->formatCartPayload($cart),
            'Data keranjang berhasil diambil'
        );
    }

    // POST /api/cart/items
    public function storeItem(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'product_variant_id' => ['required', 'integer', 'exists:product_variants,id'],
            'quantity' => ['required', 'integer', 'min:1'],
        ]);

        $variant = ProductVariant::with('product')->find($validated['product_variant_id']);

        if (! $variant || ! $variant->product) {
            return $this->errorResponse('Varian produk tidak ditemukan atau sudah tidak tersedia.', 404);
        }

        $cart = Cart::firstOrCreate(['user_id' => $request->user()->id]);
        $cartItem = $cart->items()->where('product_variant_id', $variant->id)->first();
        $newQuantity = ($cartItem ? $cartItem->quantity : 0) + (int) $validated['quantity'];

        if ($newQuantity > $variant->stock) {
            return $this->errorResponse(
                'Jumlah melebihi stok tersedia.',
                422,
                ['quantity' => ["Stok tersisa untuk ukuran {$variant->size} hanya {$variant->stock}."]]
            );
        }

        if ($cartItem) {
            $cartItem->update(['quantity' => $newQuantity]);
            $message = 'Jumlah item di keranjang berhasil diperbarui';
            $statusCode = 200;
        } else {
            $cart->items()->create([
                'product_variant_id' => $variant->id,
                'quantity' => $newQuantity,
            ]);
            $message = 'Item berhasil ditambahkan ke keranjang';
            $statusCode = 201;
        }

        return $this->apiResponse(
            $this->formatCartPayload($cart),
            $message,
            $statusCode
        );
    }

    // PATCH /api/cart/items/{id}
    public function updateItem(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate([
            'quantity' => ['required', 'integer', 'min:1'],
        ]);

        $cart = $request->user()->cart()->first();
        $cartItem = $cart?->items()->with('variant.product')->where('id', $id)->first();

        if (! $cartItem) {
            return $this->errorResponse('Item keranjang tidak ditemukan.', 404);
        }

        if (! $cartItem->variant || ! $cartItem->variant->product) {
            return $this->errorResponse('Produk sudah tidak tersedia.', 422);
        }

        if ((int) $validated['quantity'] > $cartItem->variant->stock) {
            return $this->errorResponse(
                'Jumlah melebihi stok tersedia.',
                422,
                ['quantity' => ["Stok tersisa untuk ukuran {$cartItem->variant->size} hanya {$cartItem->variant->stock}."]]
            );
        }

        $cartItem->update(['quantity' => (int) $validated['quantity']]);

        return $this->apiResponse(
            $this->formatCartPayload($cart),
            'Jumlah item keranjang berhasil diperbarui'
        );
    }

    // DELETE /api/cart/items/{id}
    public function destroyItem(Request $request, string $id): JsonResponse
    {
        $cart = $request->user()->cart()->first();
        $cartItem = $cart?->items()->where('id', $id)->first();

        if (! $cartItem) {
            return $this->errorResponse('Item keranjang tidak ditemukan.', 404);
        }

        $cartItem->delete();

        return $this->apiResponse(
            $this->formatCartPayload($cart),
            'Item berhasil dihapus dari keranjang'
        );
    }

    // POST /api/cart/promo (Public / Optional Auth)
    public function applyPromo(Request $request): JsonResponse
    {
        $user = $request->user('sanctum');

        $validated = $request->validate([
            'code' => ['required', 'string', 'max:50'],
            'subtotal' => [$user ? 'nullable' : 'required', 'integer', 'min:1'],
        ]);

        if ($user) {
            $cartPayload = $this->formatCartPayload($user->cart()->first());
            $subtotal = (int) $cartPayload['summary']['subtotal'];

            if ($subtotal <= 0) {
                return $this->errorResponse(
                    'Keranjang belanja masih kosong.',
                    422,
                    ['cart' => ['Tambahkan minimal satu produk ke keranjang sebelum menerapkan promo.']]
                );
            }
        } else {
            $subtotal = (int) $validated['subtotal'];
        }

        $code = strtoupper(trim($validated['code']));
        $promo = Promo::query()->whereRaw('UPPER(code) = ?', [$code])->first();

        if (! $promo) {
            return $this->errorResponse(
                'Kode promo tidak ditemukan.',
                422,
                ['code' => ['Kode promo tidak ditemukan.']]
            );
        }

        if (! $promo->is_active) {
            return $this->errorResponse(
                'Kode promo sudah tidak aktif.',
                422,
                ['code' => ['Kode promo sudah tidak aktif.']]
            );
        }

        if ($promo->isExpired()) {
            return $this->errorResponse(
                'Kode promo telah kedaluwarsa.',
                422,
                ['code' => ['Kode promo telah kedaluwarsa.']]
            );
        }

        if ($subtotal < $promo->min_purchase) {
            $minFormatted = number_format($promo->min_purchase, 0, ',', '.');

            return $this->errorResponse(
                'Total belanja belum memenuhi minimal pembelian promo.',
                422,
                ['code' => ["Minimal pembelian untuk promo {$promo->code} adalah Rp{$minFormatted}."]]
            );
        }

        $discountAmount = match ($promo->discount_type) {
            'percentage' => (int) floor(($subtotal * $promo->discount_value) / 100),
            'fixed' => (int) $promo->discount_value,
            default => 0,
        };

        $discountAmount = min($discountAmount, $subtotal);
        $finalTotal = max(0, $subtotal - $discountAmount);

        return $this->apiResponse([
            'promo' => [
                'id' => $promo->id,
                'code' => $promo->code,
                'discount_type' => $promo->discount_type,
                'discount_value' => $promo->discount_value,
                'min_purchase' => $promo->min_purchase,
                'expires_at' => $promo->expires_at?->toIso8601String(),
            ],
            'subtotal' => $subtotal,
            'discount_amount' => $discountAmount,
            'final_total' => $finalTotal,
        ], 'Kode promo berhasil diterapkan');
    }

    /**
     * Susun payload keranjang beserta ringkasan subtotal secara konsisten.
     *
     * @return array<string, mixed>
     */
    private function formatCartPayload(?Cart $cart): array
    {
        if (! $cart) {
            return [
                'cart_id' => null,
                'items' => [],
                'summary' => [
                    'total_items' => 0,
                    'total_quantity' => 0,
                    'subtotal' => 0,
                ],
            ];
        }

        $cartItems = $cart->items()
            ->with([
                'variant.product.primaryImage',
                'variant.product.category:id,name,slug',
            ])
            ->orderBy('id')
            ->get()
            ->filter(fn ($item) => $item->variant !== null && $item->variant->product !== null)
            ->values();

        $items = $cartItems->map(function ($item): array {
            $variant = $item->variant;
            $product = $variant->product;
            $unitPrice = (int) $product->base_price;
            $quantity = (int) $item->quantity;

            return [
                'id' => $item->id,
                'product_variant_id' => $item->product_variant_id,
                'quantity' => $quantity,
                'unit_price' => $unitPrice,
                'line_total' => $unitPrice * $quantity,
                'is_stock_sufficient' => $variant->stock >= $quantity,
                'variant' => [
                    'id' => $variant->id,
                    'size' => $variant->size,
                    'sku' => $variant->sku,
                    'stock' => (int) $variant->stock,
                    'stock_status' => $variant->stock_status,
                ],
                'product' => [
                    'id' => $product->id,
                    'name' => $product->name,
                    'slug' => $product->slug,
                    'base_price' => $unitPrice,
                    'badge' => $product->badge,
                    'category' => $product->category,
                    'primary_image' => $product->primaryImage,
                ],
            ];
        });

        return [
            'cart_id' => $cart->id,
            'items' => $items->all(),
            'summary' => [
                'total_items' => $items->count(),
                'total_quantity' => (int) $items->sum('quantity'),
                'subtotal' => (int) $items->sum('line_total'),
            ],
        ];
    }
}
