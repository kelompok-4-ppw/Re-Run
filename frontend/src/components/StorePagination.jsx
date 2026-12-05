// Paginasi ringkas (1 2 3 … 8) berdasarkan `meta` dari paginatedResponse backend
function pageList(current, last) {
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
  const set = new Set([1, 2, last, current - 1, current, current + 1]);
  if (current <= 3) [3].forEach((n) => set.add(n));
  const nums = [...set].filter((n) => n >= 1 && n <= last).sort((a, b) => a - b);
  const out = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push('gap' + n);
    out.push(n);
  });
  return out;
}

export default function StorePagination({ meta, onChange }) {
  if (!meta || meta.last_page <= 1) return null;
  return (
    <nav className="st-pagination" aria-label="Pagination">
      <button type="button" className="st-page-btn" aria-label="Previous page" disabled={meta.current_page <= 1} onClick={() => onChange(meta.current_page - 1)}>
        &lsaquo;
      </button>
      {pageList(meta.current_page, meta.last_page).map((n) =>
        typeof n === 'string' ? (
          <span key={n} className="st-page-gap" aria-hidden="true">&hellip;</span>
        ) : (
          <button
            key={n}
            type="button"
            className={`st-page-btn ${n === meta.current_page ? 'active' : ''}`}
            aria-current={n === meta.current_page ? 'page' : undefined}
            onClick={() => onChange(n)}
          >
            {n}
          </button>
        )
      )}
      <button type="button" className="st-page-btn" aria-label="Next page" disabled={meta.current_page >= meta.last_page} onClick={() => onChange(meta.current_page + 1)}>
        &rsaquo;
      </button>
    </nav>
  );
}
