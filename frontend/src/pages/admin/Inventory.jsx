import { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import '../../styles/admin-inventory.css';

import { apiRequest, fetchCategories } from '../../services/api';
import { productCode } from '../../services/store';

const PER_PAGE = 8;
const STATUS_OPTIONS = ['All', 'In Stock', 'Low Stock', 'Out of Stock'];
const STATUS_PARAM = { 'In Stock': 'in_stock', 'Low Stock': 'low_stock', 'Out of Stock': 'out_of_stock' };

// Status mengikuti aturan backend: stok <= 0 habis, stok <= low_stock_threshold menipis.
function getVariantStatus(stock, threshold = 5) {
  if (stock <= 0) return { label: 'Out of Stock', className: 'status-out-of-stock' };
  if (stock <= threshold) return { label: 'Low Stock', className: 'status-low-stock' };
  return { label: 'In Stock', className: 'status-in-stock' };
}

// Bentuk respons GET /admin/inventory (data.variants[]) -> bentuk baris tabel
function toRow(v) {
  return {
    id: v.id,
    name: v.product?.name || '-',
    sku: productCode(v.sku, v.size),
    category: v.product?.category?.name || '-',
    size: v.size,
    stock: v.stock,
    threshold: v.low_stock_threshold ?? 5,
  };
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

function LayersIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polygon points="12 2 2 7 12 12 22 7 12 2" strokeLinejoin="round" />
      <polyline points="2 17 12 22 22 17" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="2 12 12 17 22 12" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function AlertCircleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <line x1="12" y1="8" x2="12" y2="12" strokeLinecap="round" />
      <circle cx="12" cy="16" r="0.8" fill="currentColor" />
    </svg>
  );
}

