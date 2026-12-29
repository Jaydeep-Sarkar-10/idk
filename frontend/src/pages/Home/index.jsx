import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  X,
  ShoppingBag,
  BookOpen,
  Bike,
  Laptop,
  Bed,
  FlaskConical,
  Shirt,
  Dumbbell,
  UtensilsCrossed,
  Luggage,
  Palette,
  Lamp,
  Package,
  Boxes,
  List,
  Heart,
  MessageSquare,
  Bell,
  User,
  LogIn,
  Moon,
  Sun,
  Plus,
  ArrowRight,
} from 'lucide-react';
import ListingCard from '../../components/ListingCard';
import { categories } from '../../data/categories';
import { api } from '../../services/api';
import { requestsAPI } from '../../api/requests';
import { useAuth } from '../../context/AuthContext';
import { useWishlist } from '../../context/useWishlist';
import { useNotifications } from '../../context/useNotifications';
import { useTheme } from '../../context/useTheme';
import { formatBudgetRange, formatRequestDate } from '../Requests/utils';
import './Home.css';

const ICON_MAP = {
  BookOpen,
  Bike,
  Laptop,
  Bed,
  FlaskConical,
  Shirt,
  Dumbbell,
  UtensilsCrossed,
  Luggage,
  Palette,
  Lamp,
  Package,
  Boxes,
};

const SHORT_LABELS = {
  'books-study-materials': 'Books',
  'cycles-mobility': 'Cycles',
  'electronics-gadgets': 'Electronics',
  'hostel-essentials': 'Hostel',
  'lab-engineering-equipment': 'Lab',
  'clothing-shoes-accessories': 'Clothing',
  'sports-fitness': 'Sports',
  'kitchen-appliances': 'Kitchen',
  'travel-luggage': 'Luggage',
  'music-art-hobbies': 'Music & Art',
  'room-decor': 'Decor',
  'daily-use-items': 'Daily Use',
  miscellaneous: 'More',
};

const ALLOWED_VIEWS = new Set(['all', 'buy', 'rent', 'requests']);

