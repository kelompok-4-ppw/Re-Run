import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import '../../styles/admin-product-form.css';
import { apiRequest, fetchCategories, resolveImageUrl } from '../../services/api';

// 'All Size' dipakai produk seed; ukuran lain dari server ikut ditampilkan agar varian tidak terhapus saat disimpan
const BASE_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'All Size'];
function getStockStatus(qty) {
  if (qty <= 0) return { label: 'Out of Stock', className: 'status-out-of-stock' };
  if (qty <= 3) return { label: 'Low Stock', className: 'status-low-stock' };
  return { label: 'In Stock', className: 'status-in-stock' };
}

function TshirtOutline({ size = 84 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25">
      <path
        d="M8.5 4.5C9.3 5.7 10.6 6.3 12 6.3C13.4 6.3 14.7 5.7 15.5 4.5L20 6.8L18.3 10.8L16 9.8V19.2C16 19.64 15.64 20 15.2 20H8.8C8.36 20 8 19.64 8 19.2V9.8L5.7 10.8L4 6.8L8.5 4.5Z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function EditProduct() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState([]);
  const [price, setPrice] = useState('');
  const [sizes, setSizes] = useState(BASE_SIZES);
  const [variants, setVariants] = useState(Object.fromEntries(BASE_SIZES.map((size) => [size, 0])));
  // Varian yang sudah ada di server (size -> id), agar update mencocokkan varian yang sama
  const [existingVariantIds, setExistingVariantIds] = useState({});

  // 3 slot gambar galeri: 'existing' (dari server), 'uploaded' (file baru), 'empty'
  const [gallerySlots, setGallerySlots] = useState([
    { id: 0, type: 'empty', url: null, file: null, imageId: null },
    { id: 1, type: 'empty', url: null, file: null, imageId: null },
    { id: 2, type: 'empty', url: null, file: null, imageId: null },
  ]);
  const [activeSlotIndex, setActiveSlotIndex] = useState(0);
  const [removedImageIds, setRemovedImageIds] = useState([]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchCategories().then(setCategories);
  }, []);

  // GET /admin/products/{id}
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiRequest(`/admin/products/${id}`, { auth: 'admin' }).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (!r.ok) {
        setErrorMsg(r.status === 404 ? 'Product not found.' : r.message);
        return;
      }
      const prod = r.data;
      setName(prod.name || '');
      setDescription(prod.description || '');
      setCategory(prod.category_id ? String(prod.category_id) : '');
      setPrice(String(prod.base_price ?? ''));

      const sizeList = [...BASE_SIZES, ...(prod.variants || []).map((v) => v.size).filter((sz) => !BASE_SIZES.includes(sz))];
      const stockBySize = Object.fromEntries(sizeList.map((size) => [size, 0]));
      setSizes(sizeList);
      const idBySize = {};
      (prod.variants || []).forEach((v) => {
        stockBySize[v.size] = v.stock;
        idBySize[v.size] = v.id;
      });
      setVariants(stockBySize);
      setExistingVariantIds(idBySize);

      const slots = [0, 1, 2].map((n) => {
        const img = (prod.images || [])[n];
        return img
          ? { id: n, type: 'existing', url: resolveImageUrl(img.image_url || img.image_path), file: null, imageId: img.id }
          : { id: n, type: 'empty', url: null, file: null, imageId: null };
      });
      setGallerySlots(slots);
      setActiveSlotIndex(0);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const handlePriceChange = (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, '');
    setPrice(digitsOnly);
    if (errorMsg) setErrorMsg('');
  };

  const formattedPrice = price ? Number(price).toLocaleString('id-ID') : '';

  const updateVariantStock = (size, nextVal) => {
    const sanitized = Math.max(0, Math.min(9999, Number.isNaN(nextVal) ? 0 : nextVal));
    setVariants((prev) => ({ ...prev, [size]: sanitized }));
  };

  const activeSlot = gallerySlots[activeSlotIndex];

  const handleRemoveActiveImage = () => {
    const slot = gallerySlots[activeSlotIndex];
    if (slot?.imageId) setRemovedImageIds((prev) => [...prev, slot.imageId]);
    setGallerySlots((prev) => {
      const updated = prev.map((item, idx) =>
        idx === activeSlotIndex ? { ...item, type: 'empty', url: null, file: null, imageId: null } : item
      );
      const nextFilledIndex = updated.findIndex((s) => s.type !== 'empty');
      if (nextFilledIndex !== -1) {
        setActiveSlotIndex(nextFilledIndex);
      }
      return updated;
    });
  };

  const handleUploadToSlot = (file) => {
    if (!file) return;
    setErrorMsg('');

    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg'];
    if (!allowedTypes.includes(file.type)) {
      setErrorMsg('Invalid file format. Please upload a PNG or JPG image.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Image size exceeds the 5 MB limit.');
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    const replaced = gallerySlots[activeSlotIndex];
    if (replaced?.imageId) setRemovedImageIds((prev) => [...prev, replaced.imageId]);
    setGallerySlots((prev) =>
      prev.map((slot, idx) =>
        idx === activeSlotIndex ? { ...slot, type: 'uploaded', url: previewUrl, file, imageId: null } : slot
      )
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!name.trim()) {
      setErrorMsg('Please enter the product name.');
      return;
    }
    if (!category) {
      setErrorMsg('Please select a product category.');
      return;
    }
    if (!price || Number(price) <= 0) {
      setErrorMsg('Please enter a valid product price.');
      return;
    }

    // Varian dikirim bila stok > 0 atau varian itu sudah ada di server (agar tidak terhapus tak sengaja)
    const variantPayload = sizes.filter((size) => variants[size] > 0 || existingVariantIds[size]).map((size) => ({
      ...(existingVariantIds[size] ? { id: existingVariantIds[size] } : {}),
      size,
      stock: variants[size],
    }));
    if (variantPayload.length === 0) {
      setErrorMsg('Please set the stock of at least one size.');
      return;
    }

    setSaving(true);

    // Hapus gambar yang dibuang/diganti lebih dulu: DELETE /admin/products/images/{imageId}
    for (const imageId of removedImageIds) {
      const del = await apiRequest(`/admin/products/images/${imageId}`, { method: 'DELETE', auth: 'admin' });
      if (!del.ok && del.status !== 404) {
        setSaving(false);
        setErrorMsg(del.message);
        return;
      }
    }
    setRemovedImageIds([]);

    const formData = new FormData();
    formData.append('_method', 'PUT');
    formData.append('name', name.trim());
    formData.append('description', description.trim());
    formData.append('category_id', category);
    formData.append('base_price', price);
    formData.append('variants', JSON.stringify(variantPayload));
    gallerySlots.forEach((slot) => {
      if (slot.file) formData.append('images[]', slot.file);
    });

    const r = await apiRequest(`/admin/products/${id}`, { method: 'POST', auth: 'admin', body: formData });
    setSaving(false);
    if (r.ok) {
      navigate('/admin/products');
      return;
    }
    setErrorMsg(r.message);
  };

  return (
    <div>
      {/* Breadcrumb & Judul Halaman */}
      <nav className="add-prod-breadcrumb" aria-label="Breadcrumb">
        <Link to="/admin/products">Products</Link>
        <span className="add-prod-breadcrumb-sep" aria-hidden="true">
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
        <span className="add-prod-breadcrumb-current">Edit Product</span>
      </nav>

      <h2 className="add-prod-heading">Edit Product</h2>

      {errorMsg && (
        <div className="add-prod-alert" role="alert">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" style={{ flexShrink: 0 }}>
            <circle cx="10" cy="10" r="8.25" stroke="#B91C1C" strokeWidth="1.5" />
            <path d="M10 6.2V10.5" stroke="#B91C1C" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="10" cy="13.5" r="0.9" fill="#B91C1C" />
          </svg>
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="add-prod-grid" noValidate>
        {/* Kolom Kiri: Product Information & Product Variant */}
        <div className="add-prod-col">
          {/* Card 1: Product Information */}
          <section className="form-card">
            <h3 className="form-card-title">Product Information</h3>

            <div className="form-group">
              <label htmlFor="edit-product-name" className="form-label">
                Product Name
              </label>
              <input
                id="edit-product-name"
                type="text"
                className="form-control"
                placeholder="e.g. AeroFit Running Tee"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
              />
            </div>

            <div className="form-group">
              <label htmlFor="edit-product-description" className="form-label">
                Description
              </label>
              <textarea
                id="edit-product-description"
                className="form-textarea"
                placeholder="Describe the fabric, fit, and condition of this piece..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="form-row-2">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="edit-product-category" className="form-label">
                  Category
                </label>
                <div className="form-select-wrap">
                  <select
                    id="edit-product-category"
                    className="form-control form-select"
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                  <span className="form-select-arrow" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </span>
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="edit-product-price" className="form-label">
                  Price
                </label>
                <div className="price-input-wrap">
                  <span className="price-prefix">Rp</span>
                  <input
                    id="edit-product-price"
                    type="text"
                    inputMode="numeric"
                    className="form-control price-input"
                    placeholder="0"
                    value={formattedPrice}
                    onChange={handlePriceChange}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Card 2: Product Variant */}
          <section className="form-card">
            <h3 className="form-card-title no-margin">Product Variant</h3>
            <p className="form-card-subtitle">Set available sizes and the stock for each size.</p>

            <div className="variant-table-box">
              <table className="variant-table">
                <thead>
                  <tr>
                    <th style={{ width: '110px' }}>Size</th>
                    <th>Stock</th>
                    <th style={{ width: '160px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sizes.map((size) => {
                    const qty = variants[size] ?? 0;
                    const statusObj = getStockStatus(qty);
                    return (
                      <tr key={size}>
                        <td>
                          <span className="size-badge">{size}</span>
                        </td>
                        <td>
                          <div className="stock-stepper">
                            <div className="stock-stepper-controls">
                              <button
                                type="button"
                                className="stepper-btn"
                                aria-label={`Decrease ${size} stock`}
                                disabled={qty <= 0}
                                onClick={() => updateVariantStock(size, qty - 1)}
                              >
                                &minus;
                              </button>
                              <input
                                type="text"
                                inputMode="numeric"
                                className="stepper-value-input"
                                aria-label={`${size} stock quantity`}
                                value={qty}
                                onChange={(e) => {
                                  const num = parseInt(e.target.value.replace(/\D/g, ''), 10);
                                  updateVariantStock(size, Number.isNaN(num) ? 0 : num);
                                }}
                              />
                              <button
                                type="button"
                                className="stepper-btn"
                                aria-label={`Increase ${size} stock`}
                                onClick={() => updateVariantStock(size, qty + 1)}
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`status-badge ${statusObj.className}`}>
                            <span className="status-dot" />
                            {statusObj.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Kolom Kanan: Product Image Gallery & Tombol Save Changes */}
        <div className="add-prod-col">
          {/* Card 3: Product Image */}
          <section className="form-card">
            <h3 className="form-card-title">Product Image</h3>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg"
              style={{ display: 'none' }}
              onChange={(e) => handleUploadToSlot(e.target.files?.[0])}
            />

            {activeSlot && activeSlot.type !== 'empty' ? (
              <div className="edit-main-image-box">
                <button
                  type="button"
                  className="edit-remove-img-btn"
                  onClick={handleRemoveActiveImage}
                >
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M4 4L12 12M12 4L4 12" strokeLinecap="round" />
                  </svg>
                  <span>Remove Image</span>
                </button>

                {activeSlot.url ? (
                  <img src={activeSlot.url} alt={`${name} preview`} />
                ) : (
                  <TshirtOutline size={92} />
                )}
              </div>
            ) : (
              <div
                className="upload-dropzone"
                style={{ padding: '44px 20px' }}
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
              >
                <div className="upload-icon-circle" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" strokeLinecap="round" strokeLinejoin="round" />
                    <polyline points="17 8 12 3 7 8" strokeLinecap="round" strokeLinejoin="round" />
                    <line x1="12" y1="3" x2="12" y2="15" strokeLinecap="round" />
                  </svg>
                </div>
                <div className="upload-title">Upload Image</div>
                <p className="upload-hint">Click to add image to slot {activeSlotIndex + 1}. PNG or JPG, max 5 MB.</p>
              </div>
            )}

            {/* 3 Thumbnail Preview */}
            <div className="edit-thumb-grid">
              {gallerySlots.map((slot, idx) => {
                const isActive = idx === activeSlotIndex;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    aria-label={`Product image slot ${idx + 1}`}
                    className={`edit-thumb-btn ${isActive ? 'active' : ''} ${
                      slot.type === 'empty' ? 'empty' : ''
                    }`}
                    onClick={() => {
                      setActiveSlotIndex(idx);
                      if (slot.type === 'empty') {
                        fileInputRef.current?.click();
                      }
                    }}
                  >
                    {slot.type === 'empty' ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <line x1="12" y1="5" x2="12" y2="19" strokeLinecap="round" />
                        <line x1="5" y1="12" x2="19" y2="12" strokeLinecap="round" />
                      </svg>
                    ) : slot.url ? (
                      <img src={slot.url} alt={`Thumbnail ${idx + 1}`} />
                    ) : (
                      <TshirtOutline size={30} />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Card 4: Tombol Save Changes & Cancel */}
          <div className="form-actions-card">
            <button type="submit" className="btn-save-product" disabled={saving || loading}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
            <Link to="/admin/products" className="btn-cancel-product">
              Cancel
            </Link>
          </div>
        </div>
      </form>
    </div>
  );
}