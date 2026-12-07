import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Heart,
  ShoppingBag,
  Search,
  Filter,
  ArrowRight,
  Trash2,
  Package,
  Image as ImageIcon,
  AlertCircle,
  CheckCircle2,
  X,
} from 'lucide-react';
import { listingsAPI } from '../../api/listings';
import { useWishlist } from '../../context/useWishlist';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import '../MyListings/MyListings.css';
import './Wishlist.css';

const AVAILABILITY_FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'AVAILABLE', label: 'Available' },
  { key: 'UNAVAILABLE', label: 'Unavailable' },
];

const getUnavailableStatusLabel = (statusValue) => {
  if (statusValue === 'SOLD') return 'Sold';
  if (statusValue === 'RENTED') return 'Currently Rented';
  return 'Unavailable';
};

const formatSavedDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
};

export default function Wishlist() {
  const navigate = useNavigate();
  const { removeFromWishlist, refreshWishlistIds, isPending } = useWishlist();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [brokenImages, setBrokenImages] = useState({});

  const [search, setSearch] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('recent');

  const requestSeqRef = useRef(0);

  const loadWishlist = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    try {
      setLoading(true);
      setError('');
      const data = await listingsAPI.getWishlist();
      if (seq !== requestSeqRef.current) return;
      const list = Array.isArray(data?.results) ? data.results : [];
      setItems(list);
      refreshWishlistIds();
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      if (err?.status === 401) {
        navigate('/login', { state: { from: '/wishlist' }, replace: true });
        return;
      }
      setError(err?.detail || err?.error || 'Unable to load your Wishlist. Please try again.');
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [navigate, refreshWishlistIds]);

  useEffect(() => {
    let active = true;
    const seq = ++requestSeqRef.current;
    listingsAPI
      .getWishlist()
      .then((data) => {
        if (!active || seq !== requestSeqRef.current) return;
        const list = Array.isArray(data?.results) ? data.results : [];
        setItems(list);
        setError('');
      })
      .catch((err) => {
        if (!active || seq !== requestSeqRef.current) return;
        if (err?.status === 401) {
          navigate('/login', { state: { from: '/wishlist' }, replace: true });
          return;
        }
        setError(err?.detail || err?.error || 'Unable to load your Wishlist. Please try again.');
      })
      .finally(() => {
        if (active && seq === requestSeqRef.current) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [navigate]);

  const availableCount = useMemo(
    () => items.filter((item) => item.is_available).length,
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (availabilityFilter === 'AVAILABLE' && !item.is_available) return false;
      if (availabilityFilter === 'UNAVAILABLE' && item.is_available) return false;
      if (typeFilter !== 'ALL' && item.listing_type !== typeFilter) return false;
      if (q) {
        const hay = `${item.title || ''} ${item.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const getNumericPrice = (entry) => {
      if (!entry.is_available) return null;
      const raw = entry.listing_type === 'RENT' ? entry.rental_price : entry.price;
      const num = Number(raw);
      return Number.isNaN(num) ? null : num;
    };

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.saved_at) - new Date(b.saved_at);
      }
      if (sortBy === 'price_asc' || sortBy === 'price_desc') {
        const pa = getNumericPrice(a);
        const pb = getNumericPrice(b);
        if (pa === null && pb === null) return new Date(b.saved_at) - new Date(a.saved_at);
        if (pa === null) return 1;
        if (pb === null) return -1;
        return sortBy === 'price_asc' ? pa - pb : pb - pa;
      }
      return new Date(b.saved_at) - new Date(a.saved_at);
    });
  }, [items, search, availabilityFilter, typeFilter, sortBy]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    availabilityFilter !== 'ALL' ||
    typeFilter !== 'ALL' ||
    sortBy !== 'recent';

  const handleResetFilters = () => {
    setSearch('');
    setAvailabilityFilter('ALL');
    setTypeFilter('ALL');
    setSortBy('recent');
  };

  const handleRemoveItem = async (entry) => {
    setError('');
    setFeedback('');
    const result = await removeFromWishlist(entry.listing_id);
    if (result.ok) {
      setItems((prev) => prev.filter((it) => it.listing_id !== entry.listing_id));
      setFeedback(`Removed "${entry.title || 'item'}" from your Wishlist.`);
    } else if (result.error) {
      setError(result.error);
    }
  };

  return (
    <div className="container wishlist-page">
      <header className="wishlist-header">
        <div>
          <span className="wishlist-eyebrow">
            <Heart size={13} aria-hidden="true" />
            <span>Your Collection</span>
          </span>
          <h1 className="wishlist-title">My Wishlist</h1>
          <p className="wishlist-subtitle">
            Keep track of the campus finds you&apos;re interested in.
          </p>
        </div>

        <div className="wishlist-header-right">
          {!loading && !error && (
            <div className="wishlist-counts" aria-label="Wishlist summary">
              <span className="wishlist-count-pill">{items.length} Saved</span>
              <span className="wishlist-count-pill">{availableCount} Available</span>
            </div>
          )}
          <Link to="/marketplace" className="wishlist-shop-btn">
            <ShoppingBag size={15} aria-hidden="true" />
            <span>Continue Shopping</span>
          </Link>
        </div>
      </header>

      {feedback && (
        <div className="alert alert-success" role="status" style={{ marginBottom: 'var(--space-5)' }}>
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-5)' }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span style={{ flex: 1 }}>{error}</span>
          <Button variant="outline" size="sm" onClick={loadWishlist}>
            Retry
          </Button>
        </div>
      )}

      <section className="wishlist-controls" aria-label="Filter and sort saved listings">
        <div className="wishlist-controls-top">
          <div className="ml-search-wrap">
            <Search size={16} className="ml-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="ml-search-input"
              placeholder="Search saved items by title or category..."
              aria-label="Search wishlist"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="ml-search-clear"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <select
            className="field-control"
            aria-label="Filter by listing type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="ALL">All Types</option>
            <option value="SELL">Buy</option>
            <option value="RENT">Rent</option>
          </select>

          <select
            className="field-control"
            aria-label="Sort saved items"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="recent">Recently Saved</option>
            <option value="oldest">Oldest Saved</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>

        <div className="wishlist-controls-bottom">
          <div className="wishlist-filter-pills" role="group" aria-label="Filter by availability">
            {AVAILABILITY_FILTERS.map((af) => (
              <button
                key={af.key}
                type="button"
                className={`wishlist-pill-btn ${availabilityFilter === af.key ? 'active' : ''}`}
                onClick={() => setAvailabilityFilter(af.key)}
                aria-pressed={availabilityFilter === af.key}
              >
                {af.label}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button type="button" className="ml-reset-btn" onClick={handleResetFilters}>
              <X size={14} aria-hidden="true" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      </section>

      {loading ? (
        <div className="wishlist-grid" aria-busy="true" aria-label="Loading saved listings">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="skeleton wishlist-skeleton-card" />
          ))}
        </div>
      ) : error && items.length === 0 ? null : items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Heart size={26} aria-hidden="true" />
          </div>
          <h2 className="empty-state-title">Your Wishlist is empty.</h2>
          <p className="empty-state-desc">
            Save products you like and find them here whenever you&apos;re ready.
          </p>
          <Link to="/marketplace">
            <Button variant="primary">
              <span>Explore Marketplace</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Button>
          </Link>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Filter size={24} aria-hidden="true" />
          </div>
          <h2 className="empty-state-title">No saved listings match your filters.</h2>
          <p className="empty-state-desc">
            Try resetting your search or switching availability and listing-type filters.
          </p>
          <Button variant="outline" onClick={handleResetFilters}>
            Reset Filters
          </Button>
        </div>
      ) : (
        <div className="wishlist-grid">
          {filteredItems.map((entry) => {
            const available = Boolean(entry.is_available);
            const showPhoto = Boolean(available && entry.image_url && !brokenImages[entry.listing_id]);
            const rawPrice = entry.listing_type === 'RENT' ? entry.rental_price : entry.price;
            const removing = isPending(entry.listing_id);

            return (
              <article
                key={entry.id}
                className={`wishlist-card ${available ? '' : 'unavailable'}`.trim()}
              >
                <div className="wishlist-media">
                  {showPhoto ? (
                    <img
                      src={entry.image_url}
                      alt={entry.title}
                      className="wishlist-img"
                      loading="lazy"
                      onError={() =>
                        setBrokenImages((prev) => ({
                          ...prev,
                          [entry.listing_id]: true,
                        }))
                      }
                    />
                  ) : (
                    <div className="wishlist-placeholder">
                      {available ? (
                        <>
                          <ImageIcon size={24} aria-hidden="true" />
                          <span>No photo added</span>
                        </>
                      ) : (
                        <>
                          <Package size={24} aria-hidden="true" />
                          <span>{getUnavailableStatusLabel(entry.status)}</span>
                        </>
                      )}
                    </div>
                  )}

                  {entry.listing_type && (
                    <Badge type={entry.listing_type.toLowerCase()} className="wishlist-badge-overlay">
                      {entry.listing_type}
                    </Badge>
                  )}

                  <span className={`wishlist-status-overlay ${available ? 'available' : 'unavailable'}`}>
                    {available ? 'Available' : getUnavailableStatusLabel(entry.status)}
                  </span>
                </div>

                <div className="wishlist-body">
                  {entry.category && <span className="wishlist-cat">{entry.category}</span>}
                  <h2 className="wishlist-card-title">{entry.title}</h2>

                  {available && rawPrice !== null && rawPrice !== undefined ? (
                    <p className="wishlist-price">
                      ₹{Number(rawPrice).toLocaleString('en-IN')}
                      {entry.listing_type === 'RENT' && (
                        <span style={{ fontSize: '0.85rem', fontWeight: 600 }}> / day</span>
                      )}
                    </p>
                  ) : (
                    <p className="wishlist-unavailable-note">
                      This listing is currently {getUnavailableStatusLabel(entry.status).toLowerCase()}.
                    </p>
                  )}

                  <p className="wishlist-saved-date">Saved on {formatSavedDate(entry.saved_at)}</p>

                  <div className="wishlist-card-actions">
                    {available && (
                      <Link to={`/product/${entry.listing_id}`}>
                        <Button variant="primary" size="sm" type="button" className="wishlist-view-btn">
                          <span>View Listing</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </Button>
                      </Link>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={() => handleRemoveItem(entry)}
                      disabled={removing}
                      aria-label={`Remove ${entry.title} from Wishlist`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>{removing ? 'Removing...' : 'Remove'}</span>
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
