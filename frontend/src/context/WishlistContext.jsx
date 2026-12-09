import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { listingsAPI } from '../api/listings';
import { WishlistContext } from './useWishlist';

export const WishlistProvider = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const agreementsPending = Boolean(user?.agreement_status?.requires_acceptance);

  // Context-keyed state guarantees instant reset when user logs out or switches accounts
  const [wishlistState, setWishlistState] = useState({ userId: null, ids: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingIds, setPendingIds] = useState({});

  const activeUserIdRef = useRef(userId);
  const fetchSeqRef = useRef(0);
  const inFlightRef = useRef(new Set());

  useEffect(() => {
    activeUserIdRef.current = userId;
  }, [userId]);

  const refreshWishlistIds = useCallback(async () => {
    const targetUserId = activeUserIdRef.current;
    if (!targetUserId) {
      fetchSeqRef.current += 1;
      return [];
    }

    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setError('');
      const data = await listingsAPI.getWishlistIds();
      if (seq !== fetchSeqRef.current || activeUserIdRef.current !== targetUserId) {
        return [];
      }
      const ids = Array.isArray(data?.listing_ids) ? data.listing_ids : [];
      setWishlistState({ userId: targetUserId, ids });
      return ids;
    } catch (err) {
      if (seq !== fetchSeqRef.current || activeUserIdRef.current !== targetUserId) {
        return [];
      }
      setError(err?.detail || err?.error || 'Unable to sync your Wishlist.');
      return [];
    } finally {
      if (seq === fetchSeqRef.current && activeUserIdRef.current === targetUserId) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (authLoading) return undefined;

    if (!userId || agreementsPending) {
      fetchSeqRef.current += 1;
      inFlightRef.current.clear();
      return undefined;
    }

    let cancelled = false;
    const seq = ++fetchSeqRef.current;
    listingsAPI
      .getWishlistIds()
      .then((data) => {
        if (cancelled || seq !== fetchSeqRef.current || activeUserIdRef.current !== userId) {
          return;
        }
        const ids = Array.isArray(data?.listing_ids) ? data.listing_ids : [];
        setWishlistState({ userId, ids });
        setError('');
      })
      .catch((err) => {
        if (cancelled || seq !== fetchSeqRef.current || activeUserIdRef.current !== userId) {
          return;
        }
        setError(err?.detail || err?.error || 'Unable to load Wishlist.');
      });

    return () => {
      cancelled = true;
    };
  }, [userId, authLoading, agreementsPending]);

  const savedIds = useMemo(
    () => (wishlistState.userId === userId && userId ? wishlistState.ids : []),
    [wishlistState, userId]
  );

  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

  const saveToWishlist = useCallback(async (listingId) => {
    const requestUserId = activeUserIdRef.current;
    if (!requestUserId) {
      return { ok: false, unauthenticated: true, error: 'Please log in to save listings.' };
    }
    if (inFlightRef.current.has(listingId)) {
      return { ok: false, duplicate: true };
    }

    inFlightRef.current.add(listingId);
    setPendingIds((prev) => ({ ...prev, [listingId]: true }));
    setError('');

    try {
      await listingsAPI.saveListing(listingId);
      if (activeUserIdRef.current !== requestUserId) {
        return { ok: false, stale: true };
      }
      setWishlistState((prev) => {
        const base = prev.userId === requestUserId ? prev.ids : [];
        if (base.includes(listingId)) return { userId: requestUserId, ids: base };
        return { userId: requestUserId, ids: [listingId, ...base] };
      });
      return { ok: true };
    } catch (err) {
      const msg = err?.detail || err?.error || 'Failed to save listing to Wishlist.';
      if (activeUserIdRef.current === requestUserId) {
        setError(msg);
      }
      return { ok: false, status: err?.status, code: err?.code, error: msg };
    } finally {
      inFlightRef.current.delete(listingId);
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[listingId];
        return next;
      });
    }
  }, []);

  const removeFromWishlist = useCallback(async (listingId) => {
    const requestUserId = activeUserIdRef.current;
    if (!requestUserId) {
      return { ok: false, unauthenticated: true, error: 'Please log in to manage your Wishlist.' };
    }
    if (inFlightRef.current.has(listingId)) {
      return { ok: false, duplicate: true };
    }

    inFlightRef.current.add(listingId);
    setPendingIds((prev) => ({ ...prev, [listingId]: true }));
    setError('');

    try {
      await listingsAPI.removeSavedListing(listingId);
      if (activeUserIdRef.current !== requestUserId) {
        return { ok: false, stale: true };
      }
      setWishlistState((prev) => {
        const base = prev.userId === requestUserId ? prev.ids : [];
        return { userId: requestUserId, ids: base.filter((id) => id !== listingId) };
      });
      return { ok: true };
    } catch (err) {
      const msg = err?.detail || err?.error || 'Failed to remove listing from Wishlist.';
      if (activeUserIdRef.current === requestUserId) {
        setError(msg);
      }
      return { ok: false, status: err?.status, code: err?.code, error: msg };
    } finally {
      inFlightRef.current.delete(listingId);
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[listingId];
        return next;
      });
    }
  }, []);

  const toggleWishlist = useCallback(
    async (listingId) => {
      if (savedSet.has(listingId)) {
        return removeFromWishlist(listingId);
      }
      return saveToWishlist(listingId);
    },
    [savedSet, removeFromWishlist, saveToWishlist]
  );

  const value = useMemo(
    () => ({
      savedIds,
      savedSet,
      count: savedIds.length,
      loading,
      error,
      pendingIds,
      isSaved: (listingId) => savedSet.has(listingId),
      isPending: (listingId) => Boolean(pendingIds[listingId]),
      saveToWishlist,
      removeFromWishlist,
      toggleWishlist,
      refreshWishlistIds,
    }),
    [
      savedIds,
      savedSet,
      loading,
      error,
      pendingIds,
      saveToWishlist,
      removeFromWishlist,
      toggleWishlist,
      refreshWishlistIds,
    ]
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
};
