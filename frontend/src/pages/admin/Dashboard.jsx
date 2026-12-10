import { useState, useEffect, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { apiRequest, formatRupiah } from '../../services/api';
import { capitalize, formatAdminDate, formatNumber } from '../../services/admin';

// Persentase dari backend: 8.2 -> "+8,2%", -3 -> "-3%"
function formatPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const abs = Math.abs(n).toLocaleString('id-ID', { maximumFractionDigits: 1 });
  return `${n < 0 ? '-' : '+'}${abs}%`;
}

export default function Dashboard() {
  const outletContext = useOutletContext();
  const searchQuery = (outletContext?.searchQuery || '').toLowerCase();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // GET /admin/dashboard
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const r = await apiRequest('/admin/dashboard', { auth: 'admin' });
    setLoading(false);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setData(r.data);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const summary = data?.summary || {};
  const newThisMonth = summary.new_products_this_month;
  const inStockPct = summary.in_stock_variants_percentage;
  const weekChange = formatPercent(summary.orders_change_vs_last_week_percentage);

  const recentOrders = (data?.recent_orders || []).filter(
    (o) =>
      !searchQuery ||
      String(o.order_number).toLowerCase().includes(searchQuery) ||
      String(o.name || '').toLowerCase().includes(searchQuery) ||
      String(o.status || '').toLowerCase().includes(searchQuery)
  );

  const variantRow = (v) => ({ key: v.id, name: `${v.product?.name ?? 'Product'} (${v.size})`, qty: `${v.stock} pcs` });
  const matches = (item) => !searchQuery || item.name.toLowerCase().includes(searchQuery);
  const lowStock = (data?.low_stock_variants || []).map(variantRow).filter(matches);
  const outOfStock = (data?.out_of_stock_variants || []).map(variantRow).filter(matches);

  const dash = loading ? '…' : '-';

  return (
    <div>
      {error && (
        <div className="dash-card" role="alert" style={{ marginBottom: 20, color: 'var(--color-danger)', display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'space-between' }}>
          <span>{error}</span>
          <button type="button" className="dash-qa-btn dash-qa-outline" onClick={load}>Retry</button>
        </div>
      )}

      {/* 4 Kartu Ringkasan */}
      <section className="dash-stats-grid" aria-label="Store Summary Statistics">
        <div className="dash-stat-card">
          <div className="dash-stat-top">
            <span className="dash-stat-label">Total Products</span>
            <span className="dash-stat-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                <line x1="12" y1="22.08" x2="12" y2="12" />
              </svg>
            </span>
          </div>
          <div className="dash-stat-value">{data ? formatNumber(summary.total_products) : dash}</div>
          {data && newThisMonth !== undefined && <div className="dash-stat-sub positive">+{formatNumber(newThisMonth)} this month</div>}
        </div>

        <div className="dash-stat-card">
          <div className="dash-stat-top">
            <span className="dash-stat-label">Available Products</span>
            <span className="dash-stat-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
          </div>
          <div className="dash-stat-value">{data ? formatNumber(summary.available_products) : dash}</div>
          {data && inStockPct !== undefined && (
            <div className="dash-stat-sub positive">{Number(inStockPct).toLocaleString('id-ID', { maximumFractionDigits: 1 })}% in stock</div>
          )}
        </div>

        <div className="dash-stat-card">
          <div className="dash-stat-top">
            <span className="dash-stat-label">Total Orders</span>
            <span className="dash-stat-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <rect x="5" y="4" width="14" height="17" rx="2" />
                <path d="M9 4V2h6v2" />
                <line x1="9" y1="10" x2="15" y2="10" />
                <line x1="9" y1="14" x2="15" y2="14" />
                <line x1="9" y1="18" x2="12" y2="18" />
              </svg>
            </span>
          </div>
          <div className="dash-stat-value">{data ? formatNumber(summary.total_orders) : dash}</div>
          {data && weekChange && (
            <div className={`dash-stat-sub ${Number(summary.orders_change_vs_last_week_percentage) < 0 ? 'warning' : 'positive'}`}>{weekChange} vs last week</div>
          )}
        </div>

        <div className="dash-stat-card">
          <div className="dash-stat-top">
            <span className="dash-stat-label">Pending Orders</span>
            <span className="dash-stat-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <circle cx="12" cy="12" r="9" />
                <polyline points="12 7 12 12 15 14" />
              </svg>
            </span>
          </div>
          <div className="dash-stat-value">{data ? formatNumber(summary.pending_orders) : dash}</div>
          {data && Number(summary.pending_orders) > 0 && <div className="dash-stat-sub warning">Needs attention</div>}
        </div>
      </section>

      {/* Quick Actions */}
      <section className="dash-card dash-quick-card">
        <h2 className="dash-section-title">Quick Actions</h2>
        <div className="dash-quick-grid">
          <Link to="/admin/products/create" className="dash-qa-btn dash-qa-primary">
            Add Product
          </Link>
          <Link to="/admin/orders" className="dash-qa-btn dash-qa-secondary">
            Manage Orders
          </Link>
          <Link to="/admin/inventory" className="dash-qa-btn dash-qa-outline">
            Update Inventory
          </Link>
        </div>
      </section>

      {/* Recent Orders & Inventory Overview */}
      <section className="dash-bottom-grid">
        <div className="dash-card">
          <div className="dash-card-header">
            <h2 className="dash-section-title">Recent Orders</h2>
            <Link to="/admin/orders" className="dash-view-all">
              View all
            </Link>
          </div>

          <div className="dash-table-wrap">
            <table className="dash-orders-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {loading && !data ? (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', color: 'var(--color-text-secondary)', padding: '24px' }}>Loading orders…</td>
                  </tr>
                ) : recentOrders.length > 0 ? (
                  recentOrders.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <Link to={`/admin/orders/${order.id}`} className="dash-order-id">
                          #{order.order_number}
                        </Link>
                      </td>
                      <td>{order.name}</td>
                      <td>{formatAdminDate(order.created_at)}</td>
                      <td>{formatRupiah(order.grand_total)}</td>
                      <td>
                        <span className={`status-badge status-${order.status}`}>
                          <span className="status-dot" />
                          {capitalize(order.status)}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', color: 'var(--color-text-secondary)', padding: '24px' }}>
                      {data && (data.recent_orders || []).length === 0 ? 'No orders yet.' : 'No matching orders found.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="dash-card">
          <h2 className="dash-section-title">Inventory Overview</h2>

          <div className="inv-group">
            <div className="inv-group-header">
              <span className="inv-group-title">Low Stock Products</span>
              <span className="status-badge status-low-stock">
                <span className="status-dot" />
                Low Stock
              </span>
            </div>
            <div className="inv-item-list">
              {lowStock.map((item) => (
                <div key={item.key} className="inv-item-row">
                  <span className="inv-item-name">{item.name}</span>
                  <span className="inv-item-qty">{item.qty}</span>
                </div>
              ))}
              {data && lowStock.length === 0 && <div className="inv-item-row"><span className="inv-item-name" style={{ color: 'var(--color-text-secondary)' }}>No low stock items.</span></div>}
            </div>
          </div>

          <div className="inv-group">
            <div className="inv-group-header">
              <span className="inv-group-title">Out of Stock Products</span>
              <span className="status-badge status-out-of-stock">
                <span className="status-dot" />
                Out of Stock
              </span>
            </div>
            <div className="inv-item-list">
              {outOfStock.map((item) => (
                <div key={item.key} className="inv-item-row">
                  <span className="inv-item-name">{item.name}</span>
                  <span className="inv-item-qty">{item.qty}</span>
                </div>
              ))}
              {data && outOfStock.length === 0 && <div className="inv-item-row"><span className="inv-item-name" style={{ color: 'var(--color-text-secondary)' }}>Nothing is out of stock.</span></div>}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
