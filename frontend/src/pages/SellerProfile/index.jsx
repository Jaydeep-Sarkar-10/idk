import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  CalendarDays,
  Package,
  ShoppingBag,
  Store,
  Search,
  X,
  AlertCircle,
  PackageOpen,
  UserRound,
} from 'lucide-react';
import { api } from '../../services/api';
import { Button } from '../../components/common/Button';
import ListingCard from '../../components/ListingCard';
import Pagination from '../../components/Pagination';
import './SellerProfile.css';

const PAGE_SIZE = 12;
const SKELETON_COUNT = 6;
const ALLOWED_TYPES = new Set(['ALL', 'SELL', 'RENT']);
const ALLOWED_SORTS = new Set(['newest', 'lowest_price', 'highest_price']);

function parsePageParam(rawValue) {
  if (!rawValue) return 1;
  const trimmed = String(rawValue).trim();
  if (!/^\d+$/.test(trimmed)) return 1;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function formatMemberSince(rawMemberSince) {
  if (!rawMemberSince || typeof rawMemberSince !== 'string') return 'Campus member';
  const match = rawMemberSince.trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) return rawMemberSince;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return rawMemberSince;
  }
  const utcDate = new Date(Date.UTC(year, month - 1, 1));
  return utcDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default function SellerProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Seller profile state tagged with sellerId so previous seller never briefly flashes on ID switch
  const [profileState, setProfileState] = useState({
    sellerId: null,
    data: null,
    notFound: false,
    error: '',
  });
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileRetryNonce, setProfileRetryNonce] = useState(0);

  // Seller listings state
  const [listingsState, setListingsState] = useState({
    sellerId: null,
    items: [],
    count: 0,
    error: '',
  });
  const [listingsLoading, setListingsLoading] = useState(false);
  const [listingsRetryNonce, setListingsRetryNonce] = useState(0);
  const [brokenImages, setBrokenImages] = useState({});
  const [wishlistFeedback, setWishlistFeedback] = useState(null);

  // URL-synced listing filter & pagination parameters
  const rawType = (searchParams.get('type') || 'ALL').trim().toUpperCase();
  const filterType = ALLOWED_TYPES.has(rawType) ? rawType : 'ALL';
  const urlSearch = (searchParams.get('search') || '').trim();
  const rawSort = (searchParams.get('sort') || 'newest').trim().toLowerCase();
  const urlSort = ALLOWED_SORTS.has(rawSort) ? rawSort : 'newest';
  const currentPage = parsePageParam(searchParams.get('page'));

  // Controlled search input synced with external URL navigation (Back/Forward/Reset)
  const [syncedUrlSearch, setSyncedUrlSearch] = useState(urlSearch);
  const [searchInput, setSearchInput] = useState(urlSearch);
  if (syncedUrlSearch !== urlSearch) {
    setSyncedUrlSearch(urlSearch);
    if (searchInput.trim() !== urlSearch) {
      setSearchInput(urlSearch);
    }
  }

  const profileSeqRef = useRef(0);
  const listingsSeqRef = useRef(0);
  const lastRecoveredKeyRef = useRef('');
  const shouldScrollOnSuccessRef = useRef(false);
  const listingsSectionRef = useRef(null);

  // Debounce typed search into URL params (replace: true avoids history entry per keystroke)
  useEffect(() => {
    const normalized = searchInput.trim();
    if (normalized === urlSearch) return undefined;

    const timer = setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (normalized) next.set('search', normalized);
          else next.delete('search');
          next.delete('page');
          return next;
        },
        { replace: true }
      );
    }, 300);

    return () => clearTimeout(timer);
  }, [searchInput, urlSearch, setSearchParams]);

  // Load public seller profile on ID change or retry
  useEffect(() => {
    const controller = new AbortController();
    const seq = ++profileSeqRef.current;

    const loadProfile = async () => {
      try {
        setProfileLoading(true);
        setProfileState({
          sellerId: String(id),
          data: null,
          notFound: false,
          error: '',
        });
        setBrokenImages({});
        setWishlistFeedback(null);

        const data = await api.getPublicSeller(id, { signal: controller.signal });
        if (controller.signal.aborted || seq !== profileSeqRef.current) return;

        setProfileState({
          sellerId: String(id),
          data,
          notFound: false,
          error: '',
        });
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted || seq !== profileSeqRef.current) {
          return;
        }
        if (err?.status === 404) {
          setProfileState({
            sellerId: String(id),
            data: null,
            notFound: true,
            error: '',
          });
        } else {
          const msg = err?.detail || err?.error || 'Unable to load seller profile.';
          setProfileState({
            sellerId: String(id),
            data: null,
            notFound: false,
            error: Array.isArray(msg) ? msg[0] : String(msg),
          });
        }
      } finally {
        if (seq === profileSeqRef.current && !controller.signal.aborted) {
          setProfileLoading(false);
        }
      }
    };

    loadProfile();

    return () => {
      controller.abort();
    };
  }, [id, profileRetryNonce]);

  const activeSeller =
    profileState.sellerId === String(id) && profileState.data ? profileState.data : null;
  const sellerNotFound =
    profileState.sellerId === String(id) && profileState.notFound;
  const profileError =
    profileState.sellerId === String(id) ? profileState.error : '';

  // Load paginated seller listings once eligible profile resolves
  useEffect(() => {
    if (!activeSeller) {
      return undefined;
    }

    const controller = new AbortController();
    const seq = ++listingsSeqRef.current;

    const loadListings = async () => {
      try {
        setListingsLoading(true);
        setListingsState((prev) => ({
          sellerId: String(activeSeller.id),
          items: prev.sellerId === String(activeSeller.id) ? prev.items : [],
          count: prev.sellerId === String(activeSeller.id) ? prev.count : 0,
          error: '',
        }));

        const data = await api.getProducts(
          {
            seller_id: activeSeller.id,
            page: currentPage,
            page_size: PAGE_SIZE,
            listing_type: filterType,
            search: urlSearch,
            sort: urlSort,
          },
          { signal: controller.signal }
        );

        if (controller.signal.aborted || seq !== listingsSeqRef.current) return;

        const items = Array.isArray(data?.results) ? data.results : [];
        const count = typeof data?.count === 'number' ? data.count : items.length;

        if (currentPage > 1 && count > 0 && items.length === 0) {
          const maxValidPage = Math.max(1, Math.ceil(count / PAGE_SIZE));
          const recoveryKey = `${activeSeller.id}:empty:${currentPage}:${filterType}:${urlSearch}:${urlSort}`;
          if (lastRecoveredKeyRef.current !== recoveryKey) {
            lastRecoveredKeyRef.current = recoveryKey;
            setSearchParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                if (maxValidPage <= 1) next.delete('page');
                else next.set('page', String(maxValidPage));
                return next;
              },
              { replace: true }
            );
            return;
          }
        }

        lastRecoveredKeyRef.current = '';
        setListingsState({
          sellerId: String(activeSeller.id),
          items,
          count,
          error: '',
        });

        if (shouldScrollOnSuccessRef.current) {
          shouldScrollOnSuccessRef.current = false;
          const targetEl = listingsSectionRef.current;
          if (targetEl) {
            const prefersReducedMotion =
              typeof window !== 'undefined' &&
              window.matchMedia &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const rectTop = targetEl.getBoundingClientRect().top + window.scrollY;
            window.scrollTo({
              top: Math.max(0, rectTop - 84),
              behavior: prefersReducedMotion ? 'auto' : 'smooth',
            });
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted || seq !== listingsSeqRef.current) {
          return;
        }

        if (err?.status === 404 && currentPage > 1) {
          const recoveryKey = `${activeSeller.id}:404:${currentPage}:${filterType}:${urlSearch}:${urlSort}`;
          if (lastRecoveredKeyRef.current !== recoveryKey) {
            lastRecoveredKeyRef.current = recoveryKey;
            setSearchParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                next.delete('page');
                return next;
              },
              { replace: true }
            );
            return;
          }
        }

        const msg = err?.seller_id?.[0] || err?.detail || err?.error || 'Failed to load seller listings.';
        setListingsState({
          sellerId: String(activeSeller.id),
          items: [],
          count: 0,
          error: Array.isArray(msg) ? msg[0] : String(msg),
        });
      } finally {
        if (seq === listingsSeqRef.current && !controller.signal.aborted) {
          setListingsLoading(false);
        }
      }
    };

    loadListings();

    return () => {
      controller.abort();
    };
  }, [activeSeller, currentPage, filterType, urlSearch, urlSort, listingsRetryNonce, setSearchParams]);

  const handleBack = () => {
    if (window.history.state && typeof window.history.state.idx === 'number' && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate('/marketplace');
    }
  };

  const handleTypeSelect = (nextType) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextType === 'ALL') next.delete('type');
      else next.set('type', nextType);
      next.delete('page');
      return next;
    });
  };

  const handleSortChange = (nextSort) => {
    const normalized = ALLOWED_SORTS.has(nextSort) ? nextSort : 'newest';
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (normalized === 'newest') next.delete('sort');
      else next.set('sort', normalized);
      next.delete('page');
      return next;
    });
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('search');
      next.delete('page');
      return next;
    });
  };

  const resetAllFilters = () => {
    setSearchInput('');
    setSearchParams(new URLSearchParams());
  };

  const handlePageChange = (nextPage) => {
    if (nextPage === currentPage || nextPage < 1) return;
    shouldScrollOnSuccessRef.current = true;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextPage === 1) next.delete('page');
      else next.set('page', String(nextPage));
      return next;
    });
  };

  const products =
    activeSeller && listingsState.sellerId === String(activeSeller.id) ? listingsState.items : [];
  const totalCount =
    activeSeller && listingsState.sellerId === String(activeSeller.id) ? listingsState.count : 0;
  const listingsError =
    activeSeller && listingsState.sellerId === String(activeSeller.id) ? listingsState.error : '';

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const rangeStart = totalCount === 0 || products.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd =
    totalCount === 0 || products.length === 0 ? 0 : Math.min(totalCount, rangeStart + products.length - 1);

  const hasActiveFilters = filterType !== 'ALL' || Boolean(urlSearch) || urlSort !== 'newest';

  const resultSummary = useMemo(() => {
    if (!activeSeller) return '';
    if (listingsLoading) return 'Loading listings...';
    if (listingsError) return 'Unable to load listing count';
    if (totalCount === 0) return '0 listings found';
    const noun = totalCount === 1 ? 'listing' : 'listings';
    return `${totalCount} ${noun} · Showing ${rangeStart}–${rangeEnd} of ${totalCount}`;
  }, [activeSeller, listingsLoading, listingsError, totalCount, rangeStart, rangeEnd]);

  const sellerInitial = activeSeller?.username?.charAt(0).toUpperCase() || 'S';

  return (
    <div className="container seller-profile-page">
      <div className="sp-top-nav">
        <button type="button" className="sp-back-btn" onClick={handleBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back</span>
        </button>
        <Link to="/marketplace" className="sp-marketplace-crumb">
          Browse Marketplace
        </Link>
      </div>

      {profileLoading ? (
        <>
          <div className="sp-header-skeleton" aria-busy="true" aria-label="Loading seller profile">
            <div className="sp-skeleton-row">
              <div className="skeleton sp-avatar-skeleton" />
              <div className="sp-header-lines">
                <div className="skeleton" style={{ height: '28px', width: '210px', maxWidth: '75%' }} />
                <div className="skeleton" style={{ height: '18px', width: '260px', maxWidth: '85%' }} />
                <div className="skeleton" style={{ height: '14px', width: '160px' }} />
              </div>
            </div>
          </div>

          <div className="sp-stats-grid">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="sp-stat-skeleton">
                <div className="skeleton" style={{ height: '14px', width: '48%' }} />
                <div className="skeleton" style={{ height: '30px', width: '34%', marginTop: '10px' }} />
              </div>
            ))}
          </div>
        </>
      ) : sellerNotFound ? (
        <div className="empty-state sp-state-card" role="status">
          <div className="empty-state-icon">
            <UserRound size={26} aria-hidden="true" />
          </div>
          <h1 className="empty-state-title">This seller profile is unavailable.</h1>
          <p className="empty-state-desc">
            The requested seller profile may have been removed or is not publicly available.
          </p>
          <Link to="/marketplace">
            <Button variant="primary">Back to Marketplace</Button>
          </Link>
        </div>
      ) : profileError ? (
        <div className="empty-state sp-state-card" role="alert">
          <div
            className="empty-state-icon"
            style={{ backgroundColor: 'var(--color-danger-bg)', color: 'var(--color-danger)' }}
          >
            <AlertCircle size={26} aria-hidden="true" />
          </div>
          <h1 className="empty-state-title">Unable to load seller profile</h1>
          <p className="empty-state-desc">{profileError}</p>
          <div className="empty-actions">
            <Button variant="primary" onClick={() => setProfileRetryNonce((n) => n + 1)}>
              Retry
            </Button>
            <Link to="/marketplace">
              <Button variant="outline">Back to Marketplace</Button>
            </Link>
          </div>
        </div>
      ) : activeSeller ? (
        <>
          <header className="sp-header-card">
            <div className="sp-identity-wrap">
              <div className="sp-avatar" aria-hidden="true">
                {sellerInitial}
              </div>
              <div className="sp-identity-copy">
                <div className="sp-eyebrow">Campus Seller Profile</div>
                <h1 className="sp-username">{activeSeller.username}</h1>

                <div className="sp-badges-row">
                  {activeSeller.is_student_verified ? (
                    <span className="sp-verified-badge">
                      <BadgeCheck size={14} aria-hidden="true" />
                      <span>University Email Verified</span>
                    </span>
                  ) : (
                    <span className="sp-unverified-label">Registered Student Seller</span>
                  )}

                  {activeSeller.university?.name && (
                    <span className="sp-uni-pill">{activeSeller.university.name}</span>
                  )}
                </div>

                <div className="sp-member-since">
                  <CalendarDays size={14} aria-hidden="true" />
                  <span>Member since {formatMemberSince(activeSeller.member_since)}</span>
                </div>
              </div>
            </div>

            <div className="sp-privacy-caption">
              Open any listing below for product details, chat, or listing-specific contact options.
            </div>
          </header>

          <section className="sp-stats-grid" aria-label="Seller active listing summary">
            <div className="sp-stat-card">
              <div className="sp-stat-top">
                <span className="sp-stat-label">Active Listings</span>
                <Package size={18} className="sp-stat-icon" aria-hidden="true" />
              </div>
              <div className="sp-stat-value">{activeSeller.listing_stats?.active ?? 0}</div>
            </div>

            <div className="sp-stat-card">
              <div className="sp-stat-top">
                <span className="sp-stat-label">For Sale</span>
                <ShoppingBag size={18} className="sp-stat-icon" aria-hidden="true" />
              </div>
              <div className="sp-stat-value">{activeSeller.listing_stats?.for_sale ?? 0}</div>
            </div>

            <div className="sp-stat-card">
              <div className="sp-stat-top">
                <span className="sp-stat-label">For Rent</span>
                <Store size={18} className="sp-stat-icon" aria-hidden="true" />
              </div>
              <div className="sp-stat-value">{activeSeller.listing_stats?.for_rent ?? 0}</div>
            </div>
          </section>

          <section className="sp-listings-section" ref={listingsSectionRef} aria-labelledby="sp-listings-heading">
            <div className="sp-listings-bar">
              <div>
                <h2 id="sp-listings-heading" className="sp-section-heading">
                  Available Listings
                </h2>
                <p className="sp-result-summary" aria-live="polite">
                  {resultSummary}
                </p>
              </div>

              <div className="sp-controls-row">
                <div className="sp-type-tabs" role="group" aria-label="Filter by listing type">
                  <button
                    type="button"
                    className={`sp-type-tab ${filterType === 'ALL' ? 'active' : ''}`}
                    onClick={() => handleTypeSelect('ALL')}
                  >
                    All Listings
                  </button>
                  <button
                    type="button"
                    className={`sp-type-tab ${filterType === 'SELL' ? 'active' : ''}`}
                    onClick={() => handleTypeSelect('SELL')}
                  >
                    For Sale
                  </button>
                  <button
                    type="button"
                    className={`sp-type-tab ${filterType === 'RENT' ? 'active' : ''}`}
                    onClick={() => handleTypeSelect('RENT')}
                  >
                    For Rent
                  </button>
                </div>

                <div className="sp-search-sort-wrap">
                  <div className="sp-search-box">
                    <Search size={15} className="sp-search-icon" aria-hidden="true" />
                    <input
                      type="search"
                      placeholder="Search seller's listings..."
                      aria-label="Search seller's listings"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                    />
                    {searchInput && (
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        className="sp-clear-search-btn"
                        aria-label="Clear search"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <select
                    aria-label="Sort seller listings"
                    className="field-control sp-sort-select"
                    value={urlSort}
                    onChange={(e) => handleSortChange(e.target.value)}
                  >
                    <option value="newest">Newest First</option>
                    <option value="lowest_price">Price: Low to High</option>
                    <option value="highest_price">Price: High to Low</option>
                  </select>
                </div>
              </div>
            </div>

            {wishlistFeedback?.type === 'error' && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
                <AlertCircle size={16} aria-hidden="true" />
                <span style={{ flex: 1 }}>{wishlistFeedback.message}</span>
                <button
                  type="button"
                  className="sp-clear-search-btn"
                  onClick={() => setWishlistFeedback(null)}
                  aria-label="Dismiss error"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            )}

            {listingsLoading ? (
              <div className="product-grid" aria-busy="true" aria-label="Loading seller listings">
                {Array.from({ length: SKELETON_COUNT }).map((_, idx) => (
                  <div key={idx} className="product-skeleton-card">
                    <div className="skeleton product-skeleton-img" />
                    <div className="product-skeleton-body">
                      <div className="skeleton" style={{ height: '14px', width: '42%' }} />
                      <div className="skeleton" style={{ height: '20px', width: '85%' }} />
                      <div className="skeleton" style={{ height: '22px', width: '38%' }} />
                      <div className="skeleton" style={{ height: '12px', width: '60%', marginTop: '8px' }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : listingsError ? (
              <div className="empty-state" role="alert">
                <div
                  className="empty-state-icon"
                  style={{ backgroundColor: 'var(--color-danger-bg)', color: 'var(--color-danger)' }}
                >
                  <AlertCircle size={24} aria-hidden="true" />
                </div>
                <h3 className="empty-state-title">Unable to load seller listings</h3>
                <p className="empty-state-desc">{listingsError}</p>
                <Button variant="primary" onClick={() => setListingsRetryNonce((n) => n + 1)}>
                  Retry
                </Button>
              </div>
            ) : products.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <PackageOpen size={24} aria-hidden="true" />
                </div>
                <h3 className="empty-state-title">
                  {hasActiveFilters ? 'No matching listings' : 'No active listings right now'}
                </h3>
                <p className="empty-state-desc">
                  {hasActiveFilters
                    ? 'No listings match your current filters.'
                    : "This seller doesn't have any available listings right now."}
                </p>
                <div className="empty-actions">
                  {hasActiveFilters ? (
                    <Button variant="outline" onClick={resetAllFilters}>
                      Reset Filters
                    </Button>
                  ) : (
                    <Link to="/marketplace">
                      <Button variant="primary">Explore Marketplace</Button>
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="product-grid">
                  {products.map((product) => (
                    <ListingCard
                      key={product.id}
                      product={product}
                      isImageBroken={Boolean(brokenImages[product.id])}
                      onImageError={(pid) =>
                        setBrokenImages((prev) => ({
                          ...prev,
                          [pid]: true,
                        }))
                      }
                      onWishlistFeedback={setWishlistFeedback}
                      showSellerLink={false}
                    />
                  ))}
                </div>

                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={handlePageChange}
                  disabled={listingsLoading}
                  ariaLabel={`${activeSeller.username} listings pagination`}
                />
              </>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
