import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MessageSquare, Bell, Menu, X, Heart, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWishlist } from '../../context/useWishlist';
import { useNotifications } from '../../context/useNotifications';
import NotificationBell from '../NotificationBell';
import ThemeSwitcher from './ThemeSwitcher';
import { Button } from '../common/Button';
import './Navbar.css';

const MOBILE_MEDIA_QUERY = '(max-width: 820px)';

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

  const homeParams = location.pathname === '/' ? new URLSearchParams(location.search) : null;
  const homeView = homeParams?.get('view')?.toLowerCase() || 'all';
  const marketplaceParams =
    location.pathname === '/marketplace' ? new URLSearchParams(location.search) : null;
  const isRentalsActive = Boolean(
    homeView === 'rent' ||
      (marketplaceParams &&
        (marketplaceParams.get('cat')?.toUpperCase() === 'RENT' ||
          marketplaceParams.get('type')?.toUpperCase() === 'RENT'))
  );
  const isMarketplaceActive =
    homeView === 'buy' || (location.pathname === '/marketplace' && !isRentalsActive);
  const isRequestsActive =
    homeView === 'requests' || location.pathname.startsWith('/requests');
  const isMyListingsActive = location.pathname.startsWith('/my-listings');
  const isWishlistActive = location.pathname.startsWith('/wishlist');
  const isNotificationsActive = location.pathname.startsWith('/notifications');
  const isChatActive = location.pathname.startsWith('/chat');
  const isProfileActive = location.pathname.startsWith('/profile');

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    if (mobileMenuOpen) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
    return undefined;
  }, [mobileMenuOpen]);

  const closeMobileMenu = () => setMobileMenuOpen(false);

  // Don't float the dock over the fullscreen chat composer on mobile,
  // or on desktop Home where all actions live inline in the left hero column.
  const isChatRoute = location.pathname.startsWith('/chat');
  const isHomeRoute = location.pathname === '/';

  return (
    <header
      className={`corner-dock ${isChatRoute ? 'dock-chat-route' : ''} ${isHomeRoute ? 'dock-home-route' : ''}`}
      aria-label="Site navigation"
    >
      {/* Desktop: compact 2-row dock pinned at bottom-left */}
      <div className="dock-desktop desktop-only">
        <nav className="dock-row dock-nav-row" aria-label="Primary">
          <Link to="/" className="dock-logo" aria-label="CUmarketplace home">
            <span className="dock-logo-cu">CU</span>
          </Link>
          <Link
            to="/?view=buy"
            className={`dock-link ${isMarketplaceActive ? 'active' : ''}`}
            aria-current={isMarketplaceActive ? 'page' : undefined}
          >
            Buy
          </Link>
          <Link
            to="/?view=rent"
            className={`dock-link ${isRentalsActive ? 'active' : ''}`}
            aria-current={isRentalsActive ? 'page' : undefined}
          >
            Rent
          </Link>
          <Link
            to="/?view=requests"
            className={`dock-link ${isRequestsActive ? 'active' : ''}`}
            aria-current={isRequestsActive ? 'page' : undefined}
          >
            Requests
          </Link>
          {user && (
            <Link
              to="/my-listings"
              className={`dock-link ${isMyListingsActive ? 'active' : ''}`}
              aria-current={isMyListingsActive ? 'page' : undefined}
            >
              My listings
            </Link>
          )}
        </nav>

        <div className="dock-row dock-actions-row">
          <div className="dock-icons">
            {!isMobileViewport && <ThemeSwitcher variant="desktop" />}

            {user && (
              <>
                <Link
                  to="/wishlist"
                  className={`nav-icon-btn ${isWishlistActive ? 'active' : ''}`}
                  aria-label={wishlistCount > 0 ? `Saved items (${wishlistCount})` : 'Saved items'}
                  title="Saved items"
                >
                  <Heart size={18} strokeWidth={1.75} fill="none" aria-hidden="true" />
                  {wishlistCount > 0 && (
                    <span className="nav-wishlist-badge" aria-hidden="true">
                      {wishlistCount > 99 ? '99+' : wishlistCount}
                    </span>
                  )}
                </Link>
                <Link
                  to="/chat"
                  className={`nav-icon-btn ${isChatActive ? 'active' : ''}`}
                  aria-label="Messages"
                  title="Messages"
                >
                  <MessageSquare size={18} strokeWidth={1.75} aria-hidden="true" />
                </Link>
                <NotificationBell isPageActive={isNotificationsActive} />
              </>
            )}

            {loading ? (
              <span className="dock-link dock-loading" aria-hidden="true">
                Account
              </span>
            ) : user ? (
              <Link
                to="/profile"
                className={`nav-icon-btn ${isProfileActive ? 'active' : ''}`}
                aria-label={`Profile (${user.username})`}
                title={user.username}
              >
                <User size={18} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            ) : (
              <Link to="/login" className="dock-link dock-login-link">
                Log in
              </Link>
            )}
          </div>

          <Link to="/sell" className="dock-sell-link">
            <Button variant="primary" size="md">
              Post listing
            </Button>
          </Link>
        </div>
      </div>

      {/* Mobile: compact bottom-left floating bar + upward drawer */}
      <div className="dock-mobile mobile-only">
        <Link to="/" className="dock-logo" aria-label="CUmarketplace home" onClick={closeMobileMenu}>
          <span className="dock-logo-cu">CU</span>
        </Link>

        <div className="dock-mobile-controls">
          {user && (
            <>
              <Link
                to="/chat"
                className={`nav-icon-btn ${isChatActive ? 'active' : ''}`}
                aria-label="Messages"
                onClick={closeMobileMenu}
              >
                <MessageSquare size={18} strokeWidth={1.75} aria-hidden="true" />
              </Link>
              <Link
                to="/notifications"
                className={`nav-icon-btn ${isNotificationsActive ? 'active' : ''}`}
                aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
                onClick={closeMobileMenu}
              >
                <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="nav-notif-badge" aria-hidden="true">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </Link>
            </>
          )}
          <button
            type="button"
            className="nav-icon-btn"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? (
              <X size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Menu size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav id="mobile-nav-drawer" className="mobile-nav-panel mobile-only" aria-label="Mobile navigation">
          <div className="mobile-nav-inner">
            <Link
              to="/?view=buy"
              className={`mobile-nav-link ${isMarketplaceActive ? 'active' : ''}`}
              onClick={closeMobileMenu}
            >
              Buy
            </Link>
            <Link
              to="/?view=rent"
              className={`mobile-nav-link ${isRentalsActive ? 'active' : ''}`}
              onClick={closeMobileMenu}
            >
              Rent
            </Link>
            <Link
              to="/?view=requests"
              className={`mobile-nav-link ${isRequestsActive ? 'active' : ''}`}
              onClick={closeMobileMenu}
            >
              Requests
            </Link>
            {user && (
              <>
                <Link
                  to="/my-listings"
                  className={`mobile-nav-link ${isMyListingsActive ? 'active' : ''}`}
                  onClick={closeMobileMenu}
                >
                  My listings
                </Link>
                <Link
                  to="/wishlist"
                  className={`mobile-nav-link ${isWishlistActive ? 'active' : ''}`}
                  onClick={closeMobileMenu}
                >
                  <span>Saved</span>
                  {wishlistCount > 0 && <span className="mobile-wishlist-count">{wishlistCount}</span>}
                </Link>
                <Link
                  to="/chat"
                  className={`mobile-nav-link ${isChatActive ? 'active' : ''}`}
                  onClick={closeMobileMenu}
                >
                  Messages
                </Link>
              </>
            )}

            <div className="mobile-nav-divider" />

            {isMobileViewport && <ThemeSwitcher variant="mobile" />}

            <div className="mobile-nav-divider" />

            <div className="mobile-nav-footer">
              <Link to="/sell" className="dock-sell-link mobile-nav-cta" onClick={closeMobileMenu}>
                <Button variant="primary" size="md" className="mobile-nav-cta-btn">
                  Post listing
                </Button>
              </Link>
              {user ? (
                <Link to="/profile" className="dock-login-btn mobile-nav-cta" onClick={closeMobileMenu}>
                  <User size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{user.username}</span>
                </Link>
              ) : (
                <Link to="/login" className="dock-login-btn mobile-nav-cta" onClick={closeMobileMenu}>
                  Log in
                </Link>
              )}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
};
