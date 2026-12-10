import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import '../../styles/admin-order-detail.css';
import { apiRequest, formatRupiah } from '../../services/api';
import { capitalize, formatAdminDateTime } from '../../services/admin';
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, productCode, productImage } from '../../services/store';

const ORDER_STATUS_OPTIONS = ['Pending', 'Processing', 'Completed', 'Cancelled'];
const FINAL_STATUSES = ['completed', 'cancelled']; // backend menolak perubahan dari status ini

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

export default function OrderDetail() {
  const { orderId } = useParams();

  const [raw, setRaw] = useState(null); // data GET /admin/orders/{id}
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const [selectedNextStatus, setSelectedNextStatus] = useState('Processing');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');
  const [statusError, setStatusError] = useState('');

  // GET /admin/orders/{id}
  const load = useCallback(async () => {
    const r = await apiRequest(`/admin/orders/${encodeURIComponent(orderId)}`, { auth: 'admin' });
    setLoading(false);
    if (!r.ok) {
      if (r.status === 404) setNotFound(true);
      else setLoadError(r.message);
      return null;
    }
    setRaw(r.data);
    return r.data;
  }, [orderId]);

  useEffect(() => {
    setLoading(true);
    setLoadError('');
    setNotFound(false);
    setStatusNotice('');
    setStatusError('');
    load().then((d) => {
      if (d) {
        setSelectedNextStatus(nextOption(d.status));
        setDropdownOpen(!FINAL_STATUSES.includes(d.status));
      }
    });
  }, [load]);

  // Bentuk tampilan dari data API
  const order = useMemo(() => {
    if (!raw) return null;
    const pay = raw.payment || null;
    const methodKey = pay?.payment_method || raw.payment_method;
    const histories = [...(raw.histories || [])].sort((x, y) => new Date(x.created_at) - new Date(y.created_at));
    const firstWith = (status) => histories.find((h) => h.status === status);
    const lastWith = (status) => [...histories].reverse().find((h) => h.status === status);
    return {
      dbId: raw.id,
      id: `#${raw.order_number}`,
      orderDate: formatAdminDateTime(raw.created_at),
      statusKey: raw.status,
      status: capitalize(raw.status),
      customer: {
        name: raw.name,
        email: raw.email,
        phone: raw.phone,
        address: [raw.address, [raw.city, raw.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', '),
        notes: raw.notes,
      },
      payment: {
        method: PAYMENT_METHOD_LABEL[methodKey] || methodKey || '-',
        statusKey: raw.payment_status,
        status: PAYMENT_STATUS_LABEL[raw.payment_status] || capitalize(raw.payment_status),
        transactionId: pay?.midtrans_transaction_id || '-',
        paidAt: pay?.paid_at ? formatAdminDateTime(pay.paid_at) : '-',
        paid: Boolean(pay?.paid_at) || raw.payment_status === 'paid',
      },
      items: (raw.items || []).map((i) => ({
        id: i.id,
        name: i.product_name,
        sku: `SKU ${productCode(i.variant?.sku, i.variant_size) || '-'}`,
        size: i.variant_size,
        qty: i.quantity,
        price: i.unit_price,
        image: productImage(i.product),
      })),
      subtotal: raw.subtotal,
      discount: raw.discount_amount,
      promoCode: raw.promo_code,
      shipping: raw.shipping_cost,
      total: raw.grand_total,
      steps: {
        processing: firstWith('processing') ? formatAdminDateTime(firstWith('processing').created_at) : null,
        completed: firstWith('completed') ? formatAdminDateTime(firstWith('completed').created_at) : null,
        cancelled: lastWith('cancelled')
          ? { at: formatAdminDateTime(lastWith('cancelled').created_at), note: lastWith('cancelled').note }
          : null,
      },
    };
  }, [raw]);

  function nextOption(currentStatus) {
    return ORDER_STATUS_OPTIONS.find((o) => o.toLowerCase() !== currentStatus) || 'Processing';
  }

  const handleUpdateStatus = async () => {
    if (updating || !order) return;
    setStatusNotice('');
    setStatusError('');
    if (selectedNextStatus === 'Cancelled' && !window.confirm(`Cancel order ${order.id}? The reserved stock will be returned and this cannot be undone.`)) {
      return;
    }
    setUpdating(true);
    // PATCH /admin/orders/{id}/status
    const r = await apiRequest(`/admin/orders/${order.dbId}/status`, {
      method: 'PATCH',
      auth: 'admin',
      body: { status: selectedNextStatus.toLowerCase() },
    });
    if (!r.ok) {
      setUpdating(false);
      setDropdownOpen(false);
      setStatusError(r.message);
      return;
    }
    const fresh = await load();
    setUpdating(false);
    setDropdownOpen(false);
    if (fresh) setSelectedNextStatus(nextOption(fresh.status));
    setStatusNotice(`Order ${order.id} status updated to ${selectedNextStatus}.`);
  };

  if (loading) {
    return <div className="odet-card" aria-busy="true" style={{ minHeight: 240 }}>Loading order…</div>;
  }
  if (notFound) {
    return (
      <div className="odet-card">
        <h3 className="odet-card-title">Order not found</h3>
        <p>This order does not exist or was removed.</p>
        <Link to="/admin/orders" className="odet-back-btn" style={{ marginTop: 12 }}><span>Back to Orders</span></Link>
      </div>
    );
  }
  if (loadError || !order) {
    return (
      <div className="odet-card" role="alert">
        <h3 className="odet-card-title">Unable to load this order</h3>
        <p>{loadError}</p>
        <button type="button" className="odet-update-btn" style={{ marginTop: 12, maxWidth: 160 }} onClick={() => { setLoading(true); setLoadError(''); load(); }}>Retry</button>
      </div>
    );
  }

  const isFinal = FINAL_STATUSES.includes(order.statusKey);
  const isProcessingDone = order.statusKey === 'processing' || order.statusKey === 'completed';
  const isCompletedDone = order.statusKey === 'completed';
  const isCancelled = order.statusKey === 'cancelled';
  const totalItems = order.items.reduce((sum, item) => sum + item.qty, 0);
  const statusOptions = ORDER_STATUS_OPTIONS.filter((o) => o.toLowerCase() !== order.statusKey);
  const unpaidWarning =
    order.payment.statusKey !== 'paid' && ['Processing', 'Completed'].includes(selectedNextStatus)
      ? 'This order has not been paid yet.'
      : '';

  return (
    <div>
      {/* Breadcrumb */}
      <nav className="odet-breadcrumb" aria-label="Breadcrumb">
        <Link to="/admin/orders">Orders</Link>
        <span className="odet-breadcrumb-sep" aria-hidden="true">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
            <path
              d="M6 3.5L10.5 8L6 12.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span className="odet-breadcrumb-current">{order.id}</span>
      </nav>

      {/* Header Row */}
      <div className="odet-header-row">
        <div className="odet-title-group">
          <h2 className="odet-title">Order {order.id}</h2>
          <span className={`status-badge status-${order.statusKey}`}>
            <span className="status-dot" />
            {order.status}
          </span>
        </div>

        <Link to="/admin/orders" className="odet-back-btn">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M10 12.5L5.5 8L10 3.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Back to Orders</span>
        </Link>
      </div>

      {statusNotice && (
        <div className="odet-toast" role="status">
          <span>{statusNotice}</span>
          <button
            type="button"
            className="odet-toast-close"
            aria-label="Dismiss notification"
            onClick={() => setStatusNotice('')}
          >
            &times;
          </button>
        </div>
      )}

      {/* Grid 2 Kolom */}
      <div className="odet-grid">
        {/* Kolom Kiri */}
        <div className="odet-col">
          {/* Card 1: Order Information */}
          <section className="odet-card">
            <h3 className="odet-card-title">Order Information</h3>
            <div className="odet-meta-grid-3">
              <div>
                <div className="odet-meta-label">Order ID</div>
                <div className="odet-meta-value">{order.id}</div>
              </div>
              <div>
                <div className="odet-meta-label">Order Date</div>
                <div className="odet-meta-value">{order.orderDate}</div>
              </div>
              <div>
                <div className="odet-meta-label">Current Status</div>
                <div>
                  <span className={`status-badge status-${order.statusKey}`}>
                    <span className="status-dot" />
                    {order.status}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Card 2: Customer Information */}
          <section className="odet-card">
            <h3 className="odet-card-title">Customer Information</h3>
            <div className="odet-meta-grid-3">
              <div>
                <div className="odet-meta-label">Customer Name</div>
                <div className="odet-meta-value">{order.customer.name}</div>
              </div>
              <div>
                <div className="odet-meta-label">Email</div>
                <div className="odet-meta-value">{order.customer.email}</div>
              </div>
              <div>
                <div className="odet-meta-label">Phone</div>
                <div className="odet-meta-value">{order.customer.phone}</div>
              </div>
            </div>

            <div className="odet-meta-block">
              <div className="odet-meta-label">Shipping Address</div>
              <div className="odet-meta-value">{order.customer.address}</div>
            </div>
            {order.customer.notes && (
              <div className="odet-meta-block">
                <div className="odet-meta-label">Notes</div>
                <div className="odet-meta-value">{order.customer.notes}</div>
              </div>
            )}
          </section>

          {/* Card 3: Payment Information */}
          <section className="odet-card">
            <h3 className="odet-card-title">Payment Information</h3>
            <div className="odet-meta-grid-4">
              <div>
                <div className="odet-meta-label">Payment Method</div>
                <div className="odet-meta-value">{order.payment.method}</div>
              </div>
              <div>
                <div className="odet-meta-label">Payment Status</div>
                <div>
                  <span className={`status-badge status-${order.payment.statusKey}`}>
                    <span className="status-dot" />
                    {order.payment.status}
                  </span>
                </div>
              </div>
              <div>
                <div className="odet-meta-label">Transaction ID</div>
                <div className="odet-meta-value">{order.payment.transactionId}</div>
              </div>
              <div>
                <div className="odet-meta-label">Paid At</div>
                <div className="odet-meta-value">{order.payment.paidAt}</div>
              </div>
            </div>
          </section>

          {/* Card 4: Ordered Products */}
          <section className="odet-card">
            <h3 className="odet-card-title">Ordered Products</h3>

            <div className="odet-items-table-wrap">
              <table className="odet-items-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Size</th>
                    <th>Qty</th>
                    <th>Price</th>
                    <th>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="odet-prod-cell">
                          <div className="odet-prod-thumb" aria-hidden="true" style={{ position: 'relative', overflow: 'hidden' }}>
                            <TshirtThumbIcon />
                            {item.image && (
                              <img src={item.image} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                            )}
                          </div>
                          <div>
                            <div className="odet-prod-name">{item.name}</div>
                            <div className="odet-prod-sku">{item.sku}</div>
                          </div>
                        </div>
                      </td>
                      <td>{item.size}</td>
                      <td>{item.qty}</td>
                      <td>{formatRupiah(item.price)}</td>
                      <td>{formatRupiah(item.price * item.qty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="odet-summary-box">
              <div className="odet-summary-row">
                <span>Total Items</span>
                <strong>{totalItems}</strong>
              </div>
              <div className="odet-summary-row">
                <span>Subtotal</span>
                <strong>{formatRupiah(order.subtotal)}</strong>
              </div>
              {order.discount > 0 && (
                <div className="odet-summary-row">
                  <span>Discount{order.promoCode ? ` (${order.promoCode})` : ''}</span>
                  <strong>&minus;{formatRupiah(order.discount)}</strong>
                </div>
              )}
              <div className="odet-summary-row">
                <span>Shipping</span>
                <strong>{order.shipping > 0 ? formatRupiah(order.shipping) : 'Included'}</strong>
              </div>
              <div className="odet-summary-total">
                <span>Total Price</span>
                <span>{formatRupiah(order.total)}</span>
              </div>
            </div>
          </section>
        </div>

        {/* Kolom Kanan: Status Management & Order Timeline */}
        <div className="odet-col">
          {/* Card 5: Status Management */}
          <section className="odet-card">
            <h3 className="odet-card-title">Status Management</h3>

            <div className="odet-status-current-row">
              <span>Current Status</span>
              <span className={`status-badge status-${order.statusKey}`}>
                <span className="status-dot" />
                {order.status}
              </span>
            </div>

            <label className="odet-update-label">Update to</label>

            <div className="odet-status-dropdown">
              <button
                type="button"
                className={`odet-status-trigger ${dropdownOpen ? 'open' : ''}`}
                aria-expanded={dropdownOpen}
                disabled={isFinal}
                onClick={() => setDropdownOpen((prev) => !prev)}
              >
                <span className={`status-badge status-${selectedNextStatus.toLowerCase()}`}>
                  <span className="status-dot" />
                  {selectedNextStatus}
                </span>

                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="var(--color-text-secondary)"
                  strokeWidth="2"
                  style={{
                    transform: dropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 0.15s ease',
                  }}
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {dropdownOpen && (
                <div className="odet-status-menu" role="listbox" aria-label="Select next order status">
                  {statusOptions.map((statusOption) => {
                    const isSelected = selectedNextStatus === statusOption;
                    return (
                      <button
                        key={statusOption}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        className={`odet-status-option ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedNextStatus(statusOption);
                          setDropdownOpen(false);
                        }}
                      >
                        <span className={`status-badge status-${statusOption.toLowerCase()}`}>
                          <span className="status-dot" />
                          {statusOption}
                        </span>

                        {isSelected && (
                          <svg
                            width="15"
                            height="15"
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="var(--color-royal-blue)"
                            strokeWidth="2"
                          >
                            <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {isFinal && (
              <p className="odet-meta-label" style={{ marginTop: 12 }}>
                {isCancelled ? 'Cancelled' : 'Completed'} orders can no longer be changed.
              </p>
            )}
            {!isFinal && unpaidWarning && (
              <p className="odet-meta-label" style={{ marginTop: 12, color: 'var(--color-warning)' }}>{unpaidWarning}</p>
            )}
            {!isFinal && selectedNextStatus === 'Cancelled' && (
              <p className="odet-meta-label" style={{ marginTop: 12 }}>Cancelling returns the reserved stock.</p>
            )}
            {statusError && (
              <p role="alert" style={{ marginTop: 12, fontSize: 13, color: 'var(--color-danger)' }}>{statusError}</p>
            )}

            <button
              type="button"
              className="odet-update-btn"
              disabled={updating || isFinal}
              onClick={handleUpdateStatus}
            >
              {updating ? 'Updating...' : 'Update Status'}
            </button>
          </section>

          {/* Card 6: Order Timeline */}
          <section className="odet-card">
            <h3 className="odet-card-title">Order Timeline</h3>

            <div className="odet-timeline">
              {/* Step 1: Order placed */}
              <div className="odet-timeline-step done">
                <span className="odet-step-circle done" aria-hidden="true">
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <div>
                  <div className="odet-step-title">Order placed</div>
                  <div className="odet-step-sub">{order.orderDate}</div>
                </div>
              </div>

              {/* Step 2: Payment received */}
              <div className={`odet-timeline-step ${order.payment.paid ? 'done' : ''}`}>
                <span className={`odet-step-circle ${order.payment.paid ? 'done' : 'pending'}`} aria-hidden="true">
                  {order.payment.paid && (
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4">
                      <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                <div>
                  <div className={`odet-step-title ${!order.payment.paid ? 'muted' : ''}`}>
                    {order.payment.paid ? 'Payment received' : 'Waiting for payment'}
                  </div>
                  <div className="odet-step-sub">
                    {order.payment.paid ? `${order.payment.paidAt} · ${order.payment.method}` : order.payment.status}
                  </div>
                </div>
              </div>

              {isCancelled ? (
                <div className="odet-timeline-step">
                  <span className="odet-step-circle cancelled" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4">
                      <path d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5" strokeLinecap="round" />
                    </svg>
                  </span>
                  <div>
                    <div className="odet-step-title">Order cancelled</div>
                    <div className="odet-step-sub">{order.steps.cancelled ? `${order.steps.cancelled.at}${order.steps.cancelled.note ? ` · ${order.steps.cancelled.note}` : ''}` : '—'}</div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Step 3: Processing */}
                  <div className={`odet-timeline-step ${isCompletedDone ? 'done' : ''}`}>
                    <span className={`odet-step-circle ${isProcessingDone ? 'done' : 'pending'}`} aria-hidden="true">
                      {isProcessingDone && (
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4">
                          <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                    <div>
                      <div className={`odet-step-title ${!isProcessingDone ? 'muted' : ''}`}>Processing</div>
                      <div className="odet-step-sub">
                        {order.steps.processing || '—'}
                      </div>
                    </div>
                  </div>

                  {/* Step 4: Completed */}
                  <div className="odet-timeline-step">
                    <span className={`odet-step-circle ${isCompletedDone ? 'done' : 'pending'}`} aria-hidden="true">
                      {isCompletedDone && (
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4">
                          <path d="M3.5 8.5L6.5 11.5L12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                    <div>
                      <div className={`odet-step-title ${!isCompletedDone ? 'muted' : ''}`}>Completed</div>
                      <div className="odet-step-sub">
                        {order.steps.completed || '—'}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}