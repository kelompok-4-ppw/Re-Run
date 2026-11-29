<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('promos', function (Blueprint $table) {
            $table->id();
            $table->string('code', 50)->unique();                  // contoh: WELCOME10
            $table->string('discount_type', 20);                   // percentage = persen, fixed = potongan Rupiah
            $table->unsignedBigInteger('discount_value');          // 10 (persen) atau 25000 (Rupiah)
            $table->unsignedBigInteger('min_purchase')->default(0); // minimal belanja
            $table->boolean('is_active')->default(true);           // admin bisa menonaktifkan promo
            $table->timestamp('expires_at')->nullable();           // kosong = tidak pernah kedaluwarsa
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('promos');
    }
};
