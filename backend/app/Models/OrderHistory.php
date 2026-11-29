<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderHistory extends Model
{
    protected $fillable = ['order_id', 'status', 'payment_status', 'note', 'created_by'];

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    /** Admin yang mengubah status (null bila dicatat otomatis oleh sistem). */
    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
