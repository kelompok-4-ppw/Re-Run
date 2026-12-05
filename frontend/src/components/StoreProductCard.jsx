import { Link } from 'react-router-dom';
import { BADGE_MAP, productImage } from '../services/store';
import { formatRupiah } from '../services/api';

export function TshirtSilhouette({ size = 86 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      <path d="M21.5 11C23.6 14.1 27.4 16 32 16C36.6 16 40.4 14.1 42.5 11L54.5 16.8C55.6 17.3 56.1 18.6 55.6 19.7L51.3 29.2C50.8 30.3 49.5 30.8 48.4 30.3L43 28V50.5C43 52.4 41.4 54 39.5 54H24.5C22.6 54 21 52.4 21 50.5V28L15.6 30.3C14.5 30.8 13.2 30.3 12.7 29.2L8.4 19.7C7.9 18.6 8.4 17.3 9.5 16.8L21.5 11Z" />
    </svg>
  );
}

export function HeartIcon({ filled = false, size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  );
}

// Kartu produk (gaya sama dengan kartu di Home): data mentah dari /products, /wishlist, atau related_products
export default function StoreProductCard({ product, isWishlisted, onToggleWishlist, onQuickAdd, footer }) {
  const badge = BADGE_MAP[product.badge];
  const sizes = (product.variants || []).filter((v) => v.stock > 0).map((v) => v.size);
  const image = productImage(product);

  return (
    <div className="guest-prod-card">
      <div className="guest-prod-media">
        <Link to={`/product/${product.slug}`} className="st-card-link" aria-label={`View ${product.name}`} />
        {badge && <span className={`guest-prod-badge ${badge.className}`}>{badge.label}</span>}
        <button
          type="button"
          className={`guest-prod-wish-btn ${isWishlisted ? 'is-active' : ''}`}
          title={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          onClick={() => onToggleWishlist(product)}
        >
          <HeartIcon filled={isWishlisted} />
        </button>
        <TshirtSilhouette size={86} />
        {image && (
          <img
            className="st-card-img"
            src={image}
            alt={product.name}
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        )}
        {onQuickAdd && sizes.length > 0 && (
          <button type="button" className="st-quick-add" onClick={() => onQuickAdd(product)}>
            Quick Add
          </button>
        )}
      </div>
      <Link to={`/product/${product.slug}`} className="guest-prod-name st-card-name">{product.name}</Link>
      <div className="guest-prod-price">{formatRupiah(product.base_price)}</div>
      <div className="guest-prod-sizes">{sizes.length ? `Sizes: ${sizes.join(' · ')}` : 'Sold out'}</div>
      {footer}
    </div>
  );
}
