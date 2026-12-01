# ERD Database Re-Run

Diagram ini otomatis tampil di GitHub (Mermaid). Tabel `password_reset_tokens`,
`sessions`, dan `personal_access_tokens` berasal dari Laravel/Sanctum dan tidak digambar.

```mermaid
erDiagram
    users {
        bigint id PK
        string name
        string email UK
        string phone
        string password
        enum role
        string google_id UK
        string favorite_size
        text address
        string city
        string postal_code
    }
    categories {
        bigint id PK
        string name
        string slug UK
        boolean is_active
    }
    products {
        bigint id PK
        bigint category_id FK
        string name
        string slug UK
        text description
        bigint base_price
        string badge
        string condition
        string material
        string fit
        text size_guide
        text care_instructions
        text shipping_return_info
        boolean is_featured
        timestamp deleted_at
    }
    product_images {
        bigint id PK
        bigint product_id FK
        string image_path
        boolean is_primary
        int sort_order
    }
    product_variants {
        bigint id PK
        bigint product_id FK
        string size
        string sku UK
        int stock
        int low_stock_threshold
    }
    promos {
        bigint id PK
        string code UK
        string discount_type
        bigint discount_value
        bigint min_purchase
        boolean is_active
        timestamp expires_at
    }
    wishlists {
        bigint id PK
        bigint user_id FK
        bigint product_id FK
    }
    carts {
        bigint id PK
        bigint user_id FK
    }
    cart_items {
        bigint id PK
        bigint cart_id FK
        bigint product_variant_id FK
        int quantity
    }
    orders {
        bigint id PK
        bigint user_id FK
        string order_number UK
        string name
        string email
        string phone
        text address
        string city
        string postal_code
        text notes
        string promo_code
        bigint subtotal
        bigint discount_amount
        bigint shipping_cost
        bigint grand_total
        enum status
        string payment_method
        string payment_status
    }
    order_items {
        bigint id PK
        bigint order_id FK
        bigint product_id FK
        bigint product_variant_id FK
        string product_name
        string variant_size
        bigint unit_price
        int quantity
        bigint line_total
    }
    order_histories {
        bigint id PK
        bigint order_id FK
        string status
        string payment_status
        text note
        bigint created_by FK
    }
    newsletters {
        bigint id PK
        string email UK
    }
    payments {
        bigint id PK
        bigint order_id FK
        string midtrans_transaction_id
        string payment_method
        string payment_type
        bigint gross_amount
        string transaction_status
        string fraud_status
        string va_number
        string biller_code
        text qr_url
        text qr_string
        text deeplink_url
        timestamp expired_at
        timestamp paid_at
        json raw_payload
    }

    categories ||--o{ products : "punya"
    products ||--o{ product_images : "punya foto"
    products ||--o{ product_variants : "punya varian"
    users ||--o{ wishlists : "menyimpan"
    products ||--o{ wishlists : "disimpan"
    users ||--o| carts : "punya"
    carts ||--o{ cart_items : "berisi"
    product_variants ||--o{ cart_items : "dimasukkan"
    users |o--o{ orders : "membuat"
    orders ||--o{ order_items : "berisi"
    products |o--o{ order_items : "produk"
    product_variants |o--o{ order_items : "asal"
    orders ||--o| payments : "dibayar lewat"
    orders ||--o{ order_histories : "riwayat"
    users |o--o{ order_histories : "dibuat oleh"
```
