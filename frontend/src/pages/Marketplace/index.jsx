import React, { useState, useEffect, useRef, useMemo } from 'react';
import { api } from '../../services/api';
import { Button, Input, Select, PageHeader } from '../../components/common';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Search,
  X,
  SlidersHorizontal,
  AlertCircle,
  PackageOpen,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { categories } from '../../data/categories';
import ListingCard from '../../components/ListingCard';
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
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const [searchParams, setSearchParams] = useSearchParams();

  // Derive committed query state directly from URL searchParams
  const rawCatParam = searchParams.get('cat') || 'ALL';
  const isTypeShorthand = rawCatParam.toUpperCase() === 'RENT' || rawCatParam.toUpperCase() === 'SELL';
  const activeCategory = isTypeShorthand ? 'ALL' : rawCatParam;
  const activeCondition = (searchParams.get('condition') || 'ALL').trim().toUpperCase();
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
            condition: activeCondition,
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
  }, [activeCategory, activeCondition, filterType, urlSearch, urlMinPrice, urlMaxPrice, urlSort, currentPage, retryNonce, setSearchParams]);

  const handleCategorySelect = (catName) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (catName === 'ALL') next.delete('cat');
      else next.set('cat', catName);
      next.delete('page');
      return next;
    });
  };

  const handleConditionSelect = (nextCondition) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextCondition === 'ALL') next.delete('condition');
      else next.set('condition', nextCondition);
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

  const hasActiveFilters =
    activeCategory !== 'ALL' ||
    activeCondition !== 'ALL' ||
    filterType !== 'ALL' ||
    Boolean(urlSearch) ||
    Boolean(urlMinPrice) ||
    Boolean(urlMaxPrice) ||
    urlSort !== 'newest';

  const resultSummaryText = useMemo(() => {
    if (loading) return 'Loading listings...';
    if (error) return 'Unable to load listing count';
    const noun = totalCount === 1 ? 'listing' : 'listings';
    return `${totalCount.toLocaleString('en-IN')} ${noun}`;
  }, [loading, error, totalCount]);

  const pageHeading =
    filterType === 'RENT' ? 'Rent' : filterType === 'SELL' ? 'Buy' : 'Marketplace';

  const selectedCatIndex = categories.findIndex(
    (c) => c.name.toLowerCase() === activeCategory.toLowerCase()
  );
  const effectiveShowAllCategories = showAllCategories || selectedCatIndex >= 6;
  const visibleCategories = effectiveShowAllCategories ? categories : categories.slice(0, 6);

  return (
    <div className="container marketplace-page" ref={resultsTopRef}>
      <Link to="/" className="marketplace-back-link">
        <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
        <span>Home</span>
      </Link>

      <PageHeader
        title={pageHeading}
        subtitle={resultSummaryText}
        actions={
          <button
            type="button"
            className="mobile-filter-toggle"
            aria-expanded={mobileFiltersOpen}
            aria-controls="marketplace-filters-panel"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
          >
            <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Filters</span>
            {mobileFiltersOpen ? <ChevronUp size={15} strokeWidth={1.75} /> : <ChevronDown size={15} strokeWidth={1.75} />}
          </button>
        }
      />

      <nav className="tabs-bar mp-type-tabs" aria-label="Marketplace sections">
        <button
          type="button"
          className={`tab-item ${filterType === 'ALL' ? 'active' : ''}`}
          aria-pressed={filterType === 'ALL'}
          onClick={() => handleTypeSelect('ALL')}
        >
          All
        </button>
        <button
          type="button"
          className={`tab-item ${filterType === 'SELL' ? 'active' : ''}`}
          aria-pressed={filterType === 'SELL'}
          onClick={() => handleTypeSelect('SELL')}
        >
          Buy
        </button>
        <button
          type="button"
          className={`tab-item ${filterType === 'RENT' ? 'active' : ''}`}
          aria-pressed={filterType === 'RENT'}
          onClick={() => handleTypeSelect('RENT')}
        >
          Rent
        </button>
        <Link to="/requests" className="tab-item">
          Requests
        </Link>
      </nav>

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

          <div className="filter-group">
            <span className="filter-label">Condition</span>
            <div className="mp-condition-tiles" role="group" aria-label="Item condition">
              {[
                { value: 'ALL', label: 'All' },
                { value: 'NEW', label: 'New' },
                { value: 'LIKE_NEW', label: 'Like new' },
                { value: 'GOOD', label: 'Good' },
                { value: 'FAIR', label: 'Fair' },
              ].map((tile) => (
                <button
                  key={tile.value}
                  type="button"
                  className={`mp-tile-btn ${activeCondition === tile.value ? 'active' : ''}`}
                  aria-pressed={activeCondition === tile.value}
                  onClick={() => handleConditionSelect(tile.value)}
                >
                  {tile.label}
                </button>
              ))}
            </div>
          </div>

          <search className="filter-group">
            <label htmlFor="mp-search" className="filter-label">
              Search
            </label>
            <Input
              id="mp-search"
              type="search"
              icon={Search}
              placeholder="Title or keyword..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onClear={handleClearSearch}
              clearLabel="Clear search"
            />
          </search>

          <div className="filter-group">
            <span className="filter-label">Price Range (₹)</span>
            <div className="price-range-inputs">
              <Input
                type="number"
                min="0"
                placeholder="Min"
                aria-label="Minimum price"
                className="price-range-input"
                value={minPriceInput}
                onChange={(e) => setMinPriceInput(e.target.value)}
              />
              <span className="price-range-sep" aria-hidden="true">
                –
              </span>
              <Input
                type="number"
                min="0"
                placeholder="Max"
                aria-label="Maximum price"
                className="price-range-input"
                value={maxPriceInput}
                onChange={(e) => setMaxPriceInput(e.target.value)}
              />
            </div>
          </div>

          <div className="filter-group">
            <label htmlFor="mp-sort" className="filter-label">
              Sort By
            </label>
            <Select
              id="mp-sort"
              className="sort-select"
              value={urlSort}
              onChange={(e) => handleSortChange(e.target.value)}
            >
              <option value="newest">Newest First</option>
              <option value="lowest_price">Price: Low to High</option>
              <option value="highest_price">Price: High to Low</option>
            </Select>
          </div>

          <div className="filter-group">
            <span className="filter-label">Categories</span>
            <div className="category-filter-list">
              <button
                type="button"
                className={`cat-sidebar-btn ${activeCategory === 'ALL' ? 'active' : ''}`}
                onClick={() => handleCategorySelect('ALL')}
              >
                <span>All Categories</span>
              </button>
              {visibleCategories.map((c) => {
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
              {categories.length > 6 && (
                <button
                  type="button"
                  className="cat-toggle-btn"
                  onClick={() => setShowAllCategories((prev) => !prev)}
                >
                  {effectiveShowAllCategories ? 'Show less' : `Show ${categories.length - 6} more`}
                </button>
              )}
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
                  <Button variant="primary" size="md">Post listing</Button>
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
                    showSellerLink
                  />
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
