import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import '../../styles/admin-orders.css';
import { apiRequest, formatRupiah } from '../../services/api';
import { capitalize, daysAgoParam, formatAdminDate, formatNumber } from '../../services/admin';

const PER_PAGE = 8; // sesuai Figma: "Showing 1–8 of ..."

const STATUS_TABS = [
  { key: 'All', label: 'All', api: 'all' },
  { key: 'Pending', label: 'Pending', api: 'pending' },
  { key: 'Processing', label: 'Processing', api: 'processing' },
  { key: 'Completed', label: 'Completed', api: 'completed' },
  { key: 'Cancelled', label: 'Cancelled', api: 'cancelled' },
];

const STATUS_OPTIONS = ['All', 'Pending', 'Processing', 'Completed', 'Cancelled'];
const DATE_OPTIONS = ['Last 30 days', 'Last 10 days', 'Last 7 days', 'All time'];
const DATE_DAYS = { 'Last 30 days': 30, 'Last 10 days': 10, 'Last 7 days': 7 };
const SORT_OPTIONS = ['Newest', 'Oldest', 'Total: High to Low', 'Total: Low to High'];
const SORT_API = { Newest: 'latest', Oldest: 'oldest', 'Total: High to Low': 'total_desc', 'Total: Low to High': 'total_asc' };

// Nomor halaman yang ditampilkan: 1 2 3 ... terakhir
function pageList(current, last) {
  if (last <= 5) return Array.from({ length: last }, (_, i) => i + 1);
  const set = new Set([1, 2, 3, last, current - 1, current, current + 1].filter((n) => n >= 1 && n <= last));
  const sorted = [...set].sort((a, b) => a - b);
  const out = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push('dots');
    out.push(n);
  });
  return out;
}

