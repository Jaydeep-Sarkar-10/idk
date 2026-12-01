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
  const doFetch = () =>
    fetch(url, {
      ...options,
      headers: {
        ...getAuthHeaders(options.body !== undefined),
        ...(options.headers || {}),
      },
      credentials: 'include',
    });

  let res = await doFetch();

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
    throw data;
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
   */
  async createListing(payload) {
    return requestWithAuth(`${API_BASE_URL}/api/listings/`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Update an existing listing (owner only).
   */
  async updateListing(id, payload) {
    return requestWithAuth(`${API_BASE_URL}/api/listings/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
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
};
