<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Payment extends Model
{
    protected $fillable = [
        'order_id', 'midtrans_transaction_id',
        'payment_method', 'payment_type', 'gross_amount',
        'transaction_status', 'fraud_status',
        'va_number', 'biller_code',
        'qr_url', 'qr_string', 'deeplink_url',
        'expired_at', 'paid_at', 'raw_payload',
    ];

    protected $casts = [
        'gross_amount' => 'integer',
        'raw_payload'  => 'array',      // JSON <-> array otomatis
        'expired_at'   => 'datetime',
        'paid_at'      => 'datetime',
    ];

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }
}
