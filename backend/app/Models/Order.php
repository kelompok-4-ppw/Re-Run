<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Order extends Model
{
    protected $fillable = [
        'user_id', 'order_number',
        'name', 'email', 'phone', 'address', 'city', 'postal_code', 'notes',
        'promo_code', 'subtotal', 'discount_amount', 'shipping_cost', 'grand_total',
        'status', 'payment_method', 'payment_status',
    ];

    protected $casts = [
        'subtotal'        => 'integer',
        'discount_amount' => 'integer',
        'shipping_cost'   => 'integer',
        'grand_total'     => 'integer',
    ];

    /** Bisa null: pesanan dari guest checkout tidak punya user. */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    /** Timeline perubahan status, yang terbaru di atas. */
    public function histories(): HasMany
    {
        return $this->hasMany(OrderHistory::class)->latest();
    }

    /** Data pembayaran Midtrans untuk pesanan ini. */
    public function payment(): HasOne
    {
        return $this->hasOne(Payment::class);
    }
}
