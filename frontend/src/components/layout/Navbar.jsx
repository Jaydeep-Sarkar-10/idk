import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageSquare, Plus, User, Bell, Menu, X, Heart } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWishlist } from '../../context/useWishlist';
import { useNotifications } from '../../context/useNotifications';
import NotificationBell from '../NotificationBell';
import ThemeSwitcher from './ThemeSwitcher';
import './Navbar.css';

const MOBILE_MEDIA_QUERY = '(max-width: 960px)';

export const Navbar = () => {
  const { user, loading } = useAuth();
  const { count: wishlistCount } = useWishlist();
  const { unreadCount } = useNotifications();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia(MOBILE_MEDIA_QUERY).matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const handleResize = (event) => {
      setIsMobileViewport(event.matches);
      if (!event.matches) setMobileMenuOpen(false);
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleResize);
      return () => mq.removeEventListener('change', handleResize);
    }
    mq.addListener(handleResize);
    return () => mq.removeListener(handleResize);
  }, []);

  const marketplaceParams = location.pathname === '/marketplace' ? new URLSearchParams(location.search) : null;
  const isRentalsActive = Boolean(
    marketplaceParams &&
      (marketplaceParams.get('cat')?.toUpperCase() === 'RENT' ||
        marketplaceParams.get('type')?.toUpperCase() === 'RENT')
  );
  const isMarketplaceActive = location.pathname === '/marketplace' && !isRentalsActive;
  const isRequestsActive = location.pathname.startsWith('/requests');
  const isMyListingsActive = location.pathname.startsWith('/my-listings');
  const isWishlistActive = location.pathname.startsWith('/wishlist');
  const isNotificationsActive = location.pathname.startsWith('/notifications');
  const isChatActive = location.pathname.startsWith('/chat');
  const isProfileActive = location.pathname.startsWith('/profile');

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    if (mobileMenuOpen) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
    return undefined;
  }, [mobileMenuOpen]);

  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <header className="navbar">
      <div className="container nav-container">
        <div className="nav-left">
          <Link to="/" className="nav-logo" onClick={closeMobileMenu}>
            <span className="logo-mark" aria-hidden="true">
              S
              <span className="logo-dot" />
            </span>
            <span className="logo-text">Sasta OLX</span>
          </Link>
        </div>

        <nav className="nav-center desktop-only" aria-label="Primary">
          <Link
            to="/marketplace"
            className={`nav-link ${isMarketplaceActive ? 'active' : ''}`}
            aria-current={isMarketplaceActive ? 'page' : undefined}
          >
            Marketplace
          </Link>
          <Link
            to="/marketplace?cat=RENT"
            className={`nav-link ${isRentalsActive ? 'active' : ''}`}
            aria-current={isRentalsActive ? 'page' : undefined}
          >
            Rentals
          </Link>
          <Link
            to="/requests"
            className={`nav-link ${isRequestsActive ? 'active' : ''}`}
            aria-current={isRequestsActive ? 'page' : undefined}
          >
            Campus Requests
          </Link>
          {user && (
            <Link
              to="/my-listings"
              className={`nav-link ${isMyListingsActive ? 'active' : ''}`}
              aria-current={isMyListingsActive ? 'page' : undefined}
            >
              My Listings
            </Link>
          )}
        </nav>

        <div className="nav-actions desktop-only">
          <Link to="/sell" className="nav-sell-btn">
            <Plus size={16} aria-hidden="true" />
            <span>Sell</span>
          </Link>

          {!isMobileViewport && <ThemeSwitcher variant="desktop" />}

          {user && (
            <Link
              to="/wishlist"
              className={`nav-icon-btn nav-wishlist-btn ${isWishlistActive ? 'active' : ''}`}
              aria-label={wishlistCount > 0 ? `My Wishlist (${wishlistCount} saved)` : 'My Wishlist'}
              title="My Wishlist"
            >
              <Heart size={20} fill={wishlistCount > 0 ? 'currentColor' : 'none'} aria-hidden="true" />
              {wishlistCount > 0 && (
                <span className="nav-wishlist-badge" aria-hidden="true">
                  {wishlistCount > 99 ? '99+' : wishlistCount}
                </span>
              )}
            </Link>
          )}

          <Link
            to="/chat"
            className={`nav-icon-btn ${isChatActive ? 'active' : ''}`}
            aria-label="Messages"
            title="Messages"
          >
            <MessageSquare size={20} aria-hidden="true" />
          </Link>

          {user && <NotificationBell isPageActive={isNotificationsActive} />}

          {loading ? (
            <div className="nav-icon-btn nav-loading-placeholder" aria-hidden="true">
              <User size={20} />
            </div>
          ) : user ? (
            <Link
              to="/profile"
              className={`nav-profile-pill ${isProfileActive ? 'active' : ''}`}
              aria-label={`Profile (${user.username})`}
              title={user.username}
            >
              <span className="nav-avatar-initial">
                {user.username?.charAt(0).toUpperCase() || 'U'}
              </span>
              <span className="nav-profile-name">{user.username}</span>
            </Link>
          ) : (
            <Link to="/login" className="nav-login-btn">
              Login
            </Link>
          )}
        </div>

        {/* Mobile Quick Actions + Hamburger */}
        <div className="nav-mobile-controls mobile-only">
          {user && (
            <Link
              to="/wishlist"
              className={`nav-icon-btn nav-wishlist-btn ${isWishlistActive ? 'active' : ''}`}
              aria-label={wishlistCount > 0 ? `My Wishlist (${wishlistCount} saved)` : 'My Wishlist'}
              title="My Wishlist"
              onClick={closeMobileMenu}
            >
              <Heart size={20} fill={wishlistCount > 0 ? 'currentColor' : 'none'} aria-hidden="true" />
              {wishlistCount > 0 && (
                <span className="nav-wishlist-badge" aria-hidden="true">
                  {wishlistCount > 99 ? '99+' : wishlistCount}
                </span>
              )}
            </Link>
          )}

          <Link
            to="/chat"
            className={`nav-icon-btn ${isChatActive ? 'active' : ''}`}
            aria-label="Messages"
            onClick={closeMobileMenu}
          >
            <MessageSquare size={20} aria-hidden="true" />
          </Link>
          {user && (
            <Link
              to="/notifications"
              className={`nav-icon-btn ${isNotificationsActive ? 'active' : ''}`}
              aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              title="Notifications"
              onClick={closeMobileMenu}
            >
              <Bell size={20} aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="nav-notif-badge" aria-hidden="true">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
          )}
          <button
            type="button"
            className="nav-icon-btn"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Panel */}
      {mobileMenuOpen && (
        <nav id="mobile-nav-drawer" className="mobile-nav-panel mobile-only" aria-label="Mobile navigation">
          <div className="container mobile-nav-inner">
            <Link
              to="/marketplace"
              className={`mobile-nav-link ${isMarketplaceActive ? 'active' : ''}`}
              onClick={closeMobileMenu}
            >
              Marketplace
            </Link>
            <Link
              to="/marketplace?cat=RENT"
              className={`mobile-nav-link ${isRentalsActive ? 'active' : ''}`}
              onClick={closeMobileMenu}
            >
              Rentals
            </Link>
            <Link
              to="/requests"
              className={`mobile-nav-link ${isRequestsActive ? 'active' : ''}`}
              onClick={closeMobileMenu}
            >
              Campus Requests
            </Link>
            {user && (
              <>
                <Link
                  to="/my-listings"
                  className={`mobile-nav-link ${isMyListingsActive ? 'active' : ''}`}
                  onClick={closeMobileMenu}
                >
                  My Listings
                </Link>
                <Link
                  to="/wishlist"
                  className={`mobile-nav-link mobile-nav-wishlist ${isWishlistActive ? 'active' : ''}`}
                  onClick={closeMobileMenu}
                >
                  <span>My Wishlist</span>
                  {wishlistCount > 0 && (
                    <span className="mobile-wishlist-count">{wishlistCount}</span>
                  )}
                </Link>
              </>
            )}
            <Link to="/chat" className={`mobile-nav-link ${isChatActive ? 'active' : ''}`} onClick={closeMobileMenu}>
              Messages
            </Link>
            {user && (
              <Link
                to="/notifications"
                className={`mobile-nav-link mobile-nav-wishlist ${isNotificationsActive ? 'active' : ''}`}
                onClick={closeMobileMenu}
              >
                <span>Notifications</span>
                {unreadCount > 0 && (
                  <span className="mobile-wishlist-count">{unreadCount > 99 ? '99+' : unreadCount}</span>
                )}
              </Link>
            )}

            <div className="mobile-nav-divider" />

            {isMobileViewport && <ThemeSwitcher variant="mobile" />}

            <div className="mobile-nav-divider" />

            <div className="mobile-nav-footer">
              <Link to="/sell" className="nav-sell-btn mobile-nav-cta" onClick={closeMobileMenu}>
                <Plus size={16} aria-hidden="true" />
                <span>Sell an Item</span>
              </Link>
              {user ? (
                <Link to="/profile" className="nav-login-btn mobile-nav-cta" onClick={closeMobileMenu}>
                  <User size={16} aria-hidden="true" />
                  <span>Profile ({user.username})</span>
                </Link>
              ) : (
                <Link to="/login" className="nav-login-btn mobile-nav-cta" onClick={closeMobileMenu}>
                  Login / Sign up
                </Link>
              )}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
};
