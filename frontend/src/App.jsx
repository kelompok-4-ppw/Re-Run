import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import LandingGuest from './pages/customer/LandingGuest';
import CustomerRegister from './pages/customer/CustomerRegister';
import CustomerLogin from './pages/customer/CustomerLogin';
import CustomerForgotPassword from './pages/customer/CustomerForgotPassword';
import CustomerCheckEmail from './pages/customer/CustomerCheckEmail';
import CustomerResetPassword from './pages/customer/CustomerResetPassword';
import CustomerPasswordUpdated from './pages/customer/CustomerPasswordUpdated';
import CustomerHome from './pages/customer/CustomerHome';
import CustomerShop from './pages/customer/CustomerShop';
import CustomerProductDetail from './pages/customer/CustomerProductDetail';
import CustomerWishlist from './pages/customer/CustomerWishlist';
import CustomerCart from './pages/customer/CustomerCart';
import CustomerProfile from './pages/customer/CustomerProfile';
import CustomerOrders from './pages/customer/CustomerOrders';
import CustomerOrderDetail from './pages/customer/CustomerOrderDetail';
import CustomerCheckout from './pages/customer/CustomerCheckout';
import CustomerPayment from './pages/customer/CustomerPayment';
import CustomerPaymentExpired from './pages/customer/CustomerPaymentExpired';
import CustomerOrderSuccess from './pages/customer/CustomerOrderSuccess';
import CustomerNavbar from './components/CustomerNavbar';
import CustomerFooter from './components/CustomerFooter';
import AdminLogin from './pages/admin/AdminLogin';
import ForgotPassword from './pages/admin/ForgotPassword';
import CheckEmail from './pages/admin/CheckEmail';
import ResetPassword from './pages/admin/ResetPassword';
import PasswordUpdated from './pages/admin/PasswordUpdated';
import AdminLayout from './components/AdminLayout';
import Dashboard from './pages/admin/Dashboard';
import Products from './pages/admin/Products';
import AddProduct from './pages/admin/AddProduct';
import EditProduct from './pages/admin/EditProduct';
import Orders from './pages/admin/Orders';
import OrderDetail from './pages/admin/OrderDetail';
import Inventory from './pages/admin/Inventory';

const RERUN_FAVICON_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 128 128'%3E%3Ccircle cx='64' cy='64' r='62' fill='%23FFFFFF'/%3E%3Ccircle cx='64' cy='64' r='53' fill='none' stroke='%230E2447' stroke-width='5'/%3E%3Cline x1='34' y1='68' x2='77' y2='44' stroke='%23124694' stroke-width='3' stroke-linecap='round'/%3E%3Cpath d='M93 30C80 38 66 43 50 47L77 44C73 54 66 62 59 68C73 59 85 46 93 30Z' fill='%23124694'/%3E%3Ctext x='64' y='91' text-anchor='middle' font-family='Arial,Helvetica,sans-serif' font-weight='900' font-size='22' letter-spacing='1.5' fill='%23124694'%3ERERUN%3C/text%3E%3C/svg%3E";

function DocumentTitleManager() {
  const { pathname } = useLocation();

  useEffect(() => {
    document.title = 'RERUN';

    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.type = 'image/svg+xml';
    link.href = RERUN_FAVICON_DATA_URI;
  }, [pathname]);

  return null;
}

function CustomerPagePlaceholder({ title }) {
  return (
    <div className="cust-page">
      <CustomerNavbar />
      <main style={{ flex: 1, padding: '64px 24px', textAlign: 'center' }}>
        <h2 style={{ color: 'var(--color-primary-navy)', marginBottom: '8px' }}>{title}</h2>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '14px' }}>
          Halaman {title} siap dibuat pada tahap berikutnya.
        </p>
      </main>
      <CustomerFooter />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <DocumentTitleManager />
      <Routes>
        {/* Halaman Customer (Guest & Auth) */}
        <Route path="/" element={<LandingGuest />} />
        <Route path="/login" element={<CustomerLogin />} />
        <Route path="/register" element={<CustomerRegister />} />
        <Route path="/forgot-password" element={<CustomerForgotPassword />} />
        <Route path="/check-email" element={<CustomerCheckEmail />} />
        <Route path="/reset-password" element={<CustomerResetPassword />} />
        <Route path="/password-updated" element={<CustomerPasswordUpdated />} />

        {/* Halaman Customer (Logged-In Storefront) */}
        <Route path="/home" element={<CustomerHome />} />
        <Route path="/shop" element={<CustomerShop />} />
        <Route path="/about" element={<CustomerPagePlaceholder title="About Re-Run" />} />
        <Route path="/product/:id" element={<CustomerProductDetail />} />
        <Route path="/wishlist" element={<CustomerWishlist />} />
        <Route path="/cart" element={<CustomerCart />} />
        <Route path="/checkout" element={<CustomerCheckout />} />
        <Route path="/payment/:orderNumber" element={<CustomerPayment />} />
        <Route path="/payment/:orderNumber/expired" element={<CustomerPaymentExpired />} />
        <Route path="/order-success/:orderNumber" element={<CustomerOrderSuccess />} />
        <Route path="/profile" element={<CustomerProfile />} />
        <Route path="/orders" element={<CustomerOrders />} />
        <Route path="/orders/:orderNumber" element={<CustomerOrderDetail />} />

        {/* Halaman Autentikasi Admin */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin/forgot-password" element={<ForgotPassword />} />
        <Route path="/admin/check-email" element={<CheckEmail />} />
        <Route path="/admin/reset-password" element={<ResetPassword />} />
        <Route path="/admin/password-updated" element={<PasswordUpdated />} />

        {/* Panel Admin dengan Sidebar & Topbar */}
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="products" element={<Products />} />
          <Route path="products/create" element={<AddProduct />} />
          <Route path="products/edit/:id" element={<EditProduct />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/:orderId" element={<OrderDetail />} />
          <Route path="inventory" element={<Inventory />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}