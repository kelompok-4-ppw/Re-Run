<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            // Kategori tidak boleh dihapus selama masih ada produk di dalamnya.
            $table->foreignId('category_id')->constrained('categories')->restrictOnDelete();
            $table->string('name', 150);
            $table->string('slug', 170)->unique();           // /api/products/{slug}
            $table->text('description')->nullable();
            $table->unsignedBigInteger('base_price');        // harga dasar dalam Rupiah (bilangan bulat)

            // Badge di kartu produk: new | pre_loved | limited (kosong = tanpa badge)
            $table->string('badge', 20)->nullable()->index();

            // Detail produk (halaman detail). `condition` aman dipakai karena Laravel
            // selalu memberi tanda kutip pada nama kolom; di SQL manual tulis `condition`.
            $table->string('condition', 100)->nullable();
            $table->string('material', 150)->nullable();
            $table->string('fit', 100)->nullable();
            $table->text('size_guide')->nullable();
            $table->text('care_instructions')->nullable();
            $table->text('shipping_return_info')->nullable();

            $table->boolean('is_featured')->default(false);  // tampil di "Produk Unggulan" (/api/home)
            $table->timestamps();
            $table->softDeletes();                            // hapus produk = diberi tanda, datanya tetap ada

            // Index = "daftar isi" agar pencarian/pengurutan cepat.
            $table->index('name');
            $table->index('base_price');
            $table->index('is_featured');
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