export default function Orders() {
  const outletContext = useOutletContext();
  const topbarSearch = outletContext?.searchQuery || '';

  const [orders, setOrders] = useState([]);
  const [meta, setMeta] = useState(null); // { total, last_page, from, to, status_counts }
  const [statusCounts, setStatusCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [localSearch, setLocalSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [selectedDate, setSelectedDate] = useState('Last 30 days');
  const [selectedSort, setSelectedSort] = useState('Newest');
  const [openDropdown, setOpenDropdown] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);

  const filterBarRef = useRef(null);
  const requestId = useRef(0);

  const effectiveQuery = (localSearch || topbarSearch).trim();

  // Tunda pencarian agar tidak memanggil API di setiap ketukan
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(effectiveQuery), 350);
    return () => clearTimeout(t);
  }, [effectiveQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch]);

  // GET /admin/orders (filter, urutan, dan halaman diproses backend)
  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    const tab = STATUS_TABS.find((t) => t.key === selectedStatus);
    const r = await apiRequest('/admin/orders', {
      auth: 'admin',
      params: {
        status: tab?.api,
        search: debouncedSearch,
        date_from: DATE_DAYS[selectedDate] ? daysAgoParam(DATE_DAYS[selectedDate]) : undefined,
        sort: SORT_API[selectedSort],
        per_page: PER_PAGE,
        page: currentPage,
      },
    });
    if (id !== requestId.current) return; // abaikan respons lama
    setLoading(false);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setOrders(r.data || []);
    setMeta(r.meta || null);
    if (r.meta?.status_counts) setStatusCounts(r.meta.status_counts);
  }, [selectedStatus, selectedDate, selectedSort, debouncedSearch, currentPage]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (filterBarRef.current && !filterBarRef.current.contains(e.target)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const totalPages = meta?.last_page || 1;
  const total = meta?.total ?? 0;

  const handleSelectStatus = (statusKey) => {
    setSelectedStatus(statusKey);
    setCurrentPage(1);
    setOpenDropdown(null);
  };

  return (
    <div>
      {/* Header Bar Atas */}
      <div className="ord-page-header">
        <h2 className="ord-header-title">Order Management</h2>
        <p className="ord-header-sub">Track, review, and update customer orders.</p>
      </div>

      {/* Card Utama */}
      <div className="ord-card">
        {/* Status Tabs */}
        <div className="ord-tabs-bar" role="tablist" aria-label="Order Status Tabs">
          {STATUS_TABS.map((tab) => {
            const isActive = selectedStatus === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`ord-tab-btn ${isActive ? 'active' : ''}`}
                onClick={() => handleSelectStatus(tab.key)}
              >
                <span>{tab.label}</span>
                <span className="ord-tab-badge">{statusCounts ? formatNumber(statusCounts[tab.api]) : '–'}</span>
              </button>
            );
          })}
        </div>

        {/* Toolbar Pencarian & 3 Pill Filter */}
        <div className="ord-toolbar" ref={filterBarRef}>
          <div className="ord-search-wrap">
            <span className="ord-search-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="text"
              className="ord-search-input"
              placeholder="Search order ID or customer..."
              value={localSearch}
              onChange={(e) => {
                setLocalSearch(e.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className="ord-filters-group">
            {/* Filter Status */}
            <div className="ord-dropdown">
              <button
                type="button"
                className="ord-filter-pill"
                onClick={() => setOpenDropdown(openDropdown === 'status' ? null : 'status')}
              >
                <span>Status:</span>
                <strong>{selectedStatus}</strong>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {openDropdown === 'status' && (
                <div className="ord-dropdown-menu" role="menu">
                  {STATUS_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`ord-dropdown-option ${selectedStatus === option ? 'selected' : ''}`}
                      onClick={() => handleSelectStatus(option)}
                    >
                      <span>{option}</span>
                      {selectedStatus === option && <span>&#10003;</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Filter Date */}
            <div className="ord-dropdown">
              <button
                type="button"
                className="ord-filter-pill"
                onClick={() => setOpenDropdown(openDropdown === 'date' ? null : 'date')}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span>Date:</span>
                <strong>{selectedDate}</strong>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {openDropdown === 'date' && (
                <div className="ord-dropdown-menu" role="menu">
                  {DATE_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`ord-dropdown-option ${selectedDate === option ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedDate(option);
                        setOpenDropdown(null);
                        setCurrentPage(1);
                      }}
                    >
                      <span>{option}</span>
                      {selectedDate === option && <span>&#10003;</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Filter Sort */}
            <div className="ord-dropdown">
              <button
                type="button"
                className="ord-filter-pill"
                onClick={() => setOpenDropdown(openDropdown === 'sort' ? null : 'sort')}
              >
                <span>Sort:</span>
                <strong>{selectedSort}</strong>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {openDropdown === 'sort' && (
                <div className="ord-dropdown-menu" role="menu">
                  {SORT_OPTIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`ord-dropdown-option ${selectedSort === option ? 'selected' : ''}`}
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

        {/* Tabel Daftar Pesanan */}
        <div className="ord-table-wrap">
          <table className="ord-table">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Customer</th>
                <th>Date</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && orders.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-secondary)' }}>Loading orders…</td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '32px', color: 'var(--color-danger)' }} role="alert">
                    {error}{' '}
                    <button type="button" className="ord-view-btn" onClick={load}>Retry</button>
                  </td>
                </tr>
              ) : orders.length > 0 ? (
                orders.map((order) => (
                  <tr key={order.id} style={loading ? { opacity: 0.55 } : undefined}>
                    <td className="ord-id-text">#{order.order_number}</td>
                    <td>{order.name}</td>
                    <td>{formatAdminDate(order.created_at)}</td>
                    <td>{order.items_count ?? (order.items || []).length}</td>
                    <td className="ord-total-text">{formatRupiah(order.grand_total)}</td>
                    <td>
                      <span className={`status-badge status-${order.status}`}>
                        <span className="status-dot" />
                        {capitalize(order.status)}
                      </span>
                    </td>
                    <td>
                      <Link
                        to={`/admin/orders/${order.id}`}
                        className="ord-view-btn"
                        aria-label={`View order #${order.order_number}`}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                        <span>View</span>
                      </Link>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '32px', color: 'var(--color-text-secondary)' }}>
                    No orders match your current search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Pagination */}
        <div className="ord-pagination-bar">
          <div className="ord-showing-text">
            {total === 0
              ? 'Showing 0 orders'
              : `Showing ${formatNumber(meta?.from ?? 1)}–${formatNumber(meta?.to ?? orders.length)} of ${formatNumber(total)} orders`}
          </div>

          <div className="ord-page-controls" aria-label="Orders Pagination">
            <button
              type="button"
              className="ord-page-btn"
              aria-label="Previous page"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              &lsaquo;
            </button>

            {pageList(currentPage, totalPages).map((n, i) =>
              n === 'dots' ? (
                <span key={`dots-${i}`} className="ord-page-btn dots" aria-hidden="true">...</span>
              ) : (
                <button
                  key={n}
                  type="button"
                  className={`ord-page-btn ${currentPage === n ? 'active' : ''}`}
                  aria-current={currentPage === n ? 'page' : undefined}
                  onClick={() => setCurrentPage(n)}
                >
                  {n}
                </button>
              )
            )}

            <button
              type="button"
              className="ord-page-btn"
              aria-label="Next page"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            >
              &rsaquo;
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}