import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  BellRing,
  MessageCircle,
  ClipboardList,
  TrendingDown,
  Heart,
  PackageCheck,
  CheckCheck,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { useNotifications } from '../context/useNotifications';
import {
  formatNotificationRelativeTime,
  resolveSafeNotificationTarget,
} from '../utils/notificationHelpers';
import './NotificationBell.css';

function renderTypeIcon(notificationType) {
  switch (notificationType) {
    case 'NEW_MESSAGE':
      return <MessageCircle size={16} aria-hidden="true" />;
    case 'CAMPUS_REQUEST_RESPONSE':
      return <ClipboardList size={16} aria-hidden="true" />;
    case 'WISHLIST_PRICE_DROP':
      return <TrendingDown size={16} aria-hidden="true" />;
    case 'WISHLIST_LISTING_AVAILABLE':
      return <PackageCheck size={16} aria-hidden="true" />;
    case 'WISHLIST_LISTING_UNAVAILABLE':
    default:
      return <Heart size={16} aria-hidden="true" />;
  }
}

export default function NotificationBell({ isPageActive = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    unreadCount,
    recentNotifications,
    recentLoading,
    recentError,
    markingAllRead,
    fetchRecentNotifications,
    markAsRead,
    markAllAsRead,
  } = useNotifications();

  const [open, setOpen] = useState(false);
  const [navNotice, setNavNotice] = useState('');
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);

  const toggleOpen = () => {
    setNavNotice('');
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        fetchRecentNotifications();
      }
      return next;
    });
  };

  // Close dropdown automatically when route changes (clean state-free callback or unmount/pathname sync)
  const prevPathRef = useRef(location.pathname + location.search);
  useEffect(() => {
    const current = location.pathname + location.search;
    if (prevPathRef.current !== current) {
      prevPathRef.current = current;
      const timer = setTimeout(() => {
        setOpen(false);
      }, 0);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return undefined;

    const handleOutsideClick = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleItemClick = async (item) => {
    if (!item.is_read) {
      await markAsRead(item.id);
    }
    const target = resolveSafeNotificationTarget(item);
    if (!target || (!item.related_available && item.category === 'messages')) {
      setNavNotice('The linked conversation is no longer available.');
      return;
    }
    setOpen(false);
    navigate(target);
  };

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div className="notif-bell-wrapper" ref={wrapperRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`nav-icon-btn notif-bell-btn ${isPageActive || open ? 'active' : ''}`}
        aria-label={
          unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
        }
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls="nav-notification-dropdown"
        title="Notifications"
        onClick={toggleOpen}
      >
        {unreadCount > 0 ? <BellRing size={20} aria-hidden="true" /> : <Bell size={20} aria-hidden="true" />}
        {unreadCount > 0 && (
          <span className="nav-notif-badge" aria-hidden="true">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          id="nav-notification-dropdown"
          className="notif-dropdown"
          role="region"
          aria-label="Recent notifications"
        >
          <div className="notif-dd-header">
            <div className="notif-dd-title-row">
              <h2 className="notif-dd-title">Notifications</h2>
              {unreadCount > 0 && (
                <span className="notif-dd-unread-pill">{unreadCount} unread</span>
              )}
            </div>
            <button
              type="button"
              className="notif-dd-mark-all"
              onClick={markAllAsRead}
              disabled={markingAllRead || unreadCount === 0}
            >
              <CheckCheck size={14} aria-hidden="true" />
              <span>{markingAllRead ? 'Updating...' : 'Mark all read'}</span>
            </button>
          </div>

          {navNotice && (
            <div className="notif-dd-notice" role="status">
              <AlertCircle size={14} aria-hidden="true" />
              <span>{navNotice}</span>
            </div>
          )}

          <div className="notif-dd-body">
            {recentLoading ? (
              <div className="notif-dd-skeletons" aria-busy="true" aria-label="Loading notifications">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="notif-dd-skel-row">
                    <div className="skeleton notif-dd-skel-icon" />
                    <div className="notif-dd-skel-lines">
                      <div className="skeleton" style={{ height: '13px', width: '58%' }} />
                      <div className="skeleton" style={{ height: '12px', width: '88%' }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentError ? (
              <div className="notif-dd-state" role="alert">
                <AlertCircle size={20} className="notif-dd-err-icon" aria-hidden="true" />
                <p className="notif-dd-state-text">{recentError}</p>
                <button type="button" className="notif-dd-retry-btn" onClick={fetchRecentNotifications}>
                  Retry
                </button>
              </div>
            ) : recentNotifications.length === 0 ? (
              <div className="notif-dd-state">
                <Bell size={20} className="notif-dd-empty-icon" aria-hidden="true" />
                <p className="notif-dd-state-title">You&apos;re all caught up!</p>
                <p className="notif-dd-state-text">New messages and marketplace updates will appear here.</p>
              </div>
            ) : (
              <ul className="notif-dd-list">
                {recentNotifications.slice(0, 5).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`notif-dd-item ${item.is_read ? 'read' : 'unread'}`}
                      onClick={() => handleItemClick(item)}
                    >
                      <span className={`notif-dd-item-icon ${item.is_read ? '' : 'unread'}`}>
                        {renderTypeIcon(item.notification_type)}
                      </span>
                      <span className="notif-dd-item-copy">
                        <span className="notif-dd-item-top">
                          <span className="notif-dd-item-title">{item.title}</span>
                          {!item.is_read && <span className="notif-dd-unread-dot" aria-label="Unread" />}
                        </span>
                        <span className="notif-dd-item-msg">{item.message}</span>
                        <span className="notif-dd-item-time">
                          <Clock size={11} aria-hidden="true" />
                          <span>{formatNotificationRelativeTime(item.updated_at)}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="notif-dd-footer">
            <Link
              to="/notifications"
              className="notif-dd-view-all"
              onClick={() => setOpen(false)}
            >
              View All Notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
