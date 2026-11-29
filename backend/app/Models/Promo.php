<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Promo extends Model
{
    protected $fillable = [
        'code', 'discount_type', 'discount_value', 'min_purchase',
        'is_active', 'expires_at',
    ];

    protected $casts = [
        'discount_value' => 'integer',   // 10 (percentage) atau Rupiah (fixed)
        'min_purchase'   => 'integer',
        'is_active'      => 'boolean',
        'expires_at'     => 'datetime',
    ];

    /** true bila promo punya tanggal kedaluwarsa dan tanggal itu sudah lewat. */
    public function isExpired(): bool
    {
        return $this->expires_at !== null && $this->expires_at->isPast();
    }

    /** true bila promo aktif dan belum kedaluwarsa. */
    public function isUsable(): bool
    {
        return $this->is_active && ! $this->isExpired();
    }
}
