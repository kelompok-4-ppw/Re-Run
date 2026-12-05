import { useState, useEffect, useRef } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import DeleteProductModal from '../../components/DeleteProductModal';
import '../../styles/admin-products.css';

import { apiRequest, fetchCategories } from '../../services/api';
import { productCode } from '../../services/store';

const PER_PAGE = 8;
const STOCK_OPTIONS = ['All', 'In Stock', 'Low Stock', 'Out of Stock'];
const STOCK_PARAM = { 'In Stock': 'in_stock', 'Low Stock': 'low_stock', 'Out of Stock': 'out_of_stock' };
const STATUS_LABEL = { in_stock: 'In Stock', low_stock: 'Low Stock', out_of_stock: 'Out of Stock' };
const SORT_OPTIONS = ['Newest', 'Price: Low to High', 'Price: High to Low', 'Name: A-Z'];
const SORT_PARAM = {
  Newest: 'latest',
  'Price: Low to High': 'price_asc',
  'Price: High to Low': 'price_desc',
  'Name: A-Z': 'name_asc',
};

// Bentuk respons GET /admin/products -> bentuk baris tabel
function toRow(p) {
  return {
    id: p.id,
    name: p.name,
    sku: (() => { const v = p.variants?.find((x) => x.sku); return v ? productCode(v.sku, v.size) : '-'; })(),
    category: p.category?.name || '-',
    price: p.base_price,
    stock: p.total_stock ?? 0,
    status: STATUS_LABEL[p.stock_status] || 'Out of Stock',
  };
}

function formatRupiah(amount) {
  return `Rp ${Number(amount).toLocaleString('id-ID')}`;
}

function getStatusClass(status) {
  if (status === 'In Stock') return 'status-in-stock';
  if (status === 'Low Stock') return 'status-low-stock';
  return 'status-out-of-stock';
}

function TshirtThumbIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path
        d="M8.5 4.5C9.3 5.7 10.6 6.3 12 6.3C13.4 6.3 14.7 5.7 15.5 4.5L20 6.8L18.3 10.8L16 9.8V19.2C16 19.64 15.64 20 15.2 20H8.8C8.36 20 8 19.64 8 19.2V9.8L5.7 10.8L4 6.8L8.5 4.5Z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Products() {
  const outletContext = useOutletContext();
  const topbarSearch = outletContext?.searchQuery || '';

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [meta, setMeta] = useState(null);
  const [availableCount, setAvailableCount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [localSearch, setLocalSearch] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedStock, setSelectedStock] = useState('All');
  const [selectedSort, setSelectedSort] = useState('Newest');
  const [openDropdown, setOpenDropdown] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);

  const [previewProduct, setPreviewProduct] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const filterBarRef = useRef(null);

  const effectiveQuery = (localSearch || topbarSearch).trim();

  // Debounce pencarian agar tidak memanggil API di setiap ketikan
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(effectiveQuery);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [effectiveQuery]);

  // Daftar kategori dari GET /categories
  useEffect(() => {
    fetchCategories().then(setCategories);
  }, []);

  // Daftar produk dari GET /admin/products (filter, sort, dan halaman diproses server)
  useEffect(() => {
    let cancelled = false;
    const categorySlug = categories.find((c) => c.name === selectedCategory)?.slug;
    setLoading(true);
    setLoadError('');
    apiRequest('/admin/products', {
      auth: 'admin',
      params: {
        search: debouncedQuery,
        category: selectedCategory === 'All' ? '' : categorySlug,
        stock_status: STOCK_PARAM[selectedStock],
        sort: SORT_PARAM[selectedSort],
        per_page: PER_PAGE,
        page: currentPage,
      },
    }).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        setProducts([]);
        setMeta(null);
        setLoadError(r.message);
        return;
      }
      setProducts((r.data || []).map(toRow));
      setMeta(r.meta || null);
    });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, selectedCategory, selectedStock, selectedSort, currentPage, categories, reloadKey]);

  // Jumlah produk tersedia = total produk - produk yang stok semua variannya habis
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiRequest('/admin/products', { auth: 'admin', params: { per_page: 1 } }),
      apiRequest('/admin/products', { auth: 'admin', params: { per_page: 1, stock_status: 'out_of_stock' } }),
    ]).then(([all, out]) => {
      if (cancelled) return;
      setAvailableCount(all.ok && out.ok ? (all.meta?.total ?? 0) - (out.meta?.total ?? 0) : null);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (filterBarRef.current && !filterBarRef.current.contains(e.target)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const categoryOptions = ['All', ...categories.map((c) => c.name)];
  const filteredProducts = products;
  const totalProducts = meta?.total ?? 0;
  const totalPages = Math.max(1, meta?.last_page ?? 1);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    setDeleteError('');

    const r = await apiRequest(`/admin/products/${deleteTarget.id}`, { method: 'DELETE', auth: 'admin' });
    setIsDeleting(false);

    if (!r.ok) {
      setDeleteError(r.message);
      return;
    }
    setDeleteTarget(null);
    if (products.length === 1 && currentPage > 1) setCurrentPage((p) => p - 1);
    setReloadKey((k) => k + 1);
  };

  return (
    <div>
      {/* Header Bar Atas */}
      <div className="prod-page-header">
        <div>
          <h2 className="prod-header-title">Product Management</h2>
          <p className="prod-header-sub">
            {loading && !meta ? 'Loading products...' : `${totalProducts} products${availableCount !== null ? ` · ${availableCount} available` : ''}`}
          </p>
        </div>

        <Link to="/admin/products/create" className="prod-add-btn">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
            <line x1="12" y1="5" x2="12" y2="19" strokeLinecap="round" />
            <line x1="5" y1="12" x2="19" y2="12" strokeLinecap="round" />
          </svg>
          <span>Add Product</span>
        </Link>
      </div>

      {/* Card Tabel Produk */}
      <div className="prod-card">
        {/* Toolbar Pencarian & 3 Dropdown Pill */}
        <div className="prod-toolbar" ref={filterBarRef}>
          <div className="prod-search-wrap">
            <span className="prod-search-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="text"
              className="prod-search-input"
              placeholder="Search product name..."
              value={localSearch}
              onChange={(e) => {
                setLocalSearch(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className="prod-filters-group">
            {/* Filter Category */}
            <div className="prod-dropdown">
              <button
                type="button"
                className="prod-filter-pill"
                onClick={() => setOpenDropdown(openDropdown === 'category' ? null : 'category')}
              >
                <span>Category:</span>
                <strong>{selectedCategory}</strong>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {openDropdown === 'category' && (
                <div className="prod-dropdown-menu" role="menu">
                  {categoryOptions.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`prod-dropdown-option ${selectedCategory === option ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedCategory(option);
                        setOpenDropdown(null);
                        setCurrentPage(1);
                      }}
                    >
                      <span>{option}</span>
                      {selectedCategory === option && <span>&#10003;</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Filter Stock */}
            <div className="prod-dropdown">
              <button
                type="button"
                className="prod-filter-pill"
                onClick={() => setOpenDropdown(openDropdown === 'stock' ? null : 'stock')}
              >
                <span>Stock:</span>
                <strong>{selectedStock}</strong>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {openDropdown === 'stock' && (
                <div className="prod-dropdown-menu" role="menu">
                  {STOCK_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`prod-dropdown-option ${selectedStock === option ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedStock(option);
                        setOpenDropdown(null);
                        setCurrentPage(1);
                      }}
                    >
                      <span>{option}</span>
                      {selectedStock === option && <span>&#10003;</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Filter Sort */}
            <div className="prod-dropdown">
              <button
                type="button"
                className="prod-filter-pill"
                onClick={() => setOpenDropdown(openDropdown === 'sort' ? null : 'sort')}
              >
                <span>Sort:</span>
                <strong>{selectedSort}</strong>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {openDropdown === 'sort' && (
                <div className="prod-dropdown-menu" role="menu">
                  {SORT_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`prod-dropdown-option ${selectedSort === option ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedSort(option);
                        setOpenDropdown(null);
                        setCurrentPage(1);
                      }}
                    >
                      <span>{option}</span>
                      {selectedSort === option && <span>&#10003;</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {deleteError && (
          <div role="alert" style={{ color: '#B91C1C', padding: '10px 20px', fontSize: '13.5px' }}>
            {deleteError}
          </div>
        )}

        {/* Tabel Daftar Produk */}
        <div className="prod-table-wrap">
          <table className="prod-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-secondary)' }}>
                    Loading products...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px', color: '#B91C1C' }} role="alert">
                    {loadError}{' '}
                    <button type="button" className="prod-modal-cancel" onClick={() => setReloadKey((k) => k + 1)}>
                      Retry
                    </button>
                  </td>
                </tr>
              ) : filteredProducts.length > 0 ? (
                filteredProducts.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <div className="prod-info-cell">
                        <div className="prod-thumb" aria-hidden="true">
                          <TshirtThumbIcon />
                        </div>
                        <div>
                          <div className="prod-name">{product.name}</div>
                          <div className="prod-sku">{product.sku}</div>
                        </div>
                      </div>
                    </td>
                    <td>{product.category}</td>
                    <td className="prod-price">{formatRupiah(product.price)}</td>
                    <td className="prod-stock">{product.stock}</td>
                    <td>
                      <span className={`status-badge ${getStatusClass(product.status)}`}>
                        <span className="status-dot" />
                        {product.status}
                      </span>
                    </td>
                    <td>
                      <div className="prod-actions-group">
                        {/* View */}
                        <button
                          type="button"
                          className="prod-action-btn"
                          title="View product"
                          aria-label={`View ${product.name}`}
                          onClick={() => setPreviewProduct(product)}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </button>

                        {/* Edit */}
                        <Link
                          to={`/admin/products/edit/${product.id}`}
                          className="prod-action-btn"
                          title="Edit product"
                          aria-label={`Edit ${product.name}`}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                        </Link>

                        {/* Delete */}
                        <button
                          type="button"
                          className="prod-action-btn delete"
                          title="Delete product"
                          aria-label={`Delete ${product.name}`}
                          onClick={() => setDeleteTarget(product)}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            <line x1="10" y1="11" x2="10" y2="17" />
                            <line x1="14" y1="11" x2="14" y2="17" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-secondary)' }}>
                    No products match your current search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Pagination */}
        <div className="prod-pagination-bar">
          <div className="prod-showing-text">
            {!meta || !meta.total
              ? 'Showing 0 products'
              : `Showing ${meta.from}–${meta.to} of ${meta.total} products`}
          </div>

          <div className="prod-page-controls" aria-label="Pagination">
            <button
              type="button"
              className="prod-page-btn"
              aria-label="Previous page"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              &lsaquo;
            </button>

            <button
              type="button"
              className={`prod-page-btn ${currentPage === 1 ? 'active' : ''}`}
              onClick={() => setCurrentPage(1)}
            >
              1
            </button>

            {totalPages >= 2 && (
              <button
                type="button"
                className={`prod-page-btn ${currentPage === 2 ? 'active' : ''}`}
                onClick={() => setCurrentPage(2)}
              >
                2
              </button>
            )}

            {totalPages >= 3 && (
              <button
                type="button"
                className={`prod-page-btn ${currentPage === 3 ? 'active' : ''}`}
                onClick={() => setCurrentPage(3)}
              >
                3
              </button>
            )}

            {totalPages > 4 && (
              <span className="prod-page-btn dots" aria-hidden="true">
                ...
              </span>
            )}

            {totalPages > 3 && (
              <button
                type="button"
                className={`prod-page-btn ${currentPage === totalPages ? 'active' : ''}`}
                onClick={() => setCurrentPage(totalPages)}
              >
                {totalPages}
              </button>
            )}

            <button
              type="button"
              className="prod-page-btn"
              aria-label="Next page"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            >
              &rsaquo;
            </button>
          </div>
        </div>
      </div>

      {/* Modal Quick View Produk */}
      {previewProduct && (
        <div className="prod-modal-backdrop" onClick={() => setPreviewProduct(null)}>
          <div className="prod-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="prod-modal-title">{previewProduct.name}</h3>
            <p className="prod-modal-desc" style={{ marginBottom: '12px' }}>
              {previewProduct.sku} &middot; Category: <strong>{previewProduct.category}</strong>
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13.5px', marginBottom: '20px' }}>
              <span>
                Price: <strong>{formatRupiah(previewProduct.price)}</strong>
              </span>
              <span>
                Stock: <strong>{previewProduct.stock} pcs</strong>
              </span>
            </div>
            <div className="prod-modal-actions">
              <button type="button" className="prod-modal-cancel" onClick={() => setPreviewProduct(null)}>
                Close
              </button>
              <Link
                to={`/admin/products/edit/${previewProduct.id}`}
                className="prod-add-btn"
                style={{ height: '38px' }}
              >
                Edit Product
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Produk */}
      <DeleteProductModal
        product={deleteTarget}
        isDeleting={isDeleting}
        onCancel={() => { setDeleteTarget(null); setDeleteError(''); }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}