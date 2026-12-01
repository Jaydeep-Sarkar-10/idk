import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, X, Sparkles, SlidersHorizontal, Image as ImageIcon, AlertCircle } from 'lucide-react';
import { categories } from '../../data/categories';
import './Marketplace.css';

export default function Marketplace() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  return (
    <div className="container marketplace">
      {/* Mobile Category Quick Filter Bar */}
      <div className="mobile-category-bar">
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

      <aside className="sidebar desktop-only">
        <div className="sidebar-header">
          <div className="sidebar-title-wrap">
            <SlidersHorizontal size={18} />
            <h3>Filters</h3>
          </div>
          {hasActiveFilters && (
            <button type="button" className="reset-filters-btn" onClick={resetAllFilters}>
              Reset
            </button>
          )}
        </div>

        <div className="filter-group">
          <label>Search Listings</label>
          <div className="search-box">
            <Search size={16} />
            <input
              type="text"
              placeholder="Search by title, keyword..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} className="clear-search-btn">
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="filter-group">
          <label>Transaction Type</label>
          <div className="filters">
            <Button
              variant={filterType === 'ALL' ? 'primary' : 'outline'}
              onClick={() => handleTypeSelect('ALL')}
              className="type-btn"
            >
              All
            </Button>
            <Button
              variant={filterType === 'SELL' ? 'primary' : 'outline'}
              onClick={() => handleTypeSelect('SELL')}
              className="type-btn"
            >
              Buy
            </Button>
            <Button
              variant={filterType === 'RENT' ? 'primary' : 'outline'}
              onClick={() => handleTypeSelect('RENT')}
              className="type-btn"
            >
              Rent
            </Button>
          </div>
        </div>

        <div className="filter-group">
          <label>Price Range (₹)</label>
          <div className="price-range-inputs">
            <input
              type="number"
              min="0"
              placeholder="Min"
              className="price-range-input"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
            />
            <span className="price-range-sep">-</span>
            <input
              type="number"
              min="0"
              placeholder="Max"
              className="price-range-input"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
            />
          </div>
        </div>

        <div className="filter-group">
          <label>Sort By</label>
          <select
            className="sort-select"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="newest">Newest First</option>
            <option value="lowest_price">Price: Low to High</option>
            <option value="highest_price">Price: High to Low</option>
          </select>
        </div>

        <div className="filter-group">
          <label>Categories ({categories.length})</label>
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

      <main className="marketplace-main">
        {/* Active Filters Bar */}
        {activeCategory !== 'ALL' && (
          <div className="active-filter-banner">
            <span className="active-filter-label">Filtered by category:</span>
            <span className="active-filter-chip">
              {activeCategory}
              <button
                type="button"
                onClick={() => handleCategorySelect('ALL')}
                className="chip-remove-btn"
                title="Remove filter"
              >
                <X size={14} />
              </button>
            </span>
          </div>
        )}

        {loading ? (
          <div className="empty-marketplace">
            <p>Loading campus listings...</p>
          </div>
        ) : error ? (
          <div className="empty-marketplace">
            <div className="empty-icon-box" style={{ background: '#fee2e2', color: '#b91c1c' }}>
              <AlertCircle size={32} />
            </div>
            <h3>Unable to load listings</h3>
            <p>{error}</p>
            <div className="empty-actions">
              <Button variant="primary" onClick={fetchListings}>
                Try Again
              </Button>
            </div>
          </div>
        ) : products.length === 0 ? (
          <div className="empty-marketplace">
            <div className="empty-icon-box">
              <Sparkles size={32} />
            </div>
            <h3>No items found</h3>
            <p>
              {activeCategory !== 'ALL'
                ? `No listings currently posted under "${activeCategory}".`
                : 'No products match your current filters.'}
            </p>
            <div className="empty-actions">
              <Link to="/sell">
                <Button variant="primary">Be First to Post in this Category</Button>
              </Link>
              {hasActiveFilters && (
                <Button variant="outline" onClick={resetAllFilters}>
                  View All Categories
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="product-grid">
            {products.map((product) => (
              <Link to={`/product/${product.id}`} key={product.id} className="product-card-link">
                <Card className="product-card">
                  <div className="product-image-wrap">
                    {product.images && product.images.length > 0 ? (
                      <img src={product.images[0]} alt={product.title} className="product-image" loading="lazy" />
                    ) : (
                      <div className="product-image-placeholder">
                        <ImageIcon size={32} />
                        <span>No Photo</span>
                      </div>
                    )}
                    <Badge type={product.type.toLowerCase()} className="badge-overlay">
                      {product.type}
                    </Badge>
                    <span className="product-cat-tag">{product.category}</span>
                  </div>
                  <div className="product-info">
                    <h4 className="product-title" title={product.title}>
                      {product.title}
                    </h4>
                    <p className="product-price">
                      ₹{product.type === 'RENT' ? product.rentalPrice : product.price}{' '}
                      {product.type === 'RENT' && <span className="price-unit">/day</span>}
                    </p>
                    <div className="product-meta">
                      <span>{product.seller_username || product.campus}</span>
                      <span>{product.postedAt}</span>
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
