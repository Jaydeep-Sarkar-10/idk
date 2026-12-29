import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Package,
  Plus,
  Pencil,
  Trash2,
  Search,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  X,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { listingsAPI } from '../../api/listings';
import { mapListingToProduct } from '../../services/api';
import { Button, Input, Select, Tabs, PageHeader } from '../../components/common';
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
        { status: 'RENTED', label: 'Mark rented' },
        { status: 'INACTIVE', label: 'Hide' },
      ];
    }
    if (listing.status === 'RENTED') {
      return [{ status: 'ACTIVE', label: 'Mark available' }];
    }
    return [{ status: 'ACTIVE', label: 'Relist' }];
  }

  if (listing.status === 'ACTIVE') {
    return [
      { status: 'SOLD', label: 'Mark sold' },
      { status: 'INACTIVE', label: 'Hide' },
    ];
  }
  if (listing.status === 'SOLD') {
    return [{ status: 'ACTIVE', label: 'Relist' }];
  }
  return [{ status: 'ACTIVE', label: 'Relist' }];
};

const formatDateShort = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const STATUS_LABEL = {
  ACTIVE: 'Active',
  SOLD: 'Sold',
  RENTED: 'Rented',
  INACTIVE: 'Hidden',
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

  const counts = useMemo(() => {
    const map = { ALL: listings.length, ACTIVE: 0, SOLD: 0, RENTED: 0, INACTIVE: 0 };
    listings.forEach((item) => {
      if (item.status in map) map[item.status] += 1;
    });
    return map;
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
      if (sortBy === 'oldest') return new Date(a.created_at) - new Date(b.created_at);
      if (sortBy === 'updated') {
        return new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at);
      }
      if (sortBy === 'price_asc') return getEffectivePrice(a) - getEffectivePrice(b);
      if (sortBy === 'price_desc') return getEffectivePrice(b) - getEffectivePrice(a);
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
      setFeedback(`Updated "${listing.title}" to ${STATUS_LABEL[mapped.status] || mapped.status}.`);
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
      setFeedback(`Deleted "${target.title}".`);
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
      <PageHeader
        title="My listings"
        subtitle={!loading ? `${counts.ALL} total · ${counts.ACTIVE} active` : undefined}
        actions={
          <Button variant="primary" size="md" onClick={handleNewListingClick}>
            <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Post listing</span>
          </Button>
        }
      />

      {user && !user.is_student_verified && (
        <div className="alert alert-info ml-banner" role="region" aria-label="University verification notice">
          <Lock size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
          <span style={{ flex: 1 }}>
            Verify your university email to publish or edit listings. You can still hide phone contact or delete listings.
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/verify-student?next=/my-listings', { state: { from: '/my-listings' } })}
          >
            Verify
          </Button>
        </div>
      )}

      {feedback && (
        <div className="alert alert-success ml-banner" role="status">
          <CheckCircle2 size={16} aria-hidden="true" />
          <span style={{ flex: 1 }}>{feedback}</span>
          <button type="button" className="ml-dismiss-btn" onClick={() => setFeedback('')} aria-label="Dismiss">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div className="alert alert-error ml-banner" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span style={{ flex: 1 }}>{error}</span>
          <Button variant="outline" size="sm" onClick={() => fetchMyListings()}>
            Retry
          </Button>
        </div>
      )}

      <Tabs
        items={STATUS_FILTERS.map((sf) => ({
          key: sf.key,
          label: sf.label,
          count: counts[sf.key] ?? 0,
        }))}
        activeKey={statusFilter}
        onChange={setStatusFilter}
        ariaLabel="Filter by status"
        className="ml-tabs"
      />

      <div className="ml-toolbar">
        <div className="ml-search-wrap">
          <Input
            type="search"
            icon={Search}
            placeholder="Search your listings..."
            aria-label="Search your listings"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch('')}
            clearLabel="Clear search"
          />
        </div>

        <div className="ml-toolbar-selects">
          <Select
            className="ml-select"
            aria-label="Filter by listing type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="ALL">All types</option>
            <option value="SELL">For sale</option>
            <option value="RENT">Rentals</option>
          </Select>

          <Select
            className="ml-select"
            aria-label="Sort listings"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="updated">Updated</option>
            <option value="price_asc">Price: Low–High</option>
            <option value="price_desc">Price: High–Low</option>
          </Select>

          {hasActiveFilters && (
            <button type="button" className="ml-reset-btn" onClick={handleResetFilters}>
              Reset
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="ml-list" aria-busy="true" aria-label="Loading your listings">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="ml-row ml-row-skeleton">
              <div className="skeleton ml-thumb" />
              <div className="ml-row-skeleton-lines">
                <div className="skeleton" style={{ height: '18px', width: '48%' }} />
                <div className="skeleton" style={{ height: '14px', width: '30%' }} />
              </div>
            </div>
          ))}
        </div>
      ) : error && listings.length === 0 ? null : listings.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Package size={24} aria-hidden="true" />
          </div>
          <h2 className="empty-state-title">No listings yet</h2>
          <p className="empty-state-desc">
            List textbooks, electronics, cycles, or hostel gear for campus buyers.
          </p>
          <Button variant="primary" size="md" onClick={handleNewListingClick}>
            Post listing
          </Button>
        </div>
      ) : filteredListings.length === 0 ? (
        <div className="empty-state">
          <h2 className="empty-state-title">No matching listings</h2>
          <p className="empty-state-desc">Try clearing your search or switching tabs.</p>
          <Button variant="outline" onClick={handleResetFilters}>
            Reset filters
          </Button>
        </div>
      ) : (
        <div className="ml-list">
          {filteredListings.map((item) => {
            const transitions = getStatusTransitions(item);
            const showImage = Boolean(item.image_url && !brokenImages[item.id]);
            const displayPrice = Number(
              item.type === 'RENT' ? item.rentalPrice : item.price
            ).toLocaleString('en-IN');

            return (
              <article key={item.id} className="ml-row">
                <Link to={`/product/${item.id}`} className="ml-thumb-link" tabIndex={-1} aria-hidden="true">
                  {showImage ? (
                    <img
                      src={item.image_url}
                      alt=""
                      className="ml-thumb"
                      loading="lazy"
                      onError={() =>
                        setBrokenImages((prev) => ({
                          ...prev,
                          [item.id]: true,
                        }))
                      }
                    />
                  ) : (
                    <div className="ml-thumb ml-thumb-placeholder">
                      <ImageIcon size={20} />
                    </div>
                  )}
                </Link>

                <div className="ml-row-main">
                  <div className="ml-row-info">
                    <Link to={`/product/${item.id}`} className="ml-row-title">
                      {item.title}
                    </Link>
                    <p className="ml-row-price">
                      ₹{displayPrice}
                      {item.type === 'RENT' && <span className="ml-row-unit">/day</span>}
                      {item.type === 'RENT' && item.deposit !== null && item.deposit !== undefined && (
                        <span className="ml-row-deposit">
                          {' '}· Deposit ₹{Number(item.deposit).toLocaleString('en-IN')}
                        </span>
                      )}
                    </p>
                    <p className="ml-row-meta">
                      <span className={`ml-status-dot ${item.status.toLowerCase()}`} aria-hidden="true" />
                      <span>{STATUS_LABEL[item.status] || item.status}</span>
                      <span>·</span>
                      <span>{item.type === 'RENT' ? 'Rental' : 'For sale'}</span>
                      <span>·</span>
                      <span>{item.show_phone_number ? 'Phone shared' : 'Chat only'}</span>
                      <span>·</span>
                      <span>{formatDateShort(item.created_at)}</span>
                    </p>
                  </div>

                  <div className="ml-row-actions">
                    <Link to={`/my-listings/${item.id}/edit`} className="ml-action-link">
                      <Pencil size={14} aria-hidden="true" />
                      <span>Edit</span>
                    </Link>

                    {transitions.map((tr) => (
                      <button
                        key={tr.status}
                        type="button"
                        className="ml-action-btn"
                        disabled={statusBusyId === item.id}
                        onClick={() => handleRequestStatusChange(item, tr.status, tr.label)}
                      >
                        {statusBusyId === item.id ? 'Updating…' : tr.label}
                      </button>
                    ))}

                    <button
                      type="button"
                      className="ml-delete-btn"
                      onClick={() => setDeletePrompt(item)}
                      aria-label={`Delete ${item.title}`}
                      title="Delete listing"
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Status Confirmation Dialog */}
      <dialog
        ref={statusDialogRef}
        className="app-dialog"
        aria-labelledby="ml-status-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!statusBusyId) setStatusPrompt(null);
        }}
      >
        {statusPrompt && (
          <div className="app-dialog-inner">
            <h2 id="ml-status-dialog-title" className="ml-dialog-title">
              {statusPrompt.label}?
            </h2>
            <p className="ml-dialog-body">
              Update <strong>{statusPrompt.listing.title}</strong> to{' '}
              <strong>{STATUS_LABEL[statusPrompt.nextStatus] || statusPrompt.nextStatus}</strong>.{' '}
              {statusPrompt.nextStatus === 'ACTIVE'
                ? 'It will appear in the marketplace again.'
                : 'It will be hidden from the marketplace while keeping your chat history.'}
            </p>
            <div className="ml-dialog-actions">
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
                {statusBusyId ? 'Updating…' : 'Confirm'}
              </Button>
            </div>
          </div>
        )}
      </dialog>

      {/* Delete Confirmation Dialog */}
      <dialog
        ref={deleteDialogRef}
        className="app-dialog"
        aria-labelledby="ml-delete-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!deleting) setDeletePrompt(null);
        }}
      >
        {deletePrompt && (
          <div className="app-dialog-inner">
            <h2 id="ml-delete-dialog-title" className="ml-dialog-title">
              Delete listing?
            </h2>
            <p className="ml-dialog-body">
              <strong>{deletePrompt.title}</strong> and its photo will be permanently removed.
            </p>
            <div className="ml-dialog-actions">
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
                {deleting ? 'Deleting…' : 'Delete'}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
