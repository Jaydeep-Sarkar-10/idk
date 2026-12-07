import React, { useState, useEffect, useCallback } from 'react';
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
import './Marketplace.css';

const SKELETON_COUNT = 6;

export default function Marketplace() {
  const [products, setProducts] = useState([]);
  const [brokenImages, setBrokenImages] = useState({});
  const [wishlistFeedback, setWishlistFeedback] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
  const rawCatParam = searchParams.get('cat') || 'ALL';
  const isTypeShorthand = rawCatParam.toUpperCase() === 'RENT' || rawCatParam.toUpperCase() === 'SELL';
  const activeCategory = isTypeShorthand ? 'ALL' : rawCatParam;
  const rawTypeParam = searchParams.get('type');
  const filterType = rawTypeParam
    ? rawTypeParam.toUpperCase()
    : isTypeShorthand
      ? rawCatParam.toUpperCase()
      : 'ALL';

  const [search, setSearch] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sort, setSort] = useState('newest');

  const fetchListings = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const items = await api.getProducts({
        category: activeCategory,
        listing_type: filterType,
        search,
        min_price: minPrice,
        max_price: maxPrice,
        sort,
      });
      setProducts(items);
    } catch (err) {
      console.error('Failed to load listings:', err);
      setError(err?.detail || err?.error || 'Failed to load marketplace listings.');
    } finally {
      setLoading(false);
    }
  }, [activeCategory, filterType, search, minPrice, maxPrice, sort]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchListings();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchListings]);

  const handleCategorySelect = (catName) => {
    const nextParams = new URLSearchParams(searchParams);
    if (catName === 'ALL') {
      nextParams.delete('cat');
    } else {
      nextParams.set('cat', catName);
    }
    setSearchParams(nextParams);
  };

  const handleTypeSelect = (nextType) => {
    const nextParams = new URLSearchParams(searchParams);
    if (isTypeShorthand) {
      nextParams.delete('cat');
    }
    if (nextType === 'ALL') {
      nextParams.delete('type');
    } else {
      nextParams.set('type', nextType);
    }
    setSearchParams(nextParams);
  };

  const resetAllFilters = () => {
    setSearch('');
    setMinPrice('');
    setMaxPrice('');
    setSort('newest');
    setSearchParams(new URLSearchParams());
  };

  const hasActiveFilters =
    activeCategory !== 'ALL' ||
    filterType !== 'ALL' ||
    Boolean(search) ||
    Boolean(minPrice) ||
    Boolean(maxPrice) ||
    sort !== 'newest';

  const pageHeading =
    filterType === 'RENT' ? 'Campus Rentals' : filterType === 'SELL' ? 'Campus Buy & Sell' : 'Marketplace';

  return (
    <div className="container marketplace-page">
      <div className="marketplace-top-bar">
        <div>
          <h1 className="marketplace-heading">{pageHeading}</h1>
          <p className="marketplace-subheading">
            {loading
              ? 'Loading listings...'
              : `${products.length} ${products.length === 1 ? 'listing' : 'listings'} available`}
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
            {hasActiveFilters && (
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
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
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
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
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
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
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
              value={sort}
              onChange={(e) => setSort(e.target.value)}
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
              {search && (
                <span className="active-filter-chip">
                  <span>“{search}”</span>
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="chip-remove-btn"
                    aria-label="Clear search filter"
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
              <Button variant="primary" onClick={fetchListings}>
                Try Again
              </Button>
            </div>
          ) : products.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                <PackageOpen size={24} aria-hidden="true" />
              </div>
              <h2 className="empty-state-title">No listings found</h2>
              <p className="empty-state-desc">
                {activeCategory !== 'ALL'
                  ? `There are no active listings in "${activeCategory}" right now.`
                  : 'No listings match your current search or filter criteria.'}
              </p>
              <div className="empty-actions">
                <Link to="/sell">
                  <Button variant="primary">Post a Listing</Button>
                </Link>
                {hasActiveFilters && (
                  <Button variant="outline" onClick={resetAllFilters}>
                    Clear Filters
                  </Button>
                )}
              </div>
            </div>
          ) : (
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
          )}
        </section>
      </div>
    </div>
  );
}
