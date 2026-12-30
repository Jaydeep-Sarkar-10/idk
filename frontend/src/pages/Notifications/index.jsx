import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  MessageCircle,
  ClipboardList,
  TrendingDown,
  Heart,
  PackageCheck,
  Check,
  Trash2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { notificationsAPI } from '../../api/notifications';
import { useNotifications } from '../../context/useNotifications';
import { Button, Tabs, PageHeader } from '../../components/common';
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
      <Link to="/" className="notif-back-link">
        <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
        <span>Home</span>
      </Link>

      <PageHeader
        title="Notifications"
        subtitle={
          unreadCount > 0
            ? `${unreadCount} unread`
            : 'All caught up'
        }
        actions={
          <>
            <Button
              variant="outline"
              size="md"
              onClick={() => {
                refreshUnreadCount({ force: true });
                setRetryNonce((n) => n + 1);
              }}
              disabled={loading}
            >
              <RefreshCw size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>Refresh</span>
            </Button>

            <Button
              variant="primary"
              size="md"
              onClick={handleMarkAll}
              disabled={markingAllRead || unreadCount === 0}
            >
              <Check size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>{markingAllRead ? 'Marking...' : 'Mark all read'}</span>
            </Button>
          </>
        }
      />

      <Tabs
        items={FILTER_OPTIONS.map((opt) => ({
          key: opt.key,
          label: opt.label,
          count: opt.key === 'unread' && unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : undefined,
        }))}
        activeKey={activeFilter}
        onChange={handleFilterChange}
        ariaLabel="Filter notifications"
        className="notif-tabs"
      />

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
                  className={`notif-row ${item.is_read ? 'read' : 'unread'}`}
                >
                  <div className="notif-row-icon" aria-hidden="true">
                    {getNotificationIcon(item.notification_type)}
                  </div>

                  <div className="notif-row-main">
                    <div className="notif-row-title-line">
                      {!item.is_read && (
                        <span className="notif-unread-dot" aria-label="Unread" />
                      )}
                      <h2 className="notif-row-title">{item.title}</h2>
                      {item.group_count > 1 && (
                        <span className="notif-group-count">×{item.group_count}</span>
                      )}
                    </div>

                    <p className="notif-row-message">{item.message}</p>

                    {!item.related_available && (
                      <p className="notif-unavailable-note">
                        {item.category === 'messages'
                          ? 'Original conversation is no longer accessible.'
                          : 'This listing is currently unavailable for direct viewing.'}
                      </p>
                    )}
                  </div>

                  <div className="notif-row-right">
                    <span className="notif-row-time">
                      {formatNotificationRelativeTime(item.updated_at || item.created_at)}
                    </span>

                    <div className="notif-row-actions">
                      {canOpen && (
                        <button
                          type="button"
                          className="notif-text-action"
                          onClick={() => handleOpenNotification(item)}
                          disabled={isBusy}
                        >
                          {item.category === 'messages'
                            ? 'Open'
                            : item.related_available
                              ? 'View'
                              : 'Wishlist'}
                        </button>
                      )}

                      {!item.is_read && (
                        <button
                          type="button"
                          className="notif-icon-action"
                          onClick={() => handleMarkSingleRead(item)}
                          disabled={isBusy}
                          title="Mark as read"
                          aria-label={`Mark read: ${item.title}`}
                        >
                          <Check size={15} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      )}

                      <button
                        type="button"
                        className="notif-icon-action danger"
                        onClick={() => handleDelete(item)}
                        disabled={isBusy}
                        title="Delete"
                        aria-label={`Delete notification: ${item.title}`}
                      >
                        <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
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
