import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Heart,
  Search,
  Package,
  Image as ImageIcon,
  AlertCircle,
  CheckCircle2,
  X,
} from 'lucide-react';
import { listingsAPI } from '../../api/listings';
import { useWishlist } from '../../context/useWishlist';
import { Button, Badge, Input, Select, Tabs, PageHeader } from '../../components/common';
import './Wishlist.css';

const AVAILABILITY_FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'AVAILABLE', label: 'Available' },
  { key: 'UNAVAILABLE', label: 'Unavailable' },
];

const getUnavailableStatusLabel = (statusValue) => {
  if (statusValue === 'SOLD') return 'Sold';
  if (statusValue === 'RENTED') return 'Rented';
  return 'Unavailable';
};

const formatSavedDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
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
      setError(err?.detail || err?.error || 'Unable to load your saved items.');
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
        setError(err?.detail || err?.error || 'Unable to load your saved items.');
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

  const counts = useMemo(() => {
    const available = items.filter((item) => item.is_available).length;
    return { ALL: items.length, AVAILABLE: available, UNAVAILABLE: items.length - available };
  }, [items]);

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
      if (sortBy === 'oldest') return new Date(a.saved_at) - new Date(b.saved_at);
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
      setFeedback(`Removed "${entry.title || 'item'}".`);
    } else if (result.error) {
      setError(result.error);
    }
  };

  return (
    <div className="container wishlist-page">
      <PageHeader
        title="Saved items"
        subtitle={!loading && !error ? `${counts.ALL} saved · ${counts.AVAILABLE} available` : undefined}
        actions={
          <Link to="/marketplace" className="wl-browse-link">
            Browse marketplace
          </Link>
        }
      />

      {feedback && (
        <div className="alert alert-success wl-banner" role="status">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span style={{ flex: 1 }}>{feedback}</span>
          <button type="button" className="wl-dismiss-btn" onClick={() => setFeedback('')} aria-label="Dismiss">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div className="alert alert-error wl-banner" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span style={{ flex: 1 }}>{error}</span>
          <Button variant="outline" size="sm" onClick={loadWishlist}>
            Retry
          </Button>
        </div>
      )}

      <Tabs
        items={AVAILABILITY_FILTERS.map((af) => ({
          key: af.key,
          label: af.label,
          count: counts[af.key] ?? 0,
        }))}
        activeKey={availabilityFilter}
        onChange={setAvailabilityFilter}
        ariaLabel="Filter by availability"
        className="wl-tabs"
      />

      <div className="wl-toolbar">
        <div className="wl-search-wrap">
          <Input
            type="search"
            icon={Search}
            placeholder="Search saved items..."
            aria-label="Search saved items"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch('')}
            clearLabel="Clear search"
          />
        </div>

        <div className="wl-toolbar-selects">
          <Select
            className="wl-select"
            aria-label="Filter by listing type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="ALL">All types</option>
            <option value="SELL">For sale</option>
            <option value="RENT">Rentals</option>
          </Select>

          <Select
            className="wl-select"
            aria-label="Sort saved items"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="recent">Recently saved</option>
            <option value="oldest">Oldest saved</option>
            <option value="price_asc">Price: Low–High</option>
            <option value="price_desc">Price: High–Low</option>
          </Select>

          {hasActiveFilters && (
            <button type="button" className="wl-reset-btn" onClick={handleResetFilters}>
              Reset
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="product-grid" aria-busy="true" aria-label="Loading saved items">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="product-skeleton-card">
              <div className="skeleton product-skeleton-img" />
              <div className="product-skeleton-body">
                <div className="skeleton" style={{ height: '18px', width: '38%' }} />
                <div className="skeleton" style={{ height: '15px', width: '82%' }} />
              </div>
            </div>
          ))}
        </div>
      ) : error && items.length === 0 ? null : items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Heart size={24} aria-hidden="true" />
          </div>
          <h2 className="empty-state-title">No saved items yet</h2>
          <p className="empty-state-desc">
            Tap the heart on any listing to keep track of it here.
          </p>
          <Link to="/marketplace">
            <Button variant="primary">Browse marketplace</Button>
          </Link>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="empty-state">
          <h2 className="empty-state-title">No matching saved items</h2>
          <p className="empty-state-desc">Try clearing your search or switching tabs.</p>
          <Button variant="outline" onClick={handleResetFilters}>
            Reset filters
          </Button>
        </div>
      ) : (
        <div className="wl-grid">
          {filteredItems.map((entry) => {
            const available = Boolean(entry.is_available);
            const showPhoto = Boolean(available && entry.image_url && !brokenImages[entry.listing_id]);
            const rawPrice = entry.listing_type === 'RENT' ? entry.rental_price : entry.price;
            const removing = isPending(entry.listing_id);

            return (
              <article key={entry.id} className={`wl-item ${available ? '' : 'unavailable'}`}>
                <div className="wl-media">
                  {showPhoto ? (
                    <img
                      src={entry.image_url}
                      alt={entry.title}
                      className="wl-img"
                      loading="lazy"
                      onError={() =>
                        setBrokenImages((prev) => ({
                          ...prev,
                          [entry.listing_id]: true,
                        }))
                      }
                    />
                  ) : (
                    <div className="wl-placeholder">
                      {available ? <ImageIcon size={22} /> : <Package size={22} />}
                      <span>{available ? 'No photo' : getUnavailableStatusLabel(entry.status)}</span>
                    </div>
                  )}

                  {entry.listing_type === 'RENT' && available && (
                    <Badge type="rent" className="wl-badge-overlay">
                      RENT
                    </Badge>
                  )}

                  {!available && (
                    <span className="wl-status-tag">{getUnavailableStatusLabel(entry.status)}</span>
                  )}
                </div>

                <div className="wl-info">
                  {available && rawPrice !== null && rawPrice !== undefined ? (
                    <p className="wl-price">
                      ₹{Number(rawPrice).toLocaleString('en-IN')}
                      {entry.listing_type === 'RENT' && <span className="wl-unit">/day</span>}
                    </p>
                  ) : (
                    <p className="wl-unavail-text">{getUnavailableStatusLabel(entry.status)}</p>
                  )}

                  <h2 className="wl-item-title">
                    {available ? (
                      <Link to={`/product/${entry.listing_id}`} className="wl-title-link">
                        {entry.title}
                      </Link>
                    ) : (
                      entry.title
                    )}
                  </h2>

                  <div className="wl-meta-row">
                    <span>Saved {formatSavedDate(entry.saved_at)}</span>
                    <button
                      type="button"
                      className="wl-remove-btn"
                      onClick={() => handleRemoveItem(entry)}
                      disabled={removing}
                      aria-label={`Remove ${entry.title} from saved items`}
                    >
                      {removing ? 'Removing…' : 'Remove'}
                    </button>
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
