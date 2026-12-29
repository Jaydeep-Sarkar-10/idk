import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { notificationsAPI } from '../api/notifications';
import { NotificationContext } from './useNotifications';

const CONFIGURED_POLL_MS = Number(import.meta.env.VITE_NOTIFICATION_POLL_INTERVAL_MS);
const BASE_POLL_INTERVAL_MS =
  Number.isFinite(CONFIGURED_POLL_MS) && CONFIGURED_POLL_MS >= 5000 ? CONFIGURED_POLL_MS : 30000;
const MAX_BACKOFF_MS = 180000;
const FOCUS_REFRESH_DEBOUNCE_MS = 2000;

export const NotificationProvider = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const agreementsPending = Boolean(user?.agreement_status?.requires_acceptance);

  // Context-keyed state guarantees immediate reset on logout or account switches
  const [unreadState, setUnreadState] = useState({ userId: null, count: 0, messageCount: 0 });
  const [recentState, setRecentState] = useState({ userId: null, items: [] });
  const [recentLoading, setRecentLoading] = useState(false);
  const [recentError, setRecentError] = useState('');
  const [unreadError, setUnreadError] = useState('');
  const [pendingIds, setPendingIds] = useState({});
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [mutationEpoch, setMutationEpoch] = useState(0);

  const activeUserIdRef = useRef(userId);
  const unreadSeqRef = useRef(0);
  const recentSeqRef = useRef(0);
  const unreadInFlightRef = useRef(false);
  const pollAbortRef = useRef(null);
  const recentAbortRef = useRef(null);
  const pollTimerRef = useRef(null);
  const failureCountRef = useRef(0);
  const stoppedForAuthRef = useRef(false);
  const lastUnreadFetchTsRef = useRef(0);
  const inFlightMutationsRef = useRef(new Set());

  useEffect(() => {
    activeUserIdRef.current = userId;
  }, [userId]);

  const clearScheduledPoll = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const bumpMutationEpoch = useCallback(() => {
    setMutationEpoch((n) => n + 1);
  }, []);

  const refreshUnreadCount = useCallback(async ({ force = false } = {}) => {
    const targetUserId = activeUserIdRef.current;
    if (!targetUserId || stoppedForAuthRef.current) {
      return 0;
    }
    if (unreadInFlightRef.current && !force) {
      return undefined;
    }

    if (force && pollAbortRef.current) {
      pollAbortRef.current.abort();
    }

    const controller = new AbortController();
    pollAbortRef.current = controller;
    const seq = ++unreadSeqRef.current;
    unreadInFlightRef.current = true;
    lastUnreadFetchTsRef.current = Date.now();

    try {
      const data = await notificationsAPI.getUnreadCount({ signal: controller.signal });
      if (controller.signal.aborted || seq !== unreadSeqRef.current || activeUserIdRef.current !== targetUserId) {
        return undefined;
      }
      failureCountRef.current = 0;
      setUnreadError('');
      setUnreadState({
        userId: targetUserId,
        count: data.unread_count,
        messageCount: typeof data.unread_message_count === 'number' ? data.unread_message_count : 0,
      });
      return data.unread_count;
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        return undefined;
      }
      if (seq !== unreadSeqRef.current || activeUserIdRef.current !== targetUserId) {
        return undefined;
      }
      if (err?.status === 401 || err?.status === 403) {
        stoppedForAuthRef.current = true;
        clearScheduledPoll();
        return undefined;
      }
      failureCountRef.current += 1;
      setUnreadError(err?.detail || err?.error || 'Unable to sync notification count.');
      return undefined;
    } finally {
      if (pollAbortRef.current === controller) {
        unreadInFlightRef.current = false;
        pollAbortRef.current = null;
      }
    }
  }, [clearScheduledPoll]);

  // Automatic smart polling: pauses when hidden, refreshes on visible/focus, backs off on failures
  useEffect(() => {
    clearScheduledPoll();
    if (pollAbortRef.current) {
      pollAbortRef.current.abort();
      pollAbortRef.current = null;
    }
    if (recentAbortRef.current) {
      recentAbortRef.current.abort();
      recentAbortRef.current = null;
    }
    failureCountRef.current = 0;
    stoppedForAuthRef.current = false;
    unreadInFlightRef.current = false;
    inFlightMutationsRef.current.clear();

    if (authLoading || !userId || agreementsPending) {
      unreadSeqRef.current += 1;
      recentSeqRef.current += 1;
      return undefined;
    }

    let cancelled = false;

    const scheduleNext = () => {
      clearScheduledPoll();
      if (cancelled || stoppedForAuthRef.current || activeUserIdRef.current !== userId) {
        return;
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const backoffFactor = Math.min(6, Math.pow(2, failureCountRef.current));
      const delay = Math.min(MAX_BACKOFF_MS, BASE_POLL_INTERVAL_MS * backoffFactor);
      pollTimerRef.current = setTimeout(async () => {
        if (cancelled) return;
        await refreshUnreadCount();
        scheduleNext();
      }, delay);
    };

    const runImmediateAndSchedule = async () => {
      if (cancelled) return;
      await refreshUnreadCount();
      scheduleNext();
    };

    runImmediateAndSchedule();

    const handleVisibilityChange = () => {
      if (cancelled) return;
      if (document.visibilityState === 'hidden') {
        clearScheduledPoll();
        return;
      }
      const elapsed = Date.now() - lastUnreadFetchTsRef.current;
      if (elapsed >= FOCUS_REFRESH_DEBOUNCE_MS) {
        runImmediateAndSchedule();
      } else {
        scheduleNext();
      }
    };

    const handleFocus = () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      const elapsed = Date.now() - lastUnreadFetchTsRef.current;
      if (elapsed >= FOCUS_REFRESH_DEBOUNCE_MS) {
        runImmediateAndSchedule();
      }
    };

    const handleChatActivity = () => {
      if (cancelled) return;
      runImmediateAndSchedule();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('cu-marketplace:chat-activity', handleChatActivity);

    return () => {
      cancelled = true;
      clearScheduledPoll();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('cu-marketplace:chat-activity', handleChatActivity);
      if (pollAbortRef.current) {
        pollAbortRef.current.abort();
        pollAbortRef.current = null;
      }
      if (recentAbortRef.current) {
        recentAbortRef.current.abort();
        recentAbortRef.current = null;
      }
    };
  }, [userId, authLoading, agreementsPending, clearScheduledPoll, refreshUnreadCount]);

  const fetchRecentNotifications = useCallback(async () => {
    const targetUserId = activeUserIdRef.current;
    if (!targetUserId) return [];

    if (recentAbortRef.current) {
      recentAbortRef.current.abort();
    }
    const controller = new AbortController();
    recentAbortRef.current = controller;
    const seq = ++recentSeqRef.current;

    try {
      setRecentLoading(true);
      setRecentError('');
      const data = await notificationsAPI.getNotifications(
        { page: 1, page_size: 5 },
        { signal: controller.signal }
      );
      if (controller.signal.aborted || seq !== recentSeqRef.current || activeUserIdRef.current !== targetUserId) {
        return [];
      }
      setRecentState({ userId: targetUserId, items: data.results });
      return data.results;
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        return [];
      }
      if (seq !== recentSeqRef.current || activeUserIdRef.current !== targetUserId) {
        return [];
      }
      setRecentError(err?.detail || err?.error || 'Unable to load recent notifications.');
      return [];
    } finally {
      if (seq === recentSeqRef.current && !controller.signal.aborted) {
        setRecentLoading(false);
      }
      if (recentAbortRef.current === controller) {
        recentAbortRef.current = null;
      }
    }
  }, []);

  const markAsRead = useCallback(async (notificationId) => {
    const targetUserId = activeUserIdRef.current;
    if (!targetUserId || !notificationId) {
      return { ok: false };
    }
    const lockKey = `read:${notificationId}`;
    if (inFlightMutationsRef.current.has(lockKey)) {
      return { ok: false, duplicate: true };
    }

    inFlightMutationsRef.current.add(lockKey);
    setPendingIds((prev) => ({ ...prev, [notificationId]: true }));

    try {
      const updated = await notificationsAPI.markAsRead(notificationId);
      if (activeUserIdRef.current !== targetUserId) {
        return { ok: false, stale: true };
      }

      setRecentState((prev) => {
        if (prev.userId !== targetUserId) return prev;
        return {
          userId: targetUserId,
          items: prev.items.map((item) => (item.id === notificationId ? { ...item, ...updated, is_read: true } : item)),
        };
      });

      refreshUnreadCount({ force: true });
      setMutationEpoch((n) => n + 1);
      return { ok: true, notification: updated };
    } catch (err) {
      return { ok: false, status: err?.status, error: err?.detail || err?.error || 'Failed to mark notification as read.' };
    } finally {
      inFlightMutationsRef.current.delete(lockKey);
      setPendingIds((prev) => {
        if (!prev[notificationId]) return prev;
        const copy = { ...prev };
        delete copy[notificationId];
        return copy;
      });
    }
  }, [refreshUnreadCount]);

  const markAllAsRead = useCallback(async () => {
    const targetUserId = activeUserIdRef.current;
    if (!targetUserId) return { ok: false };
    if (inFlightMutationsRef.current.has('mark_all')) {
      return { ok: false, duplicate: true };
    }

    inFlightMutationsRef.current.add('mark_all');
    setMarkingAllRead(true);
    try {
      const res = await notificationsAPI.markAllAsRead();
      if (activeUserIdRef.current !== targetUserId) {
        return { ok: false, stale: true };
      }
      const nextUnread = typeof res?.unread_count === 'number' ? res.unread_count : 0;
      setUnreadState((prev) => ({
        userId: targetUserId,
        count: nextUnread,
        messageCount: prev.userId === targetUserId ? prev.messageCount : 0,
      }));
      setRecentState((prev) => {
        if (prev.userId !== targetUserId) return prev;
        return {
          userId: targetUserId,
          items: prev.items.map((item) => ({ ...item, is_read: true })),
        };
      });
      setMutationEpoch((n) => n + 1);
      return { ok: true, unread_count: nextUnread };
    } catch (err) {
      return { ok: false, status: err?.status, error: err?.detail || err?.error || 'Failed to mark notifications as read.' };
    } finally {
      inFlightMutationsRef.current.delete('mark_all');
      setMarkingAllRead(false);
    }
  }, []);

  const deleteNotification = useCallback(async (notificationId) => {
    const targetUserId = activeUserIdRef.current;
    if (!targetUserId || !notificationId) return { ok: false };
    const lockKey = `del:${notificationId}`;
    if (inFlightMutationsRef.current.has(lockKey)) {
      return { ok: false, duplicate: true };
    }

    inFlightMutationsRef.current.add(lockKey);
    setPendingIds((prev) => ({ ...prev, [notificationId]: true }));

    try {
      await notificationsAPI.deleteNotification(notificationId);
      if (activeUserIdRef.current !== targetUserId) {
        return { ok: false, stale: true };
      }
      setRecentState((prev) => {
        if (prev.userId !== targetUserId) return prev;
        return {
          userId: targetUserId,
          items: prev.items.filter((item) => item.id !== notificationId),
        };
      });
      refreshUnreadCount({ force: true });
      setMutationEpoch((n) => n + 1);
      return { ok: true };
    } catch (err) {
      return { ok: false, status: err?.status, error: err?.detail || err?.error || 'Failed to delete notification.' };
    } finally {
      inFlightMutationsRef.current.delete(lockKey);
      setPendingIds((prev) => {
        if (!prev[notificationId]) return prev;
        const copy = { ...prev };
        delete copy[notificationId];
        return copy;
      });
    }
  }, [refreshUnreadCount]);

  const unreadCount = unreadState.userId === userId && userId ? unreadState.count : 0;
  const unreadMessageCount = unreadState.userId === userId && userId ? unreadState.messageCount : 0;
  const recentNotifications = useMemo(
    () => (recentState.userId === userId && userId ? recentState.items : []),
    [recentState, userId]
  );

  const value = useMemo(
    () => ({
      unreadCount,
      unreadMessageCount,
      recentNotifications,
      recentLoading,
      recentError,
      unreadError,
      pendingIds,
      markingAllRead,
      mutationEpoch,
      bumpMutationEpoch,
      refreshUnreadCount,
      fetchRecentNotifications,
      markAsRead,
      markAllAsRead,
      deleteNotification,
    }),
    [
      unreadCount,
      unreadMessageCount,
      recentNotifications,
      recentLoading,
      recentError,
      unreadError,
      pendingIds,
      markingAllRead,
      mutationEpoch,
      bumpMutationEpoch,
      refreshUnreadCount,
      fetchRecentNotifications,
      markAsRead,
      markAllAsRead,
      deleteNotification,
    ]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
};
