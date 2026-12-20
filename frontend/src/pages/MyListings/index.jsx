import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  Plus,
  Pencil,
  Eye,
  Trash2,
  Search,
  Filter,
  RefreshCw,
  Image as ImageIcon,
  Phone,
  CheckCircle2,
  Archive,
  AlertCircle,
  ArrowLeft,
  X,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { listingsAPI } from '../../api/listings';
import { mapListingToProduct } from '../../services/api';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import './MyListings.css';

const STATUS_FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'SOLD', label: 'Sold' },
  { key: 'RENTED', label: 'Rented' },
  { key: 'INACTIVE', label: 'Inactive' },
];

const getStatusTransitions = (listing) => {
  if (!listing) return [];
  if (listing.type === 'RENT') {
    if (listing.status === 'ACTIVE') {
      return [
        { status: 'RENTED', label: 'Mark as Rented' },
        { status: 'INACTIVE', label: 'Deactivate' },
      ];
    }
    if (listing.status === 'RENTED') {
      return [
        { status: 'ACTIVE', label: 'Mark Available' },
        { status: 'INACTIVE', label: 'Deactivate' },
      ];
    }
    return [{ status: 'ACTIVE', label: 'Activate Listing' }];
  }

  if (listing.status === 'ACTIVE') {
    return [
      { status: 'SOLD', label: 'Mark as Sold' },
      { status: 'INACTIVE', label: 'Deactivate' },
    ];
  }
  if (listing.status === 'SOLD') {
    return [
      { status: 'ACTIVE', label: 'Relist as Active' },
      { status: 'INACTIVE', label: 'Deactivate' },
    ];
  }
  return [{ status: 'ACTIVE', label: 'Activate Listing' }];
};

const formatDateShort = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
};

