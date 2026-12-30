import React from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { Footer } from './components/layout/Footer';
import { FlutedBackdrop } from './components/layout/FlutedBackdrop';
import { SmoothScroll } from './components/layout/SmoothScroll';
import Home from './pages/Home';
import Marketplace from './pages/Marketplace';
import SellerProfile from './pages/SellerProfile';
import ProductDetails from './pages/ProductDetails';
import CreateListing from './pages/CreateListing';
import MyListings from './pages/MyListings';
import EditListing from './pages/EditListing';
import Wishlist from './pages/Wishlist';
import Notifications from './pages/Notifications';
import Requests from './pages/Requests';
import RequestDetails from './pages/Requests/RequestDetails';
import Chat from './pages/Chat';
import Signup from './pages/Signup';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import AcceptTerms from './pages/AcceptTerms';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfService from './pages/TermsOfService';
import Profile from './pages/Profile';
import VerifyStudent from './pages/VerifyStudent';
import ProtectedRoute from './components/ProtectedRoute';
import VerifiedStudentRoute from './components/VerifiedStudentRoute';
import { AuthProvider } from './context/AuthContext';
import { WishlistProvider } from './context/WishlistContext';
import { NotificationProvider } from './context/NotificationContext';
import { ThemeProvider } from './context/ThemeContext';

function AppLayout() {
  const location = useLocation();
  const isChatRoute = location.pathname.startsWith('/chat');

  return (
    <div className="app-shell">
      <FlutedBackdrop />
      <SmoothScroll />
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>
      <main id="main-content" tabIndex={-1} className="app-main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/marketplace" element={<Marketplace />} />
          <Route path="/seller/:id" element={<SellerProfile />} />
          <Route path="/product/:id" element={<ProductDetails />} />
          <Route path="/requests" element={<Requests />} />
          <Route path="/requests/:id" element={<RequestDetails />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<TermsOfService />} />

          <Route path="/signup" element={<Signup />} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/accept-terms" element={<AcceptTerms />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/profile" element={<Profile />} />
            <Route path="/verify-student" element={<VerifyStudent />} />
            <Route path="/my-listings" element={<MyListings />} />
            <Route path="/my-listings/:id/edit" element={<EditListing />} />
            <Route path="/wishlist" element={<Wishlist />} />
            <Route path="/notifications" element={<Notifications />} />
          </Route>

          <Route element={<VerifiedStudentRoute />}>
            <Route path="/sell" element={<CreateListing />} />
            <Route path="/chat" element={<Chat />} />
          </Route>
        </Routes>
      </main>
      {!isChatRoute && <Footer />}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <WishlistProvider>
            <NotificationProvider>
              <AppLayout />
            </NotificationProvider>
          </WishlistProvider>
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
