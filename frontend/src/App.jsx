import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Navbar } from './components/layout/Navbar';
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
import Profile from './pages/Profile';
import VerifyStudent from './pages/VerifyStudent';
import ProtectedRoute from './components/ProtectedRoute';
import VerifiedStudentRoute from './components/VerifiedStudentRoute';
import { AuthProvider } from './context/AuthContext';
import { WishlistProvider } from './context/WishlistContext';
import { NotificationProvider } from './context/NotificationContext';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <WishlistProvider>
          <NotificationProvider>
            <a href="#main-content" className="skip-link visually-hidden">
            Skip to main content
          </a>
          <Navbar />
          <main id="main-content" tabIndex={-1}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/marketplace" element={<Marketplace />} />
              <Route path="/seller/:id" element={<SellerProfile />} />
              <Route path="/product/:id" element={<ProductDetails />} />
              <Route path="/requests" element={<Requests />} />
              <Route path="/requests/:id" element={<RequestDetails />} />

              <Route path="/signup" element={<Signup />} />
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />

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
          </NotificationProvider>
        </WishlistProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