export default function Home() {
  const { user } = useAuth();
  const { count: wishlistCount } = useWishlist();
  const { unreadCount, unreadMessageCount } = useNotifications();
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const [searchParams, setSearchParams] = useSearchParams();
  const rawView = (searchParams.get('view') || 'all').toLowerCase();
  const activeView = ALLOWED_VIEWS.has(rawView) ? rawView : 'all';

  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [buyListings, setBuyListings] = useState([]);
  const [rentListings, setRentListings] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [brokenImages, setBrokenImages] = useState({});
  const [isScrolled, setIsScrolled] = useState(false);

  // Collapse category SVGs to text-only on scroll with hysteresis to avoid flicker
  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY || 0;
      setIsScrolled((prev) => {
        if (!prev && y > 36) return true;
        if (prev && y < 12) return false;
        return prev;
      });
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const baseFilter = {
      ...(activeCategory !== 'ALL' ? { category: activeCategory } : {}),
      ...(appliedSearch ? { search: appliedSearch } : {}),
    };

    const loadAll = async () => {
      setLoading(true);
      const [buyRes, rentRes, reqRes] = await Promise.allSettled([
        api.getProducts(
          { page: 1, page_size: 50, listing_type: 'SELL', sort: 'newest', ...baseFilter },
          { signal: controller.signal }
        ),
        api.getProducts(
          { page: 1, page_size: 50, listing_type: 'RENT', sort: 'newest', ...baseFilter },
          { signal: controller.signal }
        ),
        requestsAPI.getRequests({ page: 1, ...baseFilter }),
      ]);

      if (cancelled || controller.signal.aborted) return;

      setBuyListings(
        buyRes.status === 'fulfilled' && Array.isArray(buyRes.value?.results)
          ? buyRes.value.results
          : []
      );
      setRentListings(
        rentRes.status === 'fulfilled' && Array.isArray(rentRes.value?.results)
          ? rentRes.value.results
          : []
      );
      if (reqRes.status === 'fulfilled') {
        const raw = reqRes.value;
        const list = Array.isArray(raw?.results) ? raw.results : Array.isArray(raw) ? raw : [];
        setRequests(list);
      } else {
        setRequests([]);
      }
      setLoading(false);
    };

    loadAll();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeCategory, appliedSearch]);

  const setView = (nextView) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextView === 'all') next.delete('view');
        else next.set('view', nextView);
        return next;
      },
      { replace: true }
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleHeroSearchSubmit = (e) => {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setAppliedSearch('');
  };

  const markBroken = (pid) => setBrokenImages((prev) => ({ ...prev, [pid]: true }));

  const showBuy = activeView === 'all' || activeView === 'buy';
  const showRent = activeView === 'all' || activeView === 'rent';
  const showRequests = activeView === 'all' || activeView === 'requests';

  return (
    <div className="container home-editorial">
      <div className="home-hero-split">
        {/* Left Sticky Editorial Column */}
        <aside className="home-hero-left" aria-label="Campus marketplace navigation">
          <div className="home-hero-top">
            <form className="home-hero-search" role="search" onSubmit={handleHeroSearchSubmit}>
              <Search size={15} strokeWidth={1.75} className="home-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="home-search-input"
                placeholder="Search items..."
                aria-label="Search campus listings"
                value={searchInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchInput(val);
                  if (!val.trim() && appliedSearch) setAppliedSearch('');
                }}
              />
              {searchInput && (
                <button
                  type="button"
                  className="home-search-clear"
                  aria-label="Clear search"
                  onClick={handleClearSearch}
                >
                  <X size={14} strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
              <button type="submit" className="home-search-submit">
                Search
              </button>
            </form>
          </div>

          <div className="home-hero-copy">
            <h1 className="home-hero-title">
              <span className="home-hero-title-cu">CU</span>
              <span className="home-hero-sub-group">
                <span className="home-hero-title-sub">marketplace</span>
                <span className="home-hero-tagline">
                  <span>BUY</span>
                  <span>SELL</span>
                  <span>RENT</span>
                  <span>REQUEST</span>
                </span>
              </span>
            </h1>
          </div>

          <Link to="/marketplace" className="home-hero-marketplace-link">
            <span>Go to marketplace</span>
            <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
          </Link>

          {/* Stacked editorial account & action links (desktop home replaces floating dock) */}
          <nav className="home-hero-actions" aria-label="Account and actions">
            {user && (
              <>
                <Link to="/my-listings" className="home-hero-action-link">
                  <List size={15} strokeWidth={1.75} aria-hidden="true" />
                  <span>MY LISTINGS</span>
                </Link>
                <Link
                  to="/wishlist"
                  className={`home-hero-action-link ${wishlistCount > 0 ? 'has-unread' : ''}`}
                >
                  <span className="home-action-icon-wrap">
                    <Heart size={15} strokeWidth={1.75} aria-hidden="true" />
                    {wishlistCount > 0 && (
                      <span
                        className="home-action-badge"
                        aria-label={`${wishlistCount} saved items`}
                      >
                        {wishlistCount > 99 ? '99+' : wishlistCount}
                      </span>
                    )}
                  </span>
                  <span>SAVED</span>
                </Link>
                <Link
                  to="/chat"
                  className={`home-hero-action-link ${unreadMessageCount > 0 ? 'has-unread' : ''}`}
                >
                  <span className="home-action-icon-wrap">
                    <MessageSquare size={15} strokeWidth={1.75} aria-hidden="true" />
                    {unreadMessageCount > 0 && (
                      <span
                        className="home-action-badge"
                        aria-label={`${unreadMessageCount} unread messages`}
                      >
                        {unreadMessageCount > 99 ? '99+' : unreadMessageCount}
                      </span>
                    )}
                  </span>
                  <span>MESSAGES</span>
                </Link>
                <Link
                  to="/notifications"
                  className={`home-hero-action-link ${unreadCount > 0 ? 'has-unread' : ''}`}
                >
                  <span className="home-action-icon-wrap">
                    <Bell size={15} strokeWidth={1.75} aria-hidden="true" />
                    {unreadCount > 0 && (
                      <span
                        className="home-action-badge"
                        aria-label={`${unreadCount} unread notifications`}
                      >
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </span>
                  <span>NOTIFICATIONS</span>
                </Link>
              </>
            )}

            {user ? (
              <Link to="/profile" className="home-hero-action-link">
                <User size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>ACCOUNT</span>
              </Link>
            ) : (
              <Link to="/login" className="home-hero-action-link">
                <LogIn size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>LOG IN</span>
              </Link>
            )}

            <button
              type="button"
              className="home-hero-action-link"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
            >
              {isDark ? (
                <Sun size={15} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon size={15} strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{isDark ? 'LIGHT MODE' : 'DARK MODE'}</span>
            </button>

            <Link to="/sell" className="home-hero-action-link home-hero-post-link">
              <Plus size={15} strokeWidth={2} aria-hidden="true" />
              <span>POST LISTING</span>
            </Link>
          </nav>
        </aside>

        {/* Right Scrollable Feed: Sticky Category Strip (SVGs collapse on scroll) + ALL Buy / Rent / Requests */}
        <div className="home-hero-right">
          <div className={`home-right-sticky ${isScrolled ? 'is-scrolled' : ''}`}>
            <nav className="home-cat-strip" aria-label="Filter listings by category">
              <button
                type="button"
                className={`home-cat-tab ${activeCategory === 'ALL' ? 'active' : ''}`}
                aria-pressed={activeCategory === 'ALL'}
                onClick={() => setActiveCategory('ALL')}
              >
                <span className="home-cat-icon" aria-hidden="true">
                  <ShoppingBag size={24} strokeWidth={1.75} />
                </span>
                <span className="home-cat-label">All</span>
              </button>

              {categories.map((cat) => {
                const Icon = ICON_MAP[cat.iconName] || Boxes;
                const isSelected = activeCategory === cat.name;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`home-cat-tab ${isSelected ? 'active' : ''}`}
                    aria-pressed={isSelected}
                    title={cat.name}
                    onClick={() => setActiveCategory(cat.name)}
                  >
                    <span className="home-cat-icon" aria-hidden="true">
                      <Icon size={24} strokeWidth={1.75} />
                    </span>
                    <span className="home-cat-label">{SHORT_LABELS[cat.id] || cat.name}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="home-right-feed">
            {/* 1. Buy */}
            {showBuy && (
              <section className="home-feed-section" aria-labelledby="buy-heading">
                <div className="home-section-head">
                  <h2 id="buy-heading" className="home-section-title">
                    {activeView === 'buy' ? 'All items to buy' : 'Buy'}
                    {!loading && (
                      <span className="home-section-count"> ({buyListings.length})</span>
                    )}
                  </h2>
                  {activeView === 'all' ? (
                    buyListings.length > 0 && (
                      <button
                        type="button"
                        className="home-see-all"
                        onClick={() => setView('buy')}
                      >
                        Only buy
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      className="home-see-all"
                      onClick={() => setView('all')}
                    >
                      Show all
                    </button>
                  )}
                </div>

                {loading ? (
                  <div className="home-two-grid" aria-busy="true" aria-label="Loading items to buy">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <div key={idx} className="product-skeleton-card">
                        <div className="skeleton product-skeleton-img" />
                        <div className="product-skeleton-body">
                          <div className="skeleton home-skel-meta" />
                          <div className="skeleton home-skel-line" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : buyListings.length === 0 ? (
                  <p className="home-empty">
                    No items for sale match your filter.{' '}
                    <Link to="/sell" className="home-empty-link">
                      Post listing
                    </Link>
                  </p>
                ) : (
                  <div className="home-two-grid">
                    {buyListings.map((item) => (
                      <ListingCard
                        key={item.id}
                        product={item}
                        isImageBroken={Boolean(brokenImages[item.id])}
                        onImageError={markBroken}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 2. Rent */}
            {showRent && (
              <section className="home-feed-section" aria-labelledby="rent-heading">
                <div className="home-section-head">
                  <h2 id="rent-heading" className="home-section-title">
                    {activeView === 'rent' ? 'All rentals' : 'Rent'}
                    {!loading && (
                      <span className="home-section-count"> ({rentListings.length})</span>
                    )}
                  </h2>
                  {activeView === 'all' ? (
                    rentListings.length > 0 && (
                      <button
                        type="button"
                        className="home-see-all"
                        onClick={() => setView('rent')}
                      >
                        Only rent
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      className="home-see-all"
                      onClick={() => setView('all')}
                    >
                      Show all
                    </button>
                  )}
                </div>

                {loading ? (
                  <div className="home-two-grid" aria-busy="true" aria-label="Loading rentals">
                    {Array.from({ length: 2 }).map((_, idx) => (
                      <div key={idx} className="product-skeleton-card">
                        <div className="skeleton product-skeleton-img" />
                        <div className="product-skeleton-body">
                          <div className="skeleton home-skel-meta" />
                          <div className="skeleton home-skel-line" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : rentListings.length === 0 ? (
                  <p className="home-empty">
                    No rentals match your filter.{' '}
                    <Link to="/sell" className="home-empty-link">
                      Post listing
                    </Link>
                  </p>
                ) : (
                  <div className="home-two-grid">
                    {rentListings.map((item) => (
                      <ListingCard
                        key={item.id}
                        product={item}
                        isImageBroken={Boolean(brokenImages[item.id])}
                        onImageError={markBroken}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 3. Requests */}
            {showRequests && (
              <section className="home-feed-section" aria-labelledby="requests-heading">
                <div className="home-section-head">
                  <h2 id="requests-heading" className="home-section-title">
                    {activeView === 'requests' ? 'All campus requests' : 'Requests'}
                    {!loading && (
                      <span className="home-section-count"> ({requests.length})</span>
                    )}
                  </h2>
                  {activeView === 'all' ? (
                    requests.length > 0 && (
                      <button
                        type="button"
                        className="home-see-all"
                        onClick={() => setView('requests')}
                      >
                        Only requests
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      className="home-see-all"
                      onClick={() => setView('all')}
                    >
                      Show all
                    </button>
                  )}
                </div>

                {loading ? (
                  <div className="home-req-list" aria-busy="true" aria-label="Loading requests">
                    {Array.from({ length: 3 }).map((_, idx) => (
                      <div key={idx} className="home-req-skeleton">
                        <div className="skeleton home-skel-line" />
                        <div className="skeleton home-skel-meta" />
                      </div>
                    ))}
                  </div>
                ) : requests.length === 0 ? (
                  <p className="home-empty">
                    No open requests match your filter.{' '}
                    <Link to="/requests" className="home-empty-link">
                      Post a request
                    </Link>
                  </p>
                ) : (
                  <ul className="home-req-list">
                    {requests.map((req) => (
                      <li key={req.id}>
                        <Link to={`/requests/${req.id}`} className="home-req-row">
                          <div className="home-req-main">
                            <span className="home-req-title">{req.title}</span>
                            <span className="home-req-meta">
                              {req.category} · {req.requester_username} · {formatRequestDate(req.created_at)}
                            </span>
                          </div>
                          <span className="home-req-budget">
                            {formatBudgetRange(req.min_budget, req.max_budget)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
