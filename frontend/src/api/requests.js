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

  if (res.status === 401 && localStorage.getItem('access_token')) {
    try {
      const refreshed = await authAPI.refreshToken();
      if (refreshed?.access) {
        localStorage.setItem('access_token', refreshed.access);
        res = await doFetch();
      }
    } catch {
      // Refresh failed; allow error handling below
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

export const requestsAPI = {
  /**
   * Fetch paginated OPEN campus requests with optional category, search, and budget filters.
   */
  async getRequests(params = {}) {
    const query = new URLSearchParams();
    if (params.category && params.category !== 'ALL') {
      query.set('category', params.category);
    }
    if (params.search && params.search.trim()) {
      query.set('search', params.search.trim());
    }
    if (params.min_budget !== undefined && params.min_budget !== '' && params.min_budget !== null) {
      query.set('min_budget', params.min_budget);
    }
    if (params.max_budget !== undefined && params.max_budget !== '' && params.max_budget !== null) {
      query.set('max_budget', params.max_budget);
    }
    if (params.page) {
      query.set('page', params.page);
    }

    const qs = query.toString();
    const url = `${API_BASE_URL}/api/requests/${qs ? `?${qs}` : ''}`;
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
   * Fetch details of a single campus request.
   */
  async getRequest(id) {
    return requestWithAuth(`${API_BASE_URL}/api/requests/${id}/`, {
      method: 'GET',
    });
  },

  /**
   * Create a new campus request as the authenticated student.
   */
  async createRequest(payload) {
    return requestWithAuth(`${API_BASE_URL}/api/requests/`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Update an existing campus request (owner only).
   */
  async updateRequest(id, payload) {
    return requestWithAuth(`${API_BASE_URL}/api/requests/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Delete a campus request (owner only).
   */
  async deleteRequest(id) {
    return requestWithAuth(`${API_BASE_URL}/api/requests/${id}/`, {
      method: 'DELETE',
    });
  },

  /**
   * Fetch requests created by the authenticated student (all statuses).
   */
  async getMyRequests() {
    return requestWithAuth(`${API_BASE_URL}/api/requests/my-requests/`, {
      method: 'GET',
    });
  },
};
