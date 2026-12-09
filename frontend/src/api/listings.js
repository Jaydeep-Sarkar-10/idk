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
  } catch (err) {
    if (err?.name === 'AbortError' || options.signal?.aborted) {
      throw err;
    }
    throw { status: 0, code: 'network_error', detail: 'Network error. Please check your connection and try again.' };
  }

  // Refresh access token once on 401 if a refresh cookie is available
  if (res.status === 401 && localStorage.getItem('access_token') && !options.signal?.aborted) {
    try {
      const refreshed = await authAPI.refreshToken();
      if (refreshed?.access) {
        localStorage.setItem('access_token', refreshed.access);
        res = await doFetch();
      }
    } catch {
      localStorage.removeItem('access_token');
      window.dispatchEvent(new CustomEvent('sasta:session-invalidated'));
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
   * Fetch paginated active listings with optional filtering, search, price range, and sorting.
   */
  async getListings(params = {}, options = {}) {
    const query = new URLSearchParams();
    if (params.page !== undefined && params.page !== null && params.page !== '') {
      query.set('page', String(params.page));
    }
    if (params.page_size !== undefined && params.page_size !== null && params.page_size !== '') {
      query.set('page_size', String(params.page_size));
    }
    if (params.category && params.category !== 'ALL') {
      query.set('category', params.category);
    }
    if (params.listing_type && params.listing_type !== 'ALL') {
      query.set('listing_type', params.listing_type);
    }
    if (params.seller_id !== undefined && params.seller_id !== null && String(params.seller_id).trim() !== '') {
      query.set('seller_id', String(params.seller_id).trim());
    }
    if (params.search && params.search.trim()) {
      query.set('search', params.search.trim());
    }
    if (params.min_price !== undefined && params.min_price !== '' && params.min_price !== null) {
      query.set('min_price', String(params.min_price).trim());
    }
    if (params.max_price !== undefined && params.max_price !== '' && params.max_price !== null) {
      query.set('max_price', String(params.max_price).trim());
    }
    if (params.sort) {
      query.set('sort', params.sort);
    }

    const qs = query.toString();
    const url = `${API_BASE_URL}/api/listings/${qs ? `?${qs}` : ''}`;
    const signal = options.signal || params.signal;
    const data = await requestWithAuth(url, {
      method: 'GET',
      ...(signal ? { signal } : {}),
    });

    if (Array.isArray(data)) {
      return {
        count: data.length,
        next: null,
        previous: null,
        results: data,
      };
    }

    if (!data || typeof data !== 'object' || !Array.isArray(data.results)) {
      throw {
        status: 500,
        code: 'invalid_response',
        detail: 'Unexpected response format received from marketplace API.',
      };
    }

    return {
      count: typeof data.count === 'number' && Number.isFinite(data.count) ? data.count : data.results.length,
      next: data.next ?? null,
      previous: data.previous ?? null,
      results: data.results,
    };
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
