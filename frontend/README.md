# Re-Run — Frontend

Aplikasi SPA React 19 + Vite + React Router 7 untuk Customer Website dan Admin Panel Re-Run.

Cara menjalankan, akun seeder, port, dan konfigurasi backend ada di [README utama](../README.md#quickstart-cara-menjalankan-lokal).
Dokumen ini hanya memuat hal khusus frontend.

## Environment

Salin `.env.example` ke `.env` bila perlu mengubah alamat API.

| Variabel            | Bawaan                      | Keterangan                    |
| ------------------- | --------------------------- | ----------------------------- |
| `VITE_API_BASE_URL` | `http://localhost:8000/api` | Alamat dasar REST API backend |

Frontend tidak menyimpan kunci Midtrans atau rahasia apa pun; kunci hanya ada di `backend/.env`.

## Struktur folder

```
src/
├── App.jsx            Daftar rute
├── components/        Navbar, footer, kartu produk, layout admin, modal, toast
├── pages/
│   ├── customer/      Landing, auth, Home, Shop, Detail, Wishlist, Cart,
│   │                  Checkout, Payment, Order Success, Profile, Orders, About
│   └── admin/         Login & reset password, Dashboard, Products, Orders, Inventory
├── services/
│   ├── api.js         apiRequest, formatRupiah, resolveImageUrl, normalizeProduct
│   ├── store.js       Keranjang tamu, wishlist, status login
│   └── checkout.js    Alur checkout dan pembayaran
└── styles/            variables.css (token desain), global.css, CSS per area
```

## Rute

**Customer:** `/` (landing tamu), `/login`, `/register`, `/forgot-password`, `/check-email`,
`/reset-password`, `/password-updated`, `/home`, `/shop`, `/about`, `/product/:id`,
`/wishlist`, `/cart`, `/checkout`, `/payment/:orderNumber`,
`/payment/:orderNumber/expired`, `/order-success/:orderNumber`, `/profile`,
`/orders`, `/orders/:orderNumber`.

**Admin:** `/admin/login`, `/admin/forgot-password`, `/admin/check-email`,
`/admin/reset-password`, `/admin/password-updated`, dan di dalam layout admin:
`/admin` (dashboard), `/admin/products`, `/admin/products/create`,
`/admin/products/edit/:id`, `/admin/orders`, `/admin/orders/:orderId`, `/admin/inventory`.

## Autentikasi

Token Sanctum disimpan di `localStorage` dengan kunci terpisah untuk tiap peran:
`rerun_customer_token` dan `rerun_admin_token`. Respons 401 untuk admin menghapus token
dan mengarahkan ke `/admin/login`. Keranjang tamu disimpan di browser (`rerun_customer_cart`)
dan dikosongkan setelah pembayaran lunas.

## Desain

Acuan visual: dokumen Figma "Re-Run UI Design". Warna, font (Poppins untuk heading, Inter untuk isi),
dan radius dipetakan ke CSS variables di `src/styles/variables.css`; pakai variabel itu,
jangan menulis ulang kode warna.
