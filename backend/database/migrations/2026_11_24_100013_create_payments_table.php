<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Data pembayaran lewat Midtrans Core API.
 * Satu pesanan punya satu pembayaran (relasi hasOne di Model Order).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained('orders')->cascadeOnDelete();
            $table->string('midtrans_transaction_id')->nullable()->index();
            $table->string('payment_method');                         // pilihan pembeli: qris, bca_va, gopay, ...
            $table->string('payment_type')->nullable();               // tipe dari Midtrans: bank_transfer, qris, gopay
            $table->unsignedBigInteger('gross_amount');               // jumlah yang harus dibayar (Rupiah)
            $table->string('transaction_status')->default('pending'); // pending | settlement | expire | cancel | ...
            $table->string('fraud_status')->nullable();
            $table->string('va_number')->nullable();                  // nomor virtual account
            $table->string('biller_code')->nullable();
            $table->text('qr_url')->nullable();
            $table->text('qr_string')->nullable();
            $table->text('deeplink_url')->nullable();
            $table->timestamp('expired_at')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->json('raw_payload')->nullable();                  // respons mentah Midtrans (untuk audit)
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
    }
};