export default function Inventory() {
  const outletContext = useOutletContext();
  const topbarSearch = outletContext?.searchQuery || '';

  const [variants, setVariants] = useState([]);
  const [summary, setSummary] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [localSearch, setLocalSearch] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [openDropdown, setOpenDropdown] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);

  const [editingRowId, setEditingRowId] = useState(null);
  const [draftStock, setDraftStock] = useState(0);
  const [savingRow, setSavingRow] = useState(false);

  // Modal Quick Update Stock dari tombol header kanan atas
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [modalVariantId, setModalVariantId] = useState(null);
  const [modalStockValue, setModalStockValue] = useState(0);

  const filterBarRef = useRef(null);

  const effectiveQuery = (localSearch || topbarSearch).trim();

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(effectiveQuery);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [effectiveQuery]);

  useEffect(() => {
    fetchCategories().then(setCategories);
  }, []);

  // GET /admin/inventory (search & status diproses server; kategori difilter di sini
  // karena endpoint inventori tidak menerima parameter kategori)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    apiRequest('/admin/inventory', {
      auth: 'admin',
      params: { search: debouncedQuery, status: STATUS_PARAM[selectedStatus] },
    }).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        setVariants([]);
        setSummary(null);
        setLoadError(r.message);
        return;
      }
      setVariants((r.data?.variants || []).map(toRow));
      setSummary(r.data?.summary || null);
    });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, selectedStatus, reloadKey]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (filterBarRef.current && !filterBarRef.current.contains(e.target)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // PATCH /admin/inventory/{variantId}; mengembalikan true jika berhasil
  const persistStockChange = async (variantId, nextQuantity) => {
    const sanitized = Math.max(0, Math.min(9999, Number.isNaN(nextQuantity) ? 0 : nextQuantity));
    setActionError('');
    setSavingRow(true);
    const r = await apiRequest(`/admin/inventory/${variantId}`, {
      method: 'PATCH',
      auth: 'admin',
      body: { stock: sanitized },
    });
    setSavingRow(false);
    if (!r.ok) {
      setActionError(r.message);
      return false;
    }
    setReloadKey((k) => k + 1);
    return true;
  };

  const handleStartEditRow = (row) => {
    setActionError('');
    setEditingRowId(row.id);
    setDraftStock(row.stock);
  };

  const handleSaveRow = async (rowId) => {
    if (savingRow) return;
    const ok = await persistStockChange(rowId, draftStock);
    if (ok) setEditingRowId(null);
  };

  const handleOpenBulkModal = () => {
    const defaultItem = variants[0];
    if (defaultItem) {
      setModalVariantId(defaultItem.id);
      setModalStockValue(defaultItem.stock);
    }
    setActionError('');
    setBulkModalOpen(true);
  };

  const handleConfirmBulkModal = async (e) => {
    e.preventDefault();
    if (modalVariantId === null || savingRow) return;
    const ok = await persistStockChange(Number(modalVariantId), Number(modalStockValue));
    if (ok) setBulkModalOpen(false);
  };

  const categoryOptions = ['All', ...categories.map((c) => c.name)];
  const filteredVariants = variants.filter(
    (item) => selectedCategory === 'All' || item.category === selectedCategory
  );
  const totalPages = Math.max(1, Math.ceil(filteredVariants.length / PER_PAGE));
  const pageStart = (currentPage - 1) * PER_PAGE;
  const pagedVariants = filteredVariants.slice(pageStart, pageStart + PER_PAGE);

  const fmt = (n) => (n === undefined || n === null ? '-' : Number(n).toLocaleString('id-ID'));
  const totalStockDisplay = fmt(summary?.total_stock);
  const lowStockDisplay = fmt(summary?.low_stock);
  const outOfStockDisplay = fmt(summary?.out_of_stock);

  return (
    <div>
      {/* Header Bar Atas */}
      <div className="inv-page-header">
        <div>
          <h2 className="inv-header-title">Inventory Management</h2>
          <p className="inv-header-sub">Monitor stock levels and update quantities by size.</p>
        </div>

        <button type="button" className="inv-primary-btn" onClick={handleOpenBulkModal}>
          <LayersIcon />
          <span>Update Stock</span>
        </button>
      </div>

      {/* 3 Kartu KPI */}
      <div className="inv-kpi-grid">
        <div className="inv-kpi-card">
          <div className="inv-kpi-top">
            <span className="inv-kpi-label">Total Stock</span>
            <span className="inv-kpi-icon blue" aria-hidden="true">
              <LayersIcon />
            </span>
          </div>
          <div className="inv-kpi-value">{totalStockDisplay} pcs</div>
          <div className="inv-kpi-sub">across {fmt(summary?.total_variants)} variants</div>
        </div>

        <div className="inv-kpi-card">
          <div className="inv-kpi-top">
            <span className="inv-kpi-label">Low Stock</span>
            <span className="inv-kpi-icon amber" aria-hidden="true">
              <AlertCircleIcon />
            </span>
          </div>
          <div className="inv-kpi-value">{lowStockDisplay} items</div>
          <div className="inv-kpi-sub">at or below threshold</div>
        </div>

        <div className="inv-kpi-card">
          <div className="inv-kpi-top">
            <span className="inv-kpi-label">Out of Stock</span>
            <span className="inv-kpi-icon red" aria-hidden="true">
              <AlertCircleIcon />
            </span>
          </div>
          <div className="inv-kpi-value">{outOfStockDisplay} items</div>
          <div className="inv-kpi-sub">need restock</div>
        </div>
      </div>

      {/* Card Tabel Inventory */}
      <div className="inv-card">
        {/* Toolbar Pencarian & 2 Dropdown Pill */}
        <div className="inv-toolbar" ref={filterBarRef}>
          <div className="inv-search-wrap">
            <span className="inv-search-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="text"
              className="inv-search-input"
              placeholder="Search product or size..."
              value={localSearch}
              onChange={(e) => {
                setLocalSearch(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className="inv-filters-group">
            {/* Filter Category */}
            <div className="inv-dropdown">
              <button
                type="button"
                className="inv-filter-pill"
                onClick={() => setOpenDropdown(openDropdown === 'category' ? null : 'category')}
              >
                <span>Category:</span>
                <strong>{selectedCategory}</strong>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {openDropdown === 'category' && (
                <div className="inv-dropdown-menu" role="menu">
                  {categoryOptions.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`inv-dropdown-option ${selectedCategory === option ? 'selected' : ''}`}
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

            {/* Filter Status */}
            <div className="inv-dropdown">
              <button
                type="button"
                className="inv-filter-pill"
                onClick={() => setOpenDropdown(openDropdown === 'status' ? null : 'status')}
              >
                <span>Status:</span>
                <strong>{selectedStatus}</strong>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {openDropdown === 'status' && (
                <div className="inv-dropdown-menu" role="menu">
                  {STATUS_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`inv-dropdown-option ${selectedStatus === option ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedStatus(option);
                        setOpenDropdown(null);
                        setCurrentPage(1);
                      }}
                    >
                      <span>{option}</span>
                      {selectedStatus === option && <span>&#10003;</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {actionError && (
          <div role="alert" style={{ color: '#B91C1C', padding: '10px 20px', fontSize: '13.5px' }}>
            {actionError}
          </div>
        )}

        {/* Tabel Varian Stok */}
        <div className="inv-table-wrap">
          <table className="inv-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>Size</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-secondary)' }}>
                    Loading inventory...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px', color: '#B91C1C' }} role="alert">
                    {loadError}{' '}
                    <button type="button" className="inv-modal-cancel" onClick={() => setReloadKey((k) => k + 1)}>
                      Retry
                    </button>
                  </td>
                </tr>
              ) : pagedVariants.length > 0 ? (
                pagedVariants.map((row) => {
                  const isEditing = editingRowId === row.id;
                  const activeQty = isEditing ? draftStock : row.stock;
                  const statusInfo = getVariantStatus(activeQty, row.threshold);

                  return (
                    <tr key={row.id} className={isEditing ? 'inv-row-editing' : ''}>
                      <td>
                        <div className="inv-info-cell">
                          <div className="inv-thumb" aria-hidden="true">
                            <TshirtThumbIcon />
                          </div>
                          <div>
                            <div className="inv-name">{row.name}</div>
                            <div className="inv-sku">{row.sku}</div>
                          </div>
                        </div>
                      </td>
                      <td>{row.category}</td>
                      <td>{row.size}</td>
                      <td>
                        {isEditing ? (
                          <div className="inv-inline-stepper">
                            <button
                              type="button"
                              className="inv-stepper-btn"
                              aria-label={`Decrease ${row.name} size ${row.size} stock`}
                              disabled={draftStock <= 0}
                              onClick={() => setDraftStock((q) => Math.max(0, q - 1))}
                            >
                              &minus;
                            </button>
                            <input
                              type="text"
                              inputMode="numeric"
                              className="inv-stepper-input"
                              aria-label={`${row.name} size ${row.size} quantity`}
                              value={draftStock}
                              onChange={(e) => {
                                const parsed = parseInt(e.target.value.replace(/\D/g, ''), 10);
                                setDraftStock(Number.isNaN(parsed) ? 0 : Math.min(9999, parsed));
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveRow(row.id);
                                } else if (e.key === 'Escape') {
                                  setEditingRowId(null);
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="inv-stepper-btn"
                              aria-label={`Increase ${row.name} size ${row.size} stock`}
                              onClick={() => setDraftStock((q) => Math.min(9999, q + 1))}
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <span className="inv-stock-text">{row.stock} pcs</span>
                        )}
                      </td>
                      <td>
                        <span className={`status-badge ${statusInfo.className}`}>
                          <span className="status-dot" />
                          {statusInfo.label}
                        </span>
                      </td>
                      <td>
                        {isEditing ? (
                          <button
                            type="button"
                            className="inv-save-btn"
                            onClick={() => handleSaveRow(row.id)}
                          >
                            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2">
                              <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                            <span>Save</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="inv-update-btn"
                            onClick={() => handleStartEditRow(row)}
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                            </svg>
                            <span>Update</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-secondary)' }}>
                    No inventory variants match your current search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Pagination */}
        <div className="inv-pagination-bar">
          <div className="inv-showing-text">
            {filteredVariants.length === 0
              ? 'Showing 0 variants'
              : `Showing ${pageStart + 1}–${Math.min(pageStart + PER_PAGE, filteredVariants.length)} of ${filteredVariants.length} variants`}
          </div>

          <div className="inv-page-controls" aria-label="Inventory Pagination">
            <button
              type="button"
              className="inv-page-btn"
              aria-label="Previous page"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              &lsaquo;
            </button>

            <button
              type="button"
              className={`inv-page-btn ${currentPage === 1 ? 'active' : ''}`}
              onClick={() => setCurrentPage(1)}
            >
              1
            </button>

            {totalPages >= 2 && (
              <button
                type="button"
                className={`inv-page-btn ${currentPage === 2 ? 'active' : ''}`}
                onClick={() => setCurrentPage(2)}
              >
                2
              </button>
            )}

            {totalPages >= 3 && (
              <button
                type="button"
                className={`inv-page-btn ${currentPage === 3 ? 'active' : ''}`}
                onClick={() => setCurrentPage(3)}
              >
                3
              </button>
            )}

            {totalPages > 4 && (
              <span className="inv-page-btn dots" aria-hidden="true">
                ...
              </span>
            )}

            {totalPages > 3 && (
              <button
                type="button"
                className={`inv-page-btn ${currentPage === totalPages ? 'active' : ''}`}
                onClick={() => setCurrentPage(totalPages)}
              >
                {totalPages}
              </button>
            )}

            <button
              type="button"
              className="inv-page-btn"
              aria-label="Next page"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            >
              &rsaquo;
            </button>
          </div>
        </div>
      </div>

      {/* Modal Update Stock Cepat dari Tombol Header */}
      {bulkModalOpen && (
        <div className="inv-modal-backdrop" onClick={() => setBulkModalOpen(false)}>
          <div className="inv-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="inv-modal-title">Update Stock</h3>
            <p className="inv-modal-sub">Select a product size variant and set its available stock quantity.</p>

            {actionError && (
              <p role="alert" style={{ color: '#B91C1C', fontSize: '13px', margin: '0 0 12px' }}>{actionError}</p>
            )}
            <form onSubmit={handleConfirmBulkModal}>
              <div className="inv-modal-field">
                <label htmlFor="modal-variant-select" className="inv-modal-label">
                  Product &amp; Size
                </label>
                <select
                  id="modal-variant-select"
                  className="inv-modal-select"
                  value={modalVariantId ?? ''}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    setModalVariantId(nextId);
                    const found = variants.find((v) => v.id === nextId);
                    if (found) setModalStockValue(found.stock);
                  }}
                >
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.sku}) — Size {v.size}
                    </option>
                  ))}
                </select>
              </div>

              <div className="inv-modal-field" style={{ marginBottom: 0 }}>
                <label htmlFor="modal-stock-input" className="inv-modal-label">
                  New Stock Quantity (pcs)
                </label>
                <input
                  id="modal-stock-input"
                  type="number"
                  min="0"
                  max="9999"
                  className="inv-modal-input"
                  value={modalStockValue}
                  onChange={(e) => setModalStockValue(Math.max(0, Number(e.target.value)))}
                />
              </div>

              <div className="inv-modal-actions">
                <button type="button" className="inv-modal-cancel" onClick={() => setBulkModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="inv-primary-btn" style={{ height: '38px' }} disabled={savingRow || modalVariantId === null}>
                  Save Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}