export default function MyListings() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(() => location.state?.feedback || '');
  const [brokenImages, setBrokenImages] = useState({});

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');

  const [statusPrompt, setStatusPrompt] = useState(null);
  const [statusBusyId, setStatusBusyId] = useState(null);
  const [deletePrompt, setDeletePrompt] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const statusDialogRef = useRef(null);
  const deleteDialogRef = useRef(null);
  const requestSeqRef = useRef(0);

  const fetchMyListings = useCallback(async ({ showSpinner = true } = {}) => {
    const seq = ++requestSeqRef.current;
    try {
      if (showSpinner) {
        setLoading(true);
        setError('');
      }
      const raw = await listingsAPI.getMyListings();
      if (seq !== requestSeqRef.current) return;
      const items = Array.isArray(raw) ? raw : raw?.results || [];
      setListings(items.map(mapListingToProduct));
      setError('');
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      if (err?.status === 401) {
        navigate('/login', { state: { from: '/my-listings' }, replace: true });
        return;
      }
      setError(err?.detail || err?.error || 'Unable to load your listings. Please try again.');
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [navigate]);

  useEffect(() => {
    let active = true;
    const seq = ++requestSeqRef.current;
    listingsAPI
      .getMyListings()
      .then((raw) => {
        if (!active || seq !== requestSeqRef.current) return;
        const items = Array.isArray(raw) ? raw : raw?.results || [];
        setListings(items.map(mapListingToProduct));
        setError('');
      })
      .catch((err) => {
        if (!active || seq !== requestSeqRef.current) return;
        if (err?.status === 401) {
          navigate('/login', { state: { from: '/my-listings' }, replace: true });
          return;
        }
        setError(err?.detail || err?.error || 'Unable to load your listings. Please try again.');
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

  useEffect(() => {
    const dialog = statusDialogRef.current;
    if (!dialog) return;
    if (statusPrompt && !dialog.open) dialog.showModal();
    else if (!statusPrompt && dialog.open) dialog.close();
  }, [statusPrompt]);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) return;
    if (deletePrompt && !dialog.open) dialog.showModal();
    else if (!deletePrompt && dialog.open) dialog.close();
  }, [deletePrompt]);

  // Statistics always computed across ALL owner listings, regardless of current filter
  const stats = useMemo(() => {
    const counts = {
      total: listings.length,
      active: 0,
      sold: 0,
      rented: 0,
      inactive: 0,
    };
    listings.forEach((item) => {
      if (item.status === 'ACTIVE') counts.active += 1;
      else if (item.status === 'SOLD') counts.sold += 1;
      else if (item.status === 'RENTED') counts.rented += 1;
      else if (item.status === 'INACTIVE') counts.inactive += 1;
    });
    return counts;
  }, [listings]);

  const filteredListings = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = listings.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (typeFilter !== 'ALL' && item.type !== typeFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.description} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const getEffectivePrice = (item) =>
      Number(item.type === 'RENT' ? item.rentalPrice : item.price) || 0;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.created_at) - new Date(b.created_at);
      }
      if (sortBy === 'updated') {
        return new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at);
      }
      if (sortBy === 'price_asc') {
        return getEffectivePrice(a) - getEffectivePrice(b);
      }
      if (sortBy === 'price_desc') {
        return getEffectivePrice(b) - getEffectivePrice(a);
      }
      return new Date(b.created_at) - new Date(a.created_at);
    });
  }, [listings, search, statusFilter, typeFilter, sortBy]);

  const hasActiveFilters =
    Boolean(search.trim()) || statusFilter !== 'ALL' || typeFilter !== 'ALL' || sortBy !== 'newest';

  const handleResetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setTypeFilter('ALL');
    setSortBy('newest');
  };

  const handleNewListingClick = () => {
    if (!user?.is_student_verified) {
      navigate('/verify-student?next=/sell', { state: { from: '/sell' } });
      return;
    }
    navigate('/sell');
  };

  const handleRequestStatusChange = (listing, nextStatus, label) => {
    if (statusBusyId) return;
    if (!user?.is_student_verified) {
      navigate('/verify-student?next=/my-listings', { state: { from: '/my-listings' } });
      return;
    }
    setError('');
    setFeedback('');
    setStatusPrompt({ listing, nextStatus, label });
  };

  const handleConfirmStatusChange = async () => {
    if (!statusPrompt || statusBusyId) return;
    const { listing, nextStatus } = statusPrompt;

    try {
      setStatusBusyId(listing.id);
      setError('');
      const updated = await listingsAPI.updateListing(listing.id, { status: nextStatus });
      const mapped = mapListingToProduct(updated);
      setListings((prev) => prev.map((item) => (item.id === listing.id ? mapped : item)));
      setFeedback(`"${listing.title}" status updated to ${mapped.status}.`);
      setStatusPrompt(null);
    } catch (err) {
      if (err?.status === 401) {
        navigate('/login', { state: { from: '/my-listings' }, replace: true });
        return;
      }
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        setStatusPrompt(null);
        navigate('/verify-student?next=/my-listings', { state: { from: '/my-listings' } });
        return;
      }
      setError(err?.status?.[0] || err?.detail || err?.error || 'Failed to update listing status.');
      setStatusPrompt(null);
    } finally {
      setStatusBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletePrompt || deleting) return;
    const target = deletePrompt;

    try {
      setDeleting(true);
      setError('');
      await listingsAPI.deleteListing(target.id);
      setListings((prev) => prev.filter((item) => item.id !== target.id));
      setFeedback(`Listing "${target.title}" permanently deleted.`);
      setDeletePrompt(null);
    } catch (err) {
      if (err?.status === 401) {
        navigate('/login', { state: { from: '/my-listings' }, replace: true });
        return;
      }
      setError(err?.detail || err?.error || 'Failed to delete listing. Please try again.');
      setDeletePrompt(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="container my-listings-page">
      <header className="my-listings-header">
        <div>
          <span className="my-listings-eyebrow">
            <LayoutDashboard size={13} aria-hidden="true" />
            <span>Seller Workspace</span>
          </span>
          <h1 className="my-listings-title">My Listings</h1>
          <p className="my-listings-subtitle">Manage everything you sell and rent on campus.</p>
        </div>

        <div className="my-listings-header-actions">
          <Link to="/marketplace" className="ml-back-link">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Marketplace</span>
          </Link>
          <button type="button" className="ml-new-listing-btn" onClick={handleNewListingClick}>
            <Plus size={16} aria-hidden="true" />
            <span>New Listing</span>
          </button>
        </div>
      </header>

      {user && !user.is_student_verified && (
        <div className="ml-verify-banner" role="region" aria-label="University verification notice">
          <div className="ml-verify-banner-text">
            <Lock size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2, color: 'var(--color-warning)' }} />
            <div>
              <strong>University verification required for edits and new listings.</strong>
              <p style={{ marginTop: 2, color: 'var(--color-text-subtle)' }}>
                You can still view your listings, disable direct phone contact, remove product photos, and delete listings. Verify your university email to publish, edit details, or update availability status.
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => navigate('/verify-student?next=/my-listings', { state: { from: '/my-listings' } })}
          >
            Verify University Email
          </Button>
        </div>
      )}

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
          <Button variant="outline" size="sm" onClick={() => fetchMyListings()}>
            Retry
          </Button>
        </div>
      )}

      {/* Statistics Cards */}
      {loading ? (
        <div className="ml-stats-grid" aria-busy="true" aria-label="Loading listing statistics">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="skeleton ml-skeleton-stat" />
          ))}
        </div>
      ) : (
        <section className="ml-stats-grid" aria-label="Listing statistics">
          <div className="ml-stat-card">
            <div className="ml-stat-top">
              <span className="ml-stat-label">Total Listings</span>
              <span className="ml-stat-icon" aria-hidden="true">
                <Package size={15} />
              </span>
            </div>
            <strong className="ml-stat-value">{stats.total}</strong>
          </div>

          <div className="ml-stat-card">
            <div className="ml-stat-top">
              <span className="ml-stat-label">Active Listings</span>
              <span className="ml-stat-icon" aria-hidden="true">
                <CheckCircle2 size={15} />
              </span>
            </div>
            <strong className="ml-stat-value">{stats.active}</strong>
          </div>

          <div className="ml-stat-card">
            <div className="ml-stat-top">
              <span className="ml-stat-label">Sold Listings</span>
              <span className="ml-stat-icon" aria-hidden="true">
                <Archive size={15} />
              </span>
            </div>
            <strong className="ml-stat-value">{stats.sold}</strong>
          </div>

          <div className="ml-stat-card">
            <div className="ml-stat-top">
              <span className="ml-stat-label">Rented Listings</span>
              <span className="ml-stat-icon" aria-hidden="true">
                <RefreshCw size={15} />
              </span>
            </div>
            <strong className="ml-stat-value">{stats.rented}</strong>
          </div>

          <div className="ml-stat-card">
            <div className="ml-stat-top">
              <span className="ml-stat-label">Inactive Listings</span>
              <span className="ml-stat-icon" aria-hidden="true">
                <Filter size={15} />
              </span>
            </div>
            <strong className="ml-stat-value">{stats.inactive}</strong>
          </div>
        </section>
      )}

      {/* Search, Filter & Sort Toolbar */}
      <section className="ml-controls-card" aria-label="Search and filter your listings">
        <div className="ml-controls-top">
          <div className="ml-search-wrap">
            <Search size={16} className="ml-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="ml-search-input"
              placeholder="Search by title, description, or category..."
              aria-label="Search your listings"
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
            <option value="SELL">Sell Only</option>
            <option value="RENT">Rent Only</option>
          </select>

          <select
            className="field-control"
            aria-label="Sort listings"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="updated">Recently Updated</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>

        <div className="ml-controls-bottom">
          <div className="ml-status-tabs" role="group" aria-label="Filter by status">
            {STATUS_FILTERS.map((sf) => (
              <button
                key={sf.key}
                type="button"
                className={`ml-status-pill ${statusFilter === sf.key ? 'active' : ''}`}
                onClick={() => setStatusFilter(sf.key)}
                aria-pressed={statusFilter === sf.key}
              >
                {sf.label}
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

      {/* Listings Body */}
      {loading ? (
        <div className="ml-listings-list" aria-busy="true" aria-label="Loading your listings">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton ml-skeleton-card" />
          ))}
        </div>
      ) : error && listings.length === 0 ? null : listings.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Package size={26} aria-hidden="true" />
          </div>
          <h2 className="empty-state-title">You haven&apos;t created any listings yet.</h2>
          <p className="empty-state-desc">
            Start selling textbooks, electronics, hostel essentials, or cycles to fellow students.
          </p>
          <Button variant="primary" onClick={handleNewListingClick}>
            <Plus size={16} aria-hidden="true" />
            <span>Create Your First Listing</span>
          </Button>
        </div>
      ) : filteredListings.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Filter size={24} aria-hidden="true" />
          </div>
          <h2 className="empty-state-title">No listings match your current filters.</h2>
          <p className="empty-state-desc">
            Try clearing your search or switching status and listing type filters.
          </p>
          <Button variant="outline" onClick={handleResetFilters}>
            Reset Filters
          </Button>
        </div>
      ) : (
        <div className="ml-listings-list">
          {filteredListings.map((item) => {
            const transitions = getStatusTransitions(item);
            const showImage = Boolean(item.image_url && !brokenImages[item.id]);
            const displayPrice = Number(
              item.type === 'RENT' ? item.rentalPrice : item.price
            ).toLocaleString('en-IN');

            return (
              <article key={item.id} className="ml-item-card">
                <div className="ml-item-media">
                  {showImage ? (
                    <img
                      src={item.image_url}
                      alt={item.title}
                      className="ml-item-img"
                      loading="lazy"
                      onError={() =>
                        setBrokenImages((prev) => ({
                          ...prev,
                          [item.id]: true,
                        }))
                      }
                    />
                  ) : (
                    <div className="ml-item-placeholder">
                      <ImageIcon size={24} aria-hidden="true" />
                      <span>No photo added</span>
                    </div>
                  )}
                </div>

                <div className="ml-item-body">
                  <div className="ml-item-top-row">
                    <div>
                      <span className="ml-item-category">{item.category}</span>
                      <h2 className="ml-item-title">{item.title}</h2>
                    </div>

                    <div className="ml-item-badges">
                      <Badge type={item.type.toLowerCase()}>{item.type}</Badge>
                      <span className={`ml-status-badge ${item.status.toLowerCase()}`}>
                        {item.status}
                      </span>
                      <span className={`ml-phone-badge ${item.show_phone_number ? 'shared' : ''}`}>
                        {item.show_phone_number ? (
                          <>
                            <Phone size={11} aria-hidden="true" />
                            <span>Phone Shared</span>
                          </>
                        ) : (
                          <>
                            <Lock size={11} aria-hidden="true" />
                            <span>Chat Only</span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="ml-item-price-row">
                    <span className="ml-item-price">
                      ₹{displayPrice}
                      {item.type === 'RENT' && (
                        <span style={{ fontSize: '0.85rem', fontWeight: 600 }}> / day</span>
                      )}
                    </span>
                    {item.type === 'RENT' && item.deposit !== null && item.deposit !== undefined && (
                      <span className="ml-item-deposit">
                        Security Deposit: ₹{Number(item.deposit).toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>

                  <div className="ml-item-dates">
                    <span>Created: {formatDateShort(item.created_at)}</span>
                    {item.updated_at && <span>Updated: {formatDateShort(item.updated_at)}</span>}
                  </div>

                  <div className="ml-item-actions">
                    <div className="ml-action-group">
                      <Link to={`/product/${item.id}`}>
                        <Button variant="outline" size="sm" type="button">
                          <Eye size={14} aria-hidden="true" />
                          <span>View Listing</span>
                        </Button>
                      </Link>
                      <Link to={`/my-listings/${item.id}/edit`}>
                        <Button variant="primary" size="sm" type="button">
                          <Pencil size={14} aria-hidden="true" />
                          <span>Edit Listing</span>
                        </Button>
                      </Link>
                    </div>

                    <div className="ml-action-group">
                      {transitions.map((tr) => (
                        <Button
                          key={tr.status}
                          variant="outline"
                          size="sm"
                          type="button"
                          disabled={statusBusyId === item.id}
                          onClick={() => handleRequestStatusChange(item, tr.status, tr.label)}
                        >
                          <span>{statusBusyId === item.id ? 'Updating...' : tr.label}</span>
                        </Button>
                      ))}
                      <Button
                        variant="danger"
                        size="sm"
                        type="button"
                        onClick={() => setDeletePrompt(item)}
                        aria-label={`Delete ${item.title}`}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>Delete</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Status Transition Confirmation Dialog */}
      <dialog
        ref={statusDialogRef}
        className="ml-confirm-dialog"
        aria-labelledby="ml-status-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!statusBusyId) setStatusPrompt(null);
        }}
      >
        {statusPrompt && (
          <div className="ml-confirm-inner">
            <h2 id="ml-status-dialog-title" className="ml-confirm-title">
              Confirm Status Update
            </h2>
            <p className="ml-confirm-body">
              Change <strong>{statusPrompt.listing.title}</strong> to{' '}
              <strong>{statusPrompt.nextStatus}</strong>?{' '}
              {statusPrompt.nextStatus === 'ACTIVE'
                ? 'This listing will appear in the public Marketplace again.'
                : 'Sold, rented, and inactive listings are hidden from the public Marketplace while preserving your chat history.'}
            </p>
            <div className="ml-confirm-actions">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setStatusPrompt(null)}
                disabled={Boolean(statusBusyId)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleConfirmStatusChange}
                disabled={Boolean(statusBusyId)}
              >
                {statusBusyId ? 'Updating...' : statusPrompt.label}
              </Button>
            </div>
          </div>
        )}
      </dialog>

      {/* Permanent Delete Confirmation Dialog */}
      <dialog
        ref={deleteDialogRef}
        className="ml-confirm-dialog"
        aria-labelledby="ml-delete-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!deleting) setDeletePrompt(null);
        }}
      >
        {deletePrompt && (
          <div className="ml-confirm-inner">
            <h2 id="ml-delete-dialog-title" className="ml-confirm-title">
              Delete &ldquo;{deletePrompt.title}&rdquo;?
            </h2>
            <p className="ml-confirm-body">
              This action is <strong>permanent</strong> and cannot be undone. The listing and its attached product photograph will be permanently removed from the marketplace.
            </p>
            <div className="ml-confirm-actions">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeletePrompt(null)}
                disabled={deleting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={handleConfirmDelete}
                disabled={deleting}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>{deleting ? 'Deleting...' : 'Delete Listing'}</span>
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
