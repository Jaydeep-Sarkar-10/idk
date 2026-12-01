import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  Plus,
  MessageSquare,
  User,
  Calendar,
  IndianRupee,
  AlertCircle,
  CheckCircle2,
  Edit3,
  Trash2,
  XCircle,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { categories } from '../../data/categories';
import { useAuth } from '../../context/AuthContext';
import { requestsAPI } from '../../api/requests';
import { chatAPI } from '../../api/chat';
import RequestFormModal from './RequestFormModal';
import { formatBudgetRange, formatRequestDate } from './utils';
import './Requests.css';

export default function Requests() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('browse'); // 'browse' | 'my'
  const [requests, setRequests] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Pagination & Filters for Browse Open Requests
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [minBudget, setMinBudget] = useState('');
  const [maxBudget, setMaxBudget] = useState('');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingRequest, setEditingRequest] = useState(null);
  const [busyRequestId, setBusyRequestId] = useState(null);

  const fetchOpenRequests = useCallback(
    async (targetPage = 1, append = false) => {
      try {
        if (append) {
          setLoadingMore(true);
        } else {
          setLoading(true);
        }
        setError('');
        const data = await requestsAPI.getRequests({
          category,
          search,
          min_budget: minBudget,
          max_budget: maxBudget,
          page: targetPage,
        });
        const items = Array.isArray(data) ? data : data.results || [];
        setRequests((prev) => (append ? [...prev, ...items] : items));
        setHasNextPage(Boolean(data?.next));
        setPage(targetPage);
      } catch (err) {
        setError(err?.detail || err?.error || 'Failed to load campus requests.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [category, search, minBudget, maxBudget]
  );

  const fetchMyRequests = useCallback(async () => {
    if (!user) return;
    try {
      setLoading(true);
      setError('');
      const data = await requestsAPI.getMyRequests();
      setMyRequests(Array.isArray(data) ? data : data.results || []);
    } catch (err) {
      setError(err?.detail || err?.error || 'Failed to load your requests.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (activeTab === 'browse') {
      const timer = setTimeout(() => {
        fetchOpenRequests(1, false);
      }, 200);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      fetchMyRequests();
    }, 0);
    return () => clearTimeout(timer);
  }, [activeTab, fetchOpenRequests, fetchMyRequests]);

  const handleOpenPostModal = () => {
    if (!user) {
      navigate('/login', { state: { from: '/requests' } });
      return;
    }
    setEditingRequest(null);
    setShowModal(true);
  };

  const handleTabSwitch = (tab) => {
    if (tab === 'my' && !user) {
      navigate('/login', { state: { from: '/requests' } });
      return;
    }
    setError('');
    setActiveTab(tab);
  };

  const handleRequestSaved = () => {
    const wasEditing = Boolean(editingRequest);
    setShowModal(false);
    setEditingRequest(null);
    setFeedback(wasEditing ? 'Request updated successfully!' : 'Your request has been posted!');
    if (activeTab === 'browse') {
      fetchOpenRequests(1, false);
    } else {
      fetchMyRequests();
    }
  };

  const handleContactStudent = async (reqItem) => {
    setError('');
    if (!user) {
      navigate('/login', { state: { from: '/requests' } });
      return;
    }
    if (user.id === reqItem.user_id) {
      setError('You cannot contact yourself on your own request.');
      return;
    }

    try {
      setBusyRequestId(reqItem.id);
      const conversation = await chatAPI.createOrGetConversation({
        other_user_id: reqItem.user_id,
        request_id: reqItem.id,
      });
      navigate(`/chat?conv=${conversation.id}`);
    } catch (err) {
      const msg =
        err?.other_user_id?.[0] ||
        err?.request_id?.[0] ||
        err?.error ||
        err?.detail ||
        'Unable to start conversation.';
      setError(msg);
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleStatusUpdate = async (reqItem, newStatus) => {
    try {
      setBusyRequestId(reqItem.id);
      setError('');
      await requestsAPI.updateRequest(reqItem.id, { status: newStatus });
      setFeedback(`Request marked as ${newStatus.toLowerCase()}.`);
      if (activeTab === 'browse') {
        fetchOpenRequests(1, false);
      } else {
        fetchMyRequests();
      }
    } catch (err) {
      setError(err?.detail || err?.error || 'Failed to update request status.');
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleDeleteRequest = async (reqItem) => {
    if (!window.confirm('Are you sure you want to delete this request?')) return;
    try {
      setBusyRequestId(reqItem.id);
      setError('');
      await requestsAPI.deleteRequest(reqItem.id);
      setFeedback('Request deleted.');
      if (activeTab === 'browse') {
        fetchOpenRequests(1, false);
      } else {
        fetchMyRequests();
      }
    } catch (err) {
      setError(err?.detail || err?.error || 'Failed to delete request.');
    } finally {
      setBusyRequestId(null);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setCategory('ALL');
    setMinBudget('');
    setMaxBudget('');
  };

  const displayedItems = activeTab === 'browse' ? requests : myRequests;

  return (
    <div className="container requests-page">
      <section className="requests-hero">
        <div>
          <h1 className="requests-hero-title">Campus Requests</h1>
          <p className="requests-hero-subtitle">
            Looking for something? Post a request and let the campus community help you find it.
          </p>
        </div>
        <Button variant="accent" className="requests-post-btn" onClick={handleOpenPostModal}>
          <Plus size={18} />
          Post a Request
        </Button>
      </section>

      <div className="requests-tabs">
        <button
          type="button"
          className={`requests-tab-btn ${activeTab === 'browse' ? 'active' : ''}`}
          onClick={() => handleTabSwitch('browse')}
        >
          Browse Open Requests
        </button>
        <button
          type="button"
          className={`requests-tab-btn ${activeTab === 'my' ? 'active' : ''}`}
          onClick={() => handleTabSwitch('my')}
        >
          My Requests
        </button>
      </div>

      {feedback && (
        <div
          style={{
            background: '#dcfce7',
            color: '#166534',
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 'var(--font-size-sm)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={16} />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback('')} style={{ fontWeight: 700 }}>
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div
          style={{
            background: '#fee2e2',
            color: '#b91c1c',
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: 'var(--font-size-sm)',
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {activeTab === 'browse' && (
        <div className="requests-toolbar">
          <div className="requests-search-wrap">
            <Search size={16} color="var(--color-text-light)" />
            <input
              type="text"
              placeholder="Search requests by title or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="requests-filter-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <input
            type="number"
            min="0"
            placeholder="Min ₹"
            className="requests-filter-input"
            value={minBudget}
            onChange={(e) => setMinBudget(e.target.value)}
          />

          <input
            type="number"
            min="0"
            placeholder="Max ₹"
            className="requests-filter-input"
            value={maxBudget}
            onChange={(e) => setMaxBudget(e.target.value)}
          />

          {(search || category !== 'ALL' || minBudget || maxBudget) && (
            <Button variant="outline" onClick={resetFilters}>
              Reset
            </Button>
          )}
        </div>
      )}

      {loading ? (
        <div className="requests-state-box">
          <p>Loading campus requests...</p>
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="requests-state-box">
          <div className="requests-state-icon">
            <Sparkles size={28} />
          </div>
          <h3>
            {activeTab === 'my'
              ? 'You have not posted any requests yet'
              : 'No matching campus requests found'}
          </h3>
          <p style={{ color: 'var(--color-text-muted)', margin: '0.5rem 0 1.25rem' }}>
            {activeTab === 'my'
              ? 'Need a book, cycle, or hostel essential? Post your first request now.'
              : 'Try adjusting your search filters or be the first student to post a request.'}
          </p>
          <Button variant="primary" onClick={handleOpenPostModal}>
            Post a Request
          </Button>
        </div>
      ) : (
        <>
          <div className="requests-grid">
            {displayedItems.map((item) => {
              const isOwner = Boolean(user && item.user_id === user.id);
              const isBusy = busyRequestId === item.id;

              return (
                <Card key={item.id} className="request-card">
                  <div className="request-card-top">
                    <span className="request-category-pill" title={item.category}>
                      {item.category}
                    </span>
                    <span className={`request-status-pill ${item.status.toLowerCase()}`}>
                      {item.status}
                    </span>
                  </div>

                  <Link to={`/requests/${item.id}`} className="request-title-link">
                    <h3 className="request-card-title">{item.title}</h3>
                  </Link>

                  <p className="request-card-desc">{item.description}</p>

                  <div className="request-budget-box">
                    <IndianRupee size={14} />
                    <span>{formatBudgetRange(item.min_budget, item.max_budget)}</span>
                  </div>

                  <div className="request-card-meta">
                    <span className="request-meta-item">
                      <User size={14} />
                      {item.requester_username}
                    </span>
                    <span className="request-meta-item">
                      <Calendar size={14} />
                      {formatRequestDate(item.created_at)}
                    </span>
                  </div>

                  <div className="request-card-actions">
                    {isOwner ? (
                      <div className="request-owner-actions">
                        <button
                          type="button"
                          className="request-icon-action-btn"
                          onClick={() => {
                            setEditingRequest(item);
                            setShowModal(true);
                          }}
                          disabled={isBusy}
                        >
                          <Edit3 size={13} />
                          Edit
                        </button>

                        {item.status === 'OPEN' ? (
                          <>
                            <button
                              type="button"
                              className="request-icon-action-btn success"
                              onClick={() => handleStatusUpdate(item, 'FULFILLED')}
                              disabled={isBusy}
                            >
                              <CheckCircle2 size={13} />
                              Fulfill
                            </button>
                            <button
                              type="button"
                              className="request-icon-action-btn"
                              onClick={() => handleStatusUpdate(item, 'CLOSED')}
                              disabled={isBusy}
                            >
                              <XCircle size={13} />
                              Close
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="request-icon-action-btn"
                            onClick={() => handleStatusUpdate(item, 'OPEN')}
                            disabled={isBusy}
                          >
                            <RotateCcw size={13} />
                            Reopen
                          </button>
                        )}

                        <button
                          type="button"
                          className="request-icon-action-btn danger"
                          onClick={() => handleDeleteRequest(item)}
                          disabled={isBusy}
                        >
                          <Trash2 size={13} />
                          Delete
                        </button>
                      </div>
                    ) : (
                      <>
                        <Button
                          variant="primary"
                          className="request-contact-btn"
                          onClick={() => handleContactStudent(item)}
                          disabled={isBusy || item.status !== 'OPEN'}
                        >
                          <MessageSquare size={15} />
                          {isBusy ? 'Connecting...' : 'Contact Student'}
                        </Button>
                        <Link to={`/requests/${item.id}`}>
                          <Button variant="outline">Details</Button>
                        </Link>
                      </>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          {activeTab === 'browse' && hasNextPage && (
            <div className="requests-load-more">
              <Button
                variant="outline"
                onClick={() => fetchOpenRequests(page + 1, true)}
                disabled={loadingMore}
              >
                {loadingMore ? 'Loading more...' : 'Load More Requests'}
              </Button>
            </div>
          )}
        </>
      )}

      {showModal && (
        <RequestFormModal
          initialRequest={editingRequest}
          onClose={() => {
            setShowModal(false);
            setEditingRequest(null);
          }}
          onSaved={handleRequestSaved}
        />
      )}
    </div>
  );
}
