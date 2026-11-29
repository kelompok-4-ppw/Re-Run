import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import Logo from './Logo';

export default function CustomerNavbar({ initialSearch = '' }) {
  const navigate = useNavigate();
  const menuRef = useRef(null);

  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [accountOpen, setAccountOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [wishlistCount, setWishlistCount] = useState(0);

  const storedUser = (() => {
    try {
      return JSON.parse(localStorage.getItem('rerun_customer_user') || 'null');
    } catch {
      return null;
    }
  })();

  const customerName = storedUser?.name || 'Alya Putri';
  const customerEmail = storedUser?.email || 'alya@email.com';

  useEffect(() => {
    const syncCounts = () => {
      try {
        const cart = JSON.parse(localStorage.getItem('rerun_customer_cart') || '[]');
        const totalQty = Array.isArray(cart)
          ? cart.reduce((sum, item) => sum + (Number(item.qty) || 1), 0)
          : 0;
        setCartCount(totalQty);

        const wishlist = JSON.parse(localStorage.getItem('rerun_customer_wishlist') || '[]');
        setWishlistCount(Array.isArray(wishlist) ? wishlist.length : 0);
      } catch {
        setCartCount(0);
        setWishlistCount(0);
      }
    };

    syncCounts();
    window.addEventListener('storage', syncCounts);
    window.addEventListener('rerun-store-updated', syncCounts);
    return () => {
      window.removeEventListener('storage', syncCounts);
      window.removeEventListener('rerun-store-updated', syncCounts);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed) {
      navigate(`/shop?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/shop');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('rerun_customer_token');
    localStorage.removeItem('rerun_customer_user');
    setAccountOpen(false);
    navigate('/');
  };

  return (
    <header>
      {/* Top Announcement Bar */}
      <div className="cust-announcement-bar">
        <span>Wear it again.</span>
        <span>Wear it better.</span>
      </div>

      {/* Main Customer Navbar */}
      <nav className="cust-navbar" aria-label="Customer navigation">
        <div className="cust-navbar-inner">
          <div className="cnav-left-cluster">
            <Link to="/home" className="cust-nav-brand">
              <Logo variant="dark" />
            </Link>

            <div className="cust-nav-links">
              <NavLink
                to="/home"
                className={({ isActive }) => `cust-nav-link ${isActive ? 'active' : ''}`}
              >
                Home
              </NavLink>
              <NavLink
                to="/shop"
                className={({ isActive }) => `cust-nav-link ${isActive ? 'active' : ''}`}
              >
                Shop
              </NavLink>
              <NavLink
                to="/about"
                className={({ isActive }) => `cust-nav-link ${isActive ? 'active' : ''}`}
              >
                About
              </NavLink>
            </div>
          </div>

          <div className="cnav-right-cluster">
            {/* Search Input */}
            <form className="cnav-search-form" onSubmit={handleSearchSubmit}>
              <span className="cnav-search-icon" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" strokeLinecap="round" />
                </svg>
              </span>
              <input
                type="search"
                className="cnav-search-input"
                placeholder="Search products..."
                aria-label="Search products"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </form>

            {/* Wishlist Button */}
            <Link
              to="/wishlist"
              className="cnav-icon-btn"
              title="Wishlist"
              aria-label="Wishlist"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
              {wishlistCount > 0 && <span className="cnav-dot-badge">{wishlistCount}</span>}
            </Link>

            {/* Profile Dropdown */}
            <div className="cnav-account-wrap" ref={menuRef}>
              <button
                type="button"
                className="cnav-icon-btn"
                title="Account"
                aria-label="Account menu"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((prev) => !prev)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </button>

              {accountOpen && (
                <div className="cnav-dropdown" role="menu">
                  <div className="cnav-dropdown-header">
                    <div className="cnav-dropdown-name">{customerName}</div>
                    <div className="cnav-dropdown-email">{customerEmail}</div>
                  </div>
                  <Link
                    to="/profile"
                    className="cnav-dropdown-item"
                    onClick={() => setAccountOpen(false)}
                  >
                    My Profile
                  </Link>
                  <Link
                    to="/orders"
                    className="cnav-dropdown-item"
                    onClick={() => setAccountOpen(false)}
                  >
                    My Orders
                  </Link>
                  <Link
                    to="/wishlist"
                    className="cnav-dropdown-item"
                    onClick={() => setAccountOpen(false)}
                  >
                    Saved Wishlist
                  </Link>
                  <button
                    type="button"
                    className="cnav-dropdown-item danger"
                    onClick={handleLogout}
                  >
                    Logout
                  </button>
                </div>
              )}
            </div>

            {/* Cart Pill Button */}
            <Link to="/cart" className="cnav-cart-pill">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <path d="M16 10a4 4 0 0 1-8 0" />
              </svg>
              <span>Cart</span>
              <span className="cnav-cart-count">{cartCount}</span>
            </Link>
          </div>
        </div>
      </nav>
    </header>
  );
}