import React, { useState, useEffect, useRef, useMemo } from 'react';
import { api } from '../../services/api';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  X,
  SlidersHorizontal,
  Image as ImageIcon,
  AlertCircle,
  PackageOpen,
  User,
  Clock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { categories } from '../../data/categories';
import WishlistButton from '../../components/WishlistButton';
import Pagination from '../../components/Pagination';
import './Marketplace.css';

const PAGE_SIZE = 12;
const SKELETON_COUNT = 12;
const ALLOWED_SORTS = new Set(['newest', 'lowest_price', 'highest_price']);

function parsePageParam(rawValue) {
  if (!rawValue) return 1;
  const trimmed = String(rawValue).trim();
  if (!/^\d+$/.test(trimmed)) return 1;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export default function Marketplace() {
  const [products, setProducts] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [brokenImages, setBrokenImages] = useState({});
  const [wishlistFeedback, setWishlistFeedback] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const [searchParams, setSearchParams] = useSearchParams();

  // Derive committed query state directly from URL searchParams
  const rawCatParam = searchParams.get('cat') || 'ALL';
  const isTypeShorthand = rawCatParam.toUpperCase() === 'RENT' || rawCatParam.toUpperCase() === 'SELL';
  const activeCategory = isTypeShorthand ? 'ALL' : rawCatParam;
  const rawTypeParam = searchParams.get('type');
  const filterType = rawTypeParam
    ? rawTypeParam.toUpperCase()
    : isTypeShorthand
      ? rawCatParam.toUpperCase()
      : 'ALL';

  const urlSearch = (searchParams.get('search') || '').trim();
  const urlMinPrice = (searchParams.get('min_price') || '').trim();
  const urlMaxPrice = (searchParams.get('max_price') || '').trim();
  const rawSort = (searchParams.get('sort') || 'newest').trim().toLowerCase();
  const urlSort = ALLOWED_SORTS.has(rawSort) ? rawSort : 'newest';
  const currentPage = parsePageParam(searchParams.get('page'));

  // Controlled text inputs synced with external URL navigation (Back/Forward/Reset)
  const urlInputsKey = `${urlSearch}\u0000${urlMinPrice}\u0000${urlMaxPrice}`;
  const [syncedInputsKey, setSyncedInputsKey] = useState(urlInputsKey);
  const [searchInput, setSearchInput] = useState(urlSearch);
  const [minPriceInput, setMinPriceInput] = useState(urlMinPrice);
  const [maxPriceInput, setMaxPriceInput] = useState(urlMaxPrice);

  if (syncedInputsKey !== urlInputsKey) {
    setSyncedInputsKey(urlInputsKey);
    if (searchInput.trim() !== urlSearch) {
      setSearchInput(urlSearch);
    }
    if (String(minPriceInput).trim() !== urlMinPrice) {
      setMinPriceInput(urlMinPrice);
    }
    if (String(maxPriceInput).trim() !== urlMaxPrice) {
      setMaxPriceInput(urlMaxPrice);
    }
  }

  const requestSeqRef = useRef(0);
  const lastRecoveredKeyRef = useRef('');
  const shouldScrollOnSuccessRef = useRef(false);
  const resultsTopRef = useRef(null);

  // Debounce typed search and price inputs into URL params (replace: true to avoid history spam)
  useEffect(() => {
    const normalizedSearch = searchInput.trim();
    const normalizedMin = String(minPriceInput).trim();
    const normalizedMax = String(maxPriceInput).trim();

    if (
      normalizedSearch === urlSearch &&
      normalizedMin === urlMinPrice &&
      normalizedMax === urlMaxPrice
    ) {
      return undefined;
    }

    const timer = setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (normalizedSearch) next.set('search', normalizedSearch);
          else next.delete('search');

          if (normalizedMin) next.set('min_price', normalizedMin);
          else next.delete('min_price');

          if (normalizedMax) next.set('max_price', normalizedMax);
          else next.delete('max_price');

          next.delete('page');
          return next;
        },
        { replace: true }
      );
    }, 300);

    return () => clearTimeout(timer);
  }, [searchInput, minPriceInput, maxPriceInput, urlSearch, urlMinPrice, urlMaxPrice, setSearchParams]);

  // Single managed fetch effect with AbortController and request-sequence protection
  useEffect(() => {
    const controller = new AbortController();
    const requestId = ++requestSeqRef.current;

    const loadPage = async () => {
      try {
        setLoading(true);
        setError('');

        const data = await api.getProducts(
          {
            page: currentPage,
            page_size: PAGE_SIZE,
            category: activeCategory,
            listing_type: filterType,
            search: urlSearch,
            min_price: urlMinPrice,
            max_price: urlMaxPrice,
            sort: urlSort,
          },
          { signal: controller.signal }
        );

        if (controller.signal.aborted || requestId !== requestSeqRef.current) {
          return;
        }

        const items = Array.isArray(data?.results) ? data.results : [];
        const count = typeof data?.count === 'number' ? data.count : items.length;

        // Bounded recovery if page exceeded total available pages cleanly
        if (currentPage > 1 && count > 0 && items.length === 0) {
          const maxValidPage = Math.max(1, Math.ceil(count / PAGE_SIZE));
          const recoveryKey = `empty-page:${currentPage}:${activeCategory}:${filterType}:${urlSearch}:${urlMinPrice}:${urlMaxPrice}:${urlSort}`;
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
        setProducts(items);
        setTotalCount(count);

        if (shouldScrollOnSuccessRef.current) {
          shouldScrollOnSuccessRef.current = false;
          const targetEl = resultsTopRef.current;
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
        if (err?.name === 'AbortError' || controller.signal.aborted || requestId !== requestSeqRef.current) {
          return;
        }

        // Handle HTTP 404 (out-of-range page after deletions/edits or invalid URL page) gracefully once
        if (err?.status === 404 && currentPage > 1) {
          const recoveryKey = `404:${currentPage}:${activeCategory}:${filterType}:${urlSearch}:${urlMinPrice}:${urlMaxPrice}:${urlSort}`;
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

        const msg =
          err?.min_price?.[0] ||
          err?.max_price?.[0] ||
          err?.listing_type?.[0] ||
          err?.page_size?.[0] ||
          err?.detail ||
          err?.error ||
          'Failed to load marketplace listings.';
        setError(Array.isArray(msg) ? msg[0] : String(msg));
        setProducts([]);
        setTotalCount(0);
      } finally {
        if (requestId === requestSeqRef.current && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    loadPage();

    return () => {
      controller.abort();
    };
  }, [activeCategory, filterType, urlSearch, urlMinPrice, urlMaxPrice, urlSort, currentPage, retryNonce, setSearchParams]);

  const handleCategorySelect = (catName) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (catName === 'ALL') next.delete('cat');
      else next.set('cat', catName);
      next.delete('page');
      return next;
    });
  };

  const handleTypeSelect = (nextType) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (isTypeShorthand) {
        next.delete('cat');
      }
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

  const handleClearPriceRange = () => {
    setMinPriceInput('');
    setMaxPriceInput('');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('min_price');
      next.delete('max_price');
      next.delete('page');
      return next;
    });
  };

  const resetAllFilters = () => {
    setSearchInput('');
    setMinPriceInput('');
    setMaxPriceInput('');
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

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const rangeStart = totalCount === 0 || products.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd =
    totalCount === 0 || products.length === 0 ? 0 : Math.min(totalCount, rangeStart + products.length - 1);

  const hasActiveFilters =
    activeCategory !== 'ALL' ||
    filterType !== 'ALL' ||
    Boolean(urlSearch) ||
    Boolean(urlMinPrice) ||
    Boolean(urlMaxPrice) ||
    urlSort !== 'newest';

  const resultSummaryText = useMemo(() => {
    if (loading) return 'Loading listings...';
    if (error) return 'Unable to load listing count';
    if (totalCount === 0) return '0 listings found';
    const noun = totalCount === 1 ? 'listing' : 'listings';
    return `${totalCount.toLocaleString('en-IN')} ${noun} found · Showing ${rangeStart}–${rangeEnd} of ${totalCount.toLocaleString('en-IN')}`;
  }, [loading, error, totalCount, rangeStart, rangeEnd]);

  const pageHeading =
    filterType === 'RENT' ? 'Campus Rentals' : filterType === 'SELL' ? 'Campus Buy & Sell' : 'Marketplace';

  return (
    <div className="container marketplace-page" ref={resultsTopRef}>
      <div className="marketplace-top-bar">
        <div>
          <h1 className="marketplace-heading">{pageHeading}</h1>
          <p className="marketplace-subheading" aria-live="polite">
            {resultSummaryText}
          </p>
        </div>

        <div className="marketplace-top-actions">
          <button
            type="button"
            className="mobile-filter-toggle"
            aria-expanded={mobileFiltersOpen}
            aria-controls="marketplace-filters-panel"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>Filters</span>
            {mobileFiltersOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          <Link to="/sell" className="marketplace-sell-cta">
            <Button variant="primary" size="sm">
              Post a Listing
            </Button>
          </Link>
        </div>
      </div>

      {/* Mobile Category Quick Pills */}
      <div className="mobile-category-bar" aria-label="Quick category filter">
        <button
          type="button"
          className={`mobile-cat-pill ${activeCategory === 'ALL' ? 'active' : ''}`}
          onClick={() => handleCategorySelect('ALL')}
        >
          All
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`mobile-cat-pill ${activeCategory.toLowerCase() === c.name.toLowerCase() ? 'active' : ''}`}
            onClick={() => handleCategorySelect(c.name)}
          >
            {c.name}
          </button>
        ))}
      </div>

      <div className="marketplace-layout">
        <aside
          id="marketplace-filters-panel"
          className={`marketplace-sidebar ${mobileFiltersOpen ? 'mobile-open' : ''}`}
          aria-label="Filter listings"
        >
          <div className="sidebar-header">
            <div className="sidebar-title-wrap">
              <SlidersHorizontal size={16} aria-hidden="true" />
              <h2>Filters</h2>
            </div>
            {(hasActiveFilters || Boolean(searchInput) || Boolean(minPriceInput) || Boolean(maxPriceInput)) && (
              <button type="button" className="reset-filters-btn" onClick={resetAllFilters}>
                Reset all
              </button>
            )}
          </div>

          <search className="filter-group">
            <label htmlFor="mp-search" className="filter-label">
              Search
            </label>
            <div className="search-box">
              <Search size={15} className="search-box-icon" aria-hidden="true" />
              <input
                id="mp-search"
                type="search"
                placeholder="Title or keyword..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="clear-search-btn"
                  aria-label="Clear search"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </search>

          <div className="filter-group">
            <span className="filter-label">Listing Type</span>
            <div className="type-segmented" role="group" aria-label="Listing type">
              <button
                type="button"
                className={`type-seg-btn ${filterType === 'ALL' ? 'active' : ''}`}
                onClick={() => handleTypeSelect('ALL')}
              >
                All
              </button>
              <button
                type="button"
                className={`type-seg-btn ${filterType === 'SELL' ? 'active' : ''}`}
                onClick={() => handleTypeSelect('SELL')}
              >
                Buy
              </button>
              <button
                type="button"
                className={`type-seg-btn ${filterType === 'RENT' ? 'active' : ''}`}
                onClick={() => handleTypeSelect('RENT')}
              >
                Rent
              </button>
            </div>
          </div>

          <div className="filter-group">
            <span className="filter-label">Price Range (₹)</span>
            <div className="price-range-inputs">
              <input
                type="number"
                min="0"
                placeholder="Min"
                aria-label="Minimum price"
                className="field-control price-range-input"
                value={minPriceInput}
                onChange={(e) => setMinPriceInput(e.target.value)}
              />
              <span className="price-range-sep" aria-hidden="true">
                –
              </span>
              <input
                type="number"
                min="0"
                placeholder="Max"
                aria-label="Maximum price"
                className="field-control price-range-input"
                value={maxPriceInput}
                onChange={(e) => setMaxPriceInput(e.target.value)}
              />
            </div>
          </div>

          <div className="filter-group">
            <label htmlFor="mp-sort" className="filter-label">
              Sort By
            </label>
            <select
              id="mp-sort"
              className="field-control sort-select"
              value={urlSort}
              onChange={(e) => handleSortChange(e.target.value)}
            >
              <option value="newest">Newest First</option>
              <option value="lowest_price">Price: Low to High</option>
              <option value="highest_price">Price: High to Low</option>
            </select>
          </div>

          <div className="filter-group">
            <span className="filter-label">Categories ({categories.length})</span>
            <div className="category-filter-list">
              <button
                type="button"
                className={`cat-sidebar-btn ${activeCategory === 'ALL' ? 'active' : ''}`}
                onClick={() => handleCategorySelect('ALL')}
              >
                <span>All Categories</span>
              </button>
              {categories.map((c) => {
                const isSelected = activeCategory.toLowerCase() === c.name.toLowerCase();
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`cat-sidebar-btn ${isSelected ? 'active' : ''}`}
                    onClick={() => handleCategorySelect(c.name)}
                  >
                    <span className="cat-sidebar-name">{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <section className="marketplace-main" aria-label="Marketplace listings">
          {wishlistFeedback?.type === 'error' && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
              <AlertCircle size={16} aria-hidden="true" />
              <span style={{ flex: 1 }}>{wishlistFeedback.message}</span>
              <button
                type="button"
                className="chip-remove-btn"
                onClick={() => setWishlistFeedback(null)}
                aria-label="Dismiss error"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}

          {hasActiveFilters && (
            <div className="active-filters-row">
              {activeCategory !== 'ALL' && (
                <span className="active-filter-chip">
                  <span>{activeCategory}</span>
                  <button
                    type="button"
                    onClick={() => handleCategorySelect('ALL')}
                    className="chip-remove-btn"
                    aria-label={`Remove ${activeCategory} filter`}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </span>
              )}
              {filterType !== 'ALL' && (
                <span className="active-filter-chip">
                  <span>{filterType === 'RENT' ? 'Rentals' : 'For Sale'}</span>
                  <button
                    type="button"
                    onClick={() => handleTypeSelect('ALL')}
                    className="chip-remove-btn"
                    aria-label="Remove listing type filter"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </span>
              )}
              {urlSearch && (
                <span className="active-filter-chip">
                  <span>“{urlSearch}”</span>
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="chip-remove-btn"
                    aria-label="Clear search filter"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </span>
              )}
              {(urlMinPrice || urlMaxPrice) && (
                <span className="active-filter-chip">
                  <span>
                    {urlMinPrice ? `₹${urlMinPrice}` : '₹0'} – {urlMaxPrice ? `₹${urlMaxPrice}` : 'Any'}
                  </span>
                  <button
                    type="button"
                    onClick={handleClearPriceRange}
                    className="chip-remove-btn"
                    aria-label="Clear price filter"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </span>
              )}
              {urlSort !== 'newest' && (
                <span className="active-filter-chip">
                  <span>{urlSort === 'lowest_price' ? 'Lowest Price' : 'Highest Price'}</span>
                  <button
                    type="button"
                    onClick={() => handleSortChange('newest')}
                    className="chip-remove-btn"
                    aria-label="Reset sort order"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </span>
              )}
            </div>
          )}

          {loading ? (
            <div className="product-grid" aria-busy="true" aria-label="Loading listings">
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
          ) : error ? (
            <div className="empty-state" role="alert">
              <div
                className="empty-state-icon"
                style={{ backgroundColor: 'var(--color-danger-bg)', color: 'var(--color-danger)' }}
              >
                <AlertCircle size={24} aria-hidden="true" />
              </div>
              <h2 className="empty-state-title">Unable to load listings</h2>
              <p className="empty-state-desc">{error}</p>
              <Button variant="primary" onClick={() => setRetryNonce((n) => n + 1)}>
                Try Again
              </Button>
            </div>
          ) : products.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                <PackageOpen size={24} aria-hidden="true" />
              </div>
              <h2 className="empty-state-title">
                {hasActiveFilters ? 'No matching listings' : 'No listings found'}
              </h2>
              <p className="empty-state-desc">
                {hasActiveFilters
                  ? 'No listings match your current filters.'
                  : 'There are no active campus listings right now. Be the first to post one!'}
              </p>
              <div className="empty-actions">
                <Link to="/sell">
                  <Button variant="primary">Post a Listing</Button>
                </Link>
                {hasActiveFilters && (
                  <Button variant="outline" onClick={resetAllFilters}>
                    Reset Filters
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="product-grid">
                {products.map((product) => (
                  <div key={product.id} className="product-card-wrapper">
                    <WishlistButton
                      listingId={product.id}
                      sellerId={product.seller_id}
                      variant="icon"
                      className="product-card-wishlist-btn"
                      onFeedback={setWishlistFeedback}
                    />
                    <Link to={`/product/${product.id}`} className="product-card-link">
                      <Card className="product-card">
                        <div className="product-image-wrap">
                          {product.image_url && !brokenImages[product.id] ? (
                            <img
                              src={product.image_url}
                              alt={product.title}
                              className="product-image"
                              loading="lazy"
                              decoding="async"
                              onError={() =>
                                setBrokenImages((prev) => ({
                                  ...prev,
                                  [product.id]: true,
                                }))
                              }
                            />
                          ) : (
                            <div className="product-image-placeholder">
                              <ImageIcon size={26} aria-hidden="true" />
                              <span>No photo added</span>
                            </div>
                          )}
                          <Badge type={product.type.toLowerCase()} className="badge-overlay">
                            {product.type}
                          </Badge>
                        </div>

                        <div className="product-info">
                          <span className="product-cat-label">{product.category}</span>
                          <h3 className="product-title" title={product.title}>
                            {product.title}
                          </h3>
                          <p className="product-price">
                            ₹
                            {Number(
                              product.type === 'RENT' ? product.rentalPrice : product.price
                            ).toLocaleString('en-IN')}
                            {product.type === 'RENT' && <span className="price-unit"> /day</span>}
                          </p>
                          <div className="product-meta">
                            <span className="product-meta-item">
                              <User size={13} aria-hidden="true" />
                              {product.seller_username || product.campus}
                            </span>
                            <span className="product-meta-item">
                              <Clock size={13} aria-hidden="true" />
                              {product.postedAt}
                            </span>
                          </div>
                        </div>
                      </Card>
                    </Link>
                  </div>
                ))}
              </div>

              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={handlePageChange}
                disabled={loading}
                ariaLabel={
                  filterType === 'RENT'
                    ? 'Rentals pagination'
                    : filterType === 'SELL'
                      ? 'Buy and sell pagination'
                      : 'Marketplace pagination'
                }
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
