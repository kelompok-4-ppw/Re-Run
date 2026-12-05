import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import CheckoutHeader from '../../components/CheckoutHeader';
import CheckoutSummary from '../../components/CheckoutSummary';
import CustomerFooter from '../../components/CustomerFooter';
import '../../styles/customer-landing.css';
import '../../styles/customer-store.css';
import { apiRequest, formatRupiah } from '../../services/api';
import { productImage } from '../../services/store';
import { BANK_GUIDES, clearCartAfterPaid, copyText, flowOf, formatCountdown, methodInfo } from '../../services/checkout';

const POLL_MS = 5000;
const EXPIRE_RETRIES = 3; // setelah timer 0, cek status beberapa kali sebelum menampilkan "expired"

export default function CustomerPayment() {
  const { orderNumber } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const first = location.state?.instruction; // payment_instruction dari POST /checkout (hanya untuk tampilan awal)

  const [data, setData] = useState(null); // data GET /payments/{n}/status
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState(null); // { ok, text }
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState('');
  const [openGuide, setOpenGuide] = useState(0);
  const finished = useRef(false);

  // GET /payments/{order_number}/status (sekaligus sinkron ke Midtrans)
  const fetchStatus = useCallback(async () => {
    const r = await apiRequest(`/payments/${encodeURIComponent(orderNumber)}/status`);
    if (finished.current) return r;
    if (!r.ok) {
      if (r.status === 404) setNotFound(true);
      return r;
    }
    const d = r.data;
    if (d.payment_status === 'paid') {
      finished.current = true;
      clearCartAfterPaid();
      navigate(`/order-success/${encodeURIComponent(orderNumber)}`, { replace: true });
    } else if (['expired', 'failed'].includes(d.payment_status) || d.status === 'cancelled') {
      finished.current = true;
      navigate(`/payment/${encodeURIComponent(orderNumber)}/expired`, { replace: true });
    } else if (d.payment_status === 'refunded') {
      finished.current = true;
      navigate(`/orders/${encodeURIComponent(orderNumber)}`, { replace: true });
    } else {
      setData(d);
      setError('');
    }
    return r;
  }, [orderNumber, navigate]);

  useEffect(() => {
    finished.current = false;
    let cancelled = false;
    fetchStatus().then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok && r.status !== 404) setError(r.message);
    });
    return () => { cancelled = true; finished.current = true; };
  }, [fetchStatus]);

  // Cek otomatis berkala ("This page updates automatically")
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) fetchStatus(); }, POLL_MS);
    return () => clearInterval(id);
  }, [fetchStatus]);

  // Timer hitung mundur
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const payment = data?.payment;
  const instruction = first && first.order_number === orderNumber ? first : null;
  const expiredAt = payment?.expired_at || instruction?.expired_at;
  const remaining = expiredAt ? new Date(expiredAt).getTime() - now : null;

  // Timer habis: tanya backend; bila belum berubah, coba lagi beberapa kali lalu tampilkan halaman expired
  const over = remaining !== null && remaining <= 0 && Boolean(data);
  useEffect(() => {
    if (!over) return undefined;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < EXPIRE_RETRIES && !cancelled && !finished.current; i += 1) {
        if (i > 0) await new Promise((res) => setTimeout(res, POLL_MS));
        if (cancelled || finished.current) return;
        await fetchStatus();
      }
      if (!cancelled && !finished.current) {
        finished.current = true;
        navigate(`/payment/${encodeURIComponent(orderNumber)}/expired`, { replace: true });
      }
    })();
    return () => { cancelled = true; };
  }, [over, fetchStatus, navigate, orderNumber]);

  const handleCheck = async () => {
    setChecking(true);
    setNote(null);
    const r = await fetchStatus();
    setChecking(false);
    if (finished.current) return;
    if (!r.ok) setNote({ ok: false, text: r.message });
    else setNote({ ok: true, text: 'Payment not received yet. Please complete the payment, then check again.' });
  };

  const handleCopy = async (key, text) => {
    if (await copyText(text)) {
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? '' : c)), 1800);
    }
  };

  const handleDownloadQr = async (url) => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `rerun-${orderNumber}-qr.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(href);
    } catch {
      window.open(url, '_blank', 'noopener');
    }
  };

  const methodId = payment?.payment_method || instruction?.payment_method || data?.order?.payment_method;
  const info = methodInfo(methodId);
  const flow = flowOf(methodId);
  const order = data?.order;
  const total = data?.grand_total ?? instruction?.gross_amount;
  const lines = (order?.items || []).map((i) => ({
    key: i.id, name: i.product_name, size: i.variant_size, qty: i.quantity, price: i.line_total, image: productImage(i.product),
  }));

  const vaNumber = payment?.va_number || instruction?.va_number;
  const billerCode = payment?.biller_code || instruction?.biller_code;
  const qrUrl = payment?.qr_url || instruction?.qr_url;
  const deeplink = payment?.deeplink_url || instruction?.deeplink_url;

  const CopyBtn = ({ k, text }) => (
    <button type="button" className="st-btn outline sm" onClick={() => handleCopy(k, text)}>{copied === k ? 'Copied' : 'Copy'}</button>
  );

  return (
    <div className="cust-page">
      <CheckoutHeader label="Secure payment" />

      <section className="st-band">
        <div className="cust-container st-band-inner">
          <div>
            <h1 className="st-band-title">Complete your payment</h1>
            <p className="st-band-sub">Order #{orderNumber} &middot; Please pay before the timer ends.</p>
          </div>
        </div>
      </section>

      <main className="st-main bg-muted">
        <div className="cust-container">
          {loading ? (
            <div className="st-skeleton" style={{ aspectRatio: '3 / 1' }} aria-busy="true" />
          ) : notFound ? (
            <div className="st-empty">
              <h3>Order not found</h3>
              <p>Please check the order number and try again.</p>
              <Link to="/shop" className="st-btn primary">Back to Shop</Link>
            </div>
          ) : !data ? (
            <div className="st-alert error" role="alert">
              {error || 'Unable to load your payment.'}
              <button type="button" onClick={() => { setLoading(true); setError(''); fetchStatus().then((r) => { setLoading(false); if (!r.ok && r.status !== 404) setError(r.message); }); }}>Retry</button>
            </div>
          ) : (
            <div className="st-co-layout">
              <section className="st-card st-co-card st-pay-card">
                <div className="st-pay-head">
                  <div className="st-pay-method">
                    <span className="st-co-badge">{info.badge}</span>
                    <strong>{info.name}</strong>
                  </div>
                  {remaining !== null && (
                    <span className={`st-pay-timer${remaining <= 0 ? ' over' : ''}`} role="timer" aria-live="off">
                      Pay within {formatCountdown(remaining)}
                    </span>
                  )}
                </div>

                <div className="st-pay-total">
                  <span>Total payment</span>
                  <strong>{formatRupiah(total)}</strong>
                </div>

                {flow === 'qris' && (
                  <div className="st-pay-body">
                    <QrBlock url={qrUrl} onDownload={handleDownloadQr} />
                    <h3 className="st-pay-sub">How to pay with QRIS</h3>
                    <ol className="st-pay-steps">
                      <li>Open your e-wallet or mobile banking app and choose Scan / Pay.</li>
                      <li>Scan the QR code on this page and check the amount.</li>
                      <li>Confirm payment. This page updates automatically.</li>
                    </ol>
                  </div>
                )}

                {flow === 'va' && (
                  <div className="st-pay-body">
                    {billerCode && (
                      <div className="st-pay-copy">
                        <div><span>Company code (biller)</span><strong>{billerCode}</strong></div>
                        <CopyBtn k="biller" text={billerCode} />
                      </div>
                    )}
                    <div className="st-pay-copy">
                      <div><span>{methodId === 'va_mandiri' ? 'Mandiri bill key' : `${info.badge} Virtual Account number`}</span><strong className="big">{vaNumber || '-'}</strong></div>
                      {vaNumber && <CopyBtn k="va" text={vaNumber} />}
                    </div>
                    <div className="st-pay-copy">
                      <div><span>Exact amount to transfer</span><strong>{formatRupiah(total)}</strong></div>
                      <CopyBtn k="amount" text={Math.round(Number(total) || 0)} />
                    </div>
                    <div className="st-pay-guides">
                      {(BANK_GUIDES[methodId] || []).map((g, i) => (
                        <div key={g.title} className={`st-pay-guide${openGuide === i ? ' open' : ''}`}>
                          <button type="button" aria-expanded={openGuide === i} onClick={() => setOpenGuide(openGuide === i ? -1 : i)}>
                            {g.title}<span aria-hidden="true">{openGuide === i ? '−' : '+'}</span>
                          </button>
                          {openGuide === i && <p>{g.text}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {flow === 'ewallet' && (
                  <div className="st-pay-body">
                    <div className="st-pay-approve">
                      <h3>Approve the payment in {info.name}</h3>
                      <p>Tap the button below to open {info.name} on your phone, check the amount, and confirm with your PIN.</p>
                      {deeplink ? (
                        <a className="st-btn primary" href={deeplink} target="_blank" rel="noopener noreferrer">Open {info.name}</a>
                      ) : (
                        <p className="st-pay-muted">The app link is not available. Please use the QR code below or choose another method.</p>
                      )}
                    </div>
                    {qrUrl && (
                      <>
                        <h3 className="st-pay-sub">Or pay with the QR code</h3>
                        <QrBlock url={qrUrl} onDownload={handleDownloadQr} small />
                        <ol className="st-pay-steps">
                          <li>Open {info.name} and choose Scan.</li>
                          <li>Scan the QR code on this page and check the amount.</li>
                          <li>Confirm payment. This page updates automatically.</li>
                        </ol>
                      </>
                    )}
                  </div>
                )}

                <div className="st-pay-foot">
                  <div className="st-pay-wait">
                    <span className="st-pay-dot" aria-hidden="true" />
                    <div>
                      <strong>Waiting for payment&hellip;</strong>
                      <small>This page updates automatically once your payment is received.</small>
                    </div>
                  </div>
                  <button type="button" className="st-btn outline" disabled={checking} onClick={handleCheck}>
                    {checking ? 'Checking...' : 'Check Payment Status'}
                  </button>
                </div>
                {note && <div className={`st-alert ${note.ok ? 'info' : 'error'}`} role={note.ok ? 'status' : 'alert'} style={{ marginTop: 14, marginBottom: 0 }}>{note.text}</div>}
                {error && <div className="st-alert error" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>{error}</div>}
              </section>

              <aside>
                <CheckoutSummary
                  lines={lines}
                  subtotal={order?.subtotal ?? total}
                  discount={Number(order?.discount_amount) || 0}
                  promoCode={order?.promo_code}
                  total={total}
                />
                <Link to="/checkout" className="st-btn outline block" style={{ marginTop: 14 }}>&lsaquo; Change payment method</Link>
                <p className="st-pay-help">Need help with your payment? Contact <a href="mailto:hello@rerun.id">hello@rerun.id</a>.</p>
              </aside>
            </div>
          )}
        </div>
      </main>

      <CustomerFooter />
    </div>
  );
}

function QrBlock({ url, onDownload, small = false }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return <p className="st-pay-muted">The QR code could not be loaded. Use Check Payment Status, or go back and choose another method.</p>;
  }
  return (
    <div className="st-pay-qr-wrap">
      <div className={`st-pay-qr${small ? ' small' : ''}`}>
        <img src={url} alt="Payment QR code" onError={() => setFailed(true)} />
      </div>
      {!small && <p className="st-pay-qr-note">Scan with any e-wallet or mobile banking app</p>}
      <button type="button" className="st-btn outline sm" onClick={() => onDownload(url)}>Download QR</button>
    </div>
  );
}
