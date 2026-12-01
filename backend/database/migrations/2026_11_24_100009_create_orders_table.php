<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            // nullable = guest checkout (pembeli tanpa akun) tetap bisa memesan
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('order_number', 30)->unique();   // contoh: RR-20261122-8F3K9A (acak, bukan urut)

            // Data pengiriman diisi di form checkout (disimpan apa adanya saat pesan).
            $table->string('name', 100);
            $table->string('email');
            $table->string('phone', 20);
            $table->text('address');
            $table->string('city', 100);
            $table->string('postal_code', 10);
            $table->text('notes')->nullable();               // catatan untuk penjual

            // Rincian harga disimpan sebagai "foto" saat checkout (Rupiah, bilangan bulat).
            $table->string('promo_code', 50)->nullable();
            $table->unsignedBigInteger('subtotal');
            $table->unsignedBigInteger('discount_amount')->default(0);
            $table->unsignedBigInteger('shipping_cost')->default(0);
            $table->unsignedBigInteger('grand_total');

            $table->enum('status', ['pending', 'processing', 'completed', 'cancelled'])->default('pending');
            $table->string('payment_method', 30);                    // qris, bca_va, gopay, dst.
            $table->string('payment_status', 20)->default('unpaid'); // unpaid | paid | expired
            $table->timestamps();

            $table->index('status');       // tab All/Pending/Processing/... di admin
            $table->index('created_at');   // grafik 7 hari & pengurutan
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('orders');
    }
};
