import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  BellRing,
  MessageCircle,
  ClipboardList,
  TrendingDown,
  Heart,
  PackageCheck,
  CheckCheck,
  Trash2,
  Clock,
  AlertCircle,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { notificationsAPI } from '../../api/notifications';
import { useNotifications } from '../../context/useNotifications';
import { Button } from '../../components/common/Button';
import Pagination from '../../components/Pagination';
import {
  formatNotificationRelativeTime,
  resolveSafeNotificationTarget,
} from '../../utils/notificationHelpers';
import './Notifications.css';

const PAGE_SIZE = 20;
const FILTER_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'messages', label: 'Messages' },
  { key: 'marketplace', label: 'Marketplace' },
];
const ALLOWED_FILTERS = new Set(FILTER_OPTIONS.map((f) => f.key));

function parsePageParam(raw) {
  if (!raw) return 1;
  const trimmed = String(raw).trim();
  if (!/^\d+$/.test(trimmed)) return 1;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function getNotificationIcon(notificationType) {
  switch (notificationType) {
    case 'NEW_MESSAGE':
      return <MessageCircle size={18} aria-hidden="true" />;
    case 'CAMPUS_REQUEST_RESPONSE':
      return <ClipboardList size={18} aria-hidden="true" />;
    case 'WISHLIST_PRICE_DROP':
      return <TrendingDown size={18} aria-hidden="true" />;
    case 'WISHLIST_LISTING_AVAILABLE':
      return <PackageCheck size={18} aria-hidden="true" />;
    case 'WISHLIST_LISTING_UNAVAILABLE':
    default:
      return <Heart size={18} aria-hidden="true" />;
  }
}

export default function Notifications() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    unreadCount,
    markingAllRead,
    pendingIds,
    mutationEpoch,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refreshUnreadCount,
  } = useNotifications();

  const rawFilter = (searchParams.get('filter') || 'all').trim().toLowerCase();
  const activeFilter = ALLOWED_FILTERS.has(rawFilter) ? rawFilter : 'all';
  const currentPage = parsePageParam(searchParams.get('page'));

  const [items, setItems] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);

  const reqSeqRef = useRef(0);
  const lastRecoveredKeyRef = useRef('');
  const topRef = useRef(null);
  const shouldScrollRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const seq = ++reqSeqRef.current;

    const queryParams = {
      page: currentPage,
      page_size: PAGE_SIZE,
    };
    if (activeFilter === 'unread') {
      queryParams.unread = 'true';
    } else if (activeFilter === 'messages' || activeFilter === 'marketplace') {
      queryParams.category = activeFilter;
    }

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const data = await notificationsAPI.getNotifications(queryParams, {
          signal: controller.signal,
        });
        if (controller.signal.aborted || seq !== reqSeqRef.current) return;

        if (currentPage > 1 && data.count > 0 && data.results.length === 0) {
          const maxValidPage = Math.max(1, Math.ceil(data.count / PAGE_SIZE));
          const key = `empty:${currentPage}:${activeFilter}`;
          if (lastRecoveredKeyRef.current !== key) {
            lastRecoveredKeyRef.current = key;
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
        setItems(data.results);
        setTotalCount(data.count);

        if (shouldScrollRef.current) {
          shouldScrollRef.current = false;
          const el = topRef.current;
          if (el) {
            const prefersReduced =
              typeof window !== 'undefined' &&
              window.matchMedia &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const top = el.getBoundingClientRect().top + window.scrollY;
            window.scrollTo({
              top: Math.max(0, top - 84),
              behavior: prefersReduced ? 'auto' : 'smooth',
            });
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted || seq !== reqSeqRef.current) {
          return;
        }
        if (err?.status === 404 && currentPage > 1) {
          const key = `404:${currentPage}:${activeFilter}`;
          if (lastRecoveredKeyRef.current !== key) {
            lastRecoveredKeyRef.current = key;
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
        setError(err?.detail || err?.error || 'Failed to load notifications.');
      } finally {
        if (seq === reqSeqRef.current && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    load();
    return () => controller.abort();
  }, [activeFilter, currentPage, retryNonce, mutationEpoch, setSearchParams]);

  // Refresh list cleanly when returning to this visible tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setRetryNonce((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const handleFilterChange = (nextFilter) => {
    setActionNotice('');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextFilter === 'all') next.delete('filter');
      else next.set('filter', nextFilter);
      next.delete('page');
      return next;
    });
  };

  const handlePageChange = (nextPage) => {
    if (nextPage === currentPage || nextPage < 1) return;
    shouldScrollRef.current = true;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextPage <= 1) next.delete('page');
      else next.set('page', String(nextPage));
      return next;
    });
  };

  const handleOpenNotification = async (item) => {
    setActionNotice('');
    if (!item.is_read) {
      await markAsRead(item.id);
    }
    const target = resolveSafeNotificationTarget(item);
    if (!target || (!item.related_available && item.category === 'messages')) {
      setActionNotice('The linked conversation is no longer accessible.');
      return;
    }
    navigate(target);
  };

  const handleMarkSingleRead = async (item) => {
    setActionNotice('');
    const res = await markAsRead(item.id);
    if (!res.ok && res.error) {
      setActionNotice(res.error);
    }
  };

  const handleDelete = async (item) => {
    setActionNotice('');
    const res = await deleteNotification(item.id);
    if (!res.ok && res.error) {
      setActionNotice(res.error);
    }
  };

  const handleMarkAll = async () => {
    setActionNotice('');
    const res = await markAllAsRead();
    if (!res.ok && res.error) {
      setActionNotice(res.error);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  return (
    <div className="container notifications-page" ref={topRef}>
      <header className="notif-page-header">
        <div>
          <div className="notif-eyebrow">
            {unreadCount > 0 ? <BellRing size={13} aria-hidden="true" /> : <Bell size={13} aria-hidden="true" />}
            <span>Notification Center</span>
          </div>
          <h1 className="notif-page-title">Notifications</h1>
          <p className="notif-page-sub" aria-live="polite">
            {unreadCount > 0
              ? `You have ${unreadCount} unread ${unreadCount === 1 ? 'notification' : 'notifications'}.`
              : 'All notifications are up to date.'}
          </p>
        </div>

        <div className="notif-header-actions">
          <button
            type="button"
            className="notif-header-btn"
            onClick={() => {
              refreshUnreadCount({ force: true });
              setRetryNonce((n) => n + 1);
            }}
            disabled={loading}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="notif-header-btn notif-mark-all-btn"
            onClick={handleMarkAll}
            disabled={markingAllRead || unreadCount === 0}
          >
            <CheckCheck size={15} aria-hidden="true" />
            <span>{markingAllRead ? 'Marking...' : 'Mark All as Read'}</span>
          </button>
        </div>
      </header>

      <div className="notif-filters-bar" role="tablist" aria-label="Filter notifications">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            role="tab"
            aria-selected={activeFilter === opt.key}
            className={`notif-filter-tab ${activeFilter === opt.key ? 'active' : ''}`}
            onClick={() => handleFilterChange(opt.key)}
          >
            <span>{opt.label}</span>
            {opt.key === 'unread' && unreadCount > 0 && (
              <span className="notif-tab-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
            )}
          </button>
        ))}
      </div>

      {actionNotice && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span style={{ flex: 1 }}>{actionNotice}</span>
        </div>
      )}

      {error && (
        <div className="alert alert-error notif-error-banner" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span style={{ flex: 1 }}>{error}</span>
          <Button variant="primary" size="sm" onClick={() => setRetryNonce((n) => n + 1)}>
            Retry
          </Button>
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="notif-skeleton-list" aria-busy="true" aria-label="Loading notifications">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="notif-skeleton-card">
              <div className="skeleton notif-skeleton-avatar" />
              <div className="notif-skeleton-lines">
                <div className="skeleton" style={{ height: '16px', width: '34%' }} />
                <div className="skeleton" style={{ height: '14px', width: '72%' }} />
                <div className="skeleton" style={{ height: '12px', width: '24%' }} />
              </div>
            </div>
          ))}
        </div>
      ) : !error && items.length === 0 ? (
        <div className="empty-state notif-empty-card">
          <div className="empty-state-icon">
            <Bell size={24} aria-hidden="true" />
          </div>
          <h2 className="empty-state-title">
            {activeFilter === 'unread' ? 'No unread notifications.' : "You're all caught up!"}
          </h2>
          <p className="empty-state-desc">
            {activeFilter === 'unread'
              ? 'You have read all incoming notifications.'
              : 'New messages and marketplace updates will appear here.'}
          </p>
          <div className="empty-actions">
            {activeFilter !== 'all' ? (
              <Button variant="outline" onClick={() => handleFilterChange('all')}>
                Show All Notifications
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
          <ul className="notif-list">
            {items.map((item) => {
              const isBusy = Boolean(pendingIds[item.id]);
              const target = resolveSafeNotificationTarget(item);
              const canOpen = Boolean(target) && (item.category !== 'messages' || item.related_available);

              return (
                <li
                  key={item.id}
                  className={`notif-card ${item.is_read ? 'read' : 'unread'}`}
                >
                  <div className={`notif-card-icon ${item.is_read ? '' : 'unread'}`}>
                    {getNotificationIcon(item.notification_type)}
                  </div>

                  <div className="notif-card-main">
                    <div className="notif-card-top">
                      <div className="notif-card-title-group">
                        <h2 className="notif-card-title">{item.title}</h2>
                        {!item.is_read && <span className="notif-unread-badge">Unread</span>}
                        {item.group_count > 1 && (
                          <span className="notif-group-pill">{item.group_count} events</span>
                        )}
                      </div>
                      <span className="notif-card-time">
                        <Clock size={12} aria-hidden="true" />
                        <span>{formatNotificationRelativeTime(item.updated_at)}</span>
                      </span>
                    </div>

                    <p className="notif-card-message">{item.message}</p>

                    {!item.related_available && (
                      <p className="notif-unavailable-note">
                        {item.category === 'messages'
                          ? 'Original conversation is no longer accessible.'
                          : 'This listing is currently unavailable for direct viewing.'}
                      </p>
                    )}

                    <div className="notif-card-actions">
                      {canOpen && (
                        <button
                          type="button"
                          className="notif-open-btn"
                          onClick={() => handleOpenNotification(item)}
                          disabled={isBusy}
                        >
                          <span>
                            {item.category === 'messages'
                              ? 'Open Chat'
                              : item.related_available
                                ? 'View Listing'
                                : 'Open Wishlist'}
                          </span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                      )}

                      {!item.is_read && (
                        <button
                          type="button"
                          className="notif-secondary-btn"
                          onClick={() => handleMarkSingleRead(item)}
                          disabled={isBusy}
                        >
                          <CheckCheck size={14} aria-hidden="true" />
                          <span>Mark as Read</span>
                        </button>
                      )}

                      <button
                        type="button"
                        className="notif-delete-btn"
                        onClick={() => handleDelete(item)}
                        disabled={isBusy}
                        aria-label={`Delete notification: ${item.title}`}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={handlePageChange}
            disabled={loading}
            ariaLabel="Notifications pagination"
          />
        </>
      )}
    </div>
  );
}
