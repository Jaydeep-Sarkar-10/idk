import { authAPI } from './auth';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

const getAuthHeaders = (includeJson = true) => {
  const token = localStorage.getItem('access_token');
  return {
    ...(includeJson ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

async function requestWithAuth(url, options = {}) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const doFetch = () =>
    fetch(url, {
      ...options,
      headers: {
        ...getAuthHeaders(options.body !== undefined && !isFormData),
        ...(options.headers || {}),
      },
      credentials: 'include',
    });

  let res;
  try {
    res = await doFetch();
  } catch {
    throw { status: 0, code: 'network_error', detail: 'Network error. Please check your connection and try again.' };
  }

  // Refresh access token once on 401 if a refresh cookie is available
  if (res.status === 401 && localStorage.getItem('access_token')) {
    try {
      const refreshed = await authAPI.refreshToken();
      if (refreshed?.access) {
        localStorage.setItem('access_token', refreshed.access);
        res = await doFetch();
      }
    } catch {
      // Refresh failed; fall through to error handling
    }
  }

  if (res.status === 204) {
    return null;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const retryAfterHeader = res.headers.get('Retry-After');
    const errObj = typeof data === 'object' && data !== null ? { ...data } : { detail: 'Request failed.' };
    errObj.status = res.status;
    if (retryAfterHeader && !errObj.retry_after) {
      const parsedRetry = parseInt(retryAfterHeader, 10);
      if (!Number.isNaN(parsedRetry)) {
        errObj.retry_after = parsedRetry;
      }
    }
    throw errObj;
  }
  return data;
}

export const listingsAPI = {
  /**
   * Fetch active listings with optional filtering, search, price range, and sorting.
   */
  async getListings(params = {}) {
    const query = new URLSearchParams();
    if (params.category && params.category !== 'ALL') {
      query.set('category', params.category);
    }
    if (params.listing_type && params.listing_type !== 'ALL') {
      query.set('listing_type', params.listing_type);
    }
    if (params.search && params.search.trim()) {
      query.set('search', params.search.trim());
    }
    if (params.min_price !== undefined && params.min_price !== '' && params.min_price !== null) {
      query.set('min_price', params.min_price);
    }
    if (params.max_price !== undefined && params.max_price !== '' && params.max_price !== null) {
      query.set('max_price', params.max_price);
    }
    if (params.sort) {
      query.set('sort', params.sort);
    }

    const qs = query.toString();
    const url = `${API_BASE_URL}/api/listings/${qs ? `?${qs}` : ''}`;
    const res = await fetch(url, {
      headers: getAuthHeaders(false),
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw data;
    }
    return data;
  },

  /**
   * Fetch a single listing by ID.
   */
  async getListing(id) {
    return requestWithAuth(`${API_BASE_URL}/api/listings/${id}/`, {
      method: 'GET',
    });
  },

  /**
   * Create a new listing as the authenticated user.
   * Accepts a plain object (JSON) or FormData (multipart/form-data when an image is attached).
   */
  async createListing(payload) {
    const body = payload instanceof FormData ? payload : JSON.stringify(payload);
    return requestWithAuth(`${API_BASE_URL}/api/listings/`, {
      method: 'POST',
      body,
    });
  },

  /**
   * Update an existing listing (owner only).
   * Accepts a plain object (JSON) or FormData (multipart/form-data for image replacement).
   */
  async updateListing(id, payload) {
    const body = payload instanceof FormData ? payload : JSON.stringify(payload);
    return requestWithAuth(`${API_BASE_URL}/api/listings/${id}/`, {
      method: 'PATCH',
      body,
    });
  },

  /**
   * Explicitly remove the product photograph from a listing (owner only).
   */
  async removeListingImage(id) {
    return requestWithAuth(`${API_BASE_URL}/api/listings/${id}/image/`, {
      method: 'DELETE',
    });
  },

  /**
   * Delete an existing listing (owner only).
   */
  async deleteListing(id) {
    return requestWithAuth(`${API_BASE_URL}/api/listings/${id}/`, {
      method: 'DELETE',
    });
  },

  /**
   * Fetch all listings created by the authenticated user.
   */
  async getMyListings() {
    return requestWithAuth(`${API_BASE_URL}/api/listings/my-listings/`, {
      method: 'GET',
    });
  },

  /**
   * Explicitly reveal the seller's mobile number for an eligible listing.
   * Never prefetch or cache the returned number.
   */
  async revealSellerPhone(listingId) {
    return requestWithAuth(`${API_BASE_URL}/api/listings/${listingId}/contact/`, {
      method: 'POST',
      cache: 'no-store',
    });
  },

  /**
   * Fetch all Wishlist items for the authenticated user.
   */
  async getWishlist() {
    return requestWithAuth(`${API_BASE_URL}/api/listings/wishlist/`, {
      method: 'GET',
    });
  },

  /**
   * Fetch lightweight saved listing IDs and count for the authenticated user.
   */
  async getWishlistIds() {
    return requestWithAuth(`${API_BASE_URL}/api/listings/wishlist/ids/`, {
      method: 'GET',
    });
  },

  /**
   * Idempotently save a listing to the authenticated user's Wishlist.
   */
  async saveListing(listingId) {
    return requestWithAuth(`${API_BASE_URL}/api/listings/wishlist/${listingId}/`, {
      method: 'POST',
    });
  },

  /**
   * Idempotently remove a listing from the authenticated user's Wishlist.
   */
  async removeSavedListing(listingId) {
    return requestWithAuth(`${API_BASE_URL}/api/listings/wishlist/${listingId}/`, {
      method: 'DELETE',
    });
  },
};
