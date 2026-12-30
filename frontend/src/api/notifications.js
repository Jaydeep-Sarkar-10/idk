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

  let res;
  try {
    res = await doFetch();
  } catch (err) {
    if (err?.name === 'AbortError' || options.signal?.aborted) {
      throw err;
    }
    throw {
      status: 0,
      code: 'network_error',
      detail: 'Network error. Please check your connection and try again.',
    };
  }

  if (res.status === 401 && localStorage.getItem('access_token') && !options.signal?.aborted) {
    try {
      await authAPI.refreshAccessToken();
      res = await doFetch();
    } catch {
      // Session invalidation already handled by refreshAccessToken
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

export const notificationsAPI = {
  async getNotifications(params = {}, options = {}) {
    const query = new URLSearchParams();
    if (params.page !== undefined && params.page !== null && params.page !== '') {
      query.set('page', String(params.page));
    }
    if (params.page_size !== undefined && params.page_size !== null && params.page_size !== '') {
      query.set('page_size', String(params.page_size));
    }
    if (params.unread !== undefined && params.unread !== null && params.unread !== '') {
      query.set('unread', String(params.unread));
    }
    if (params.category && params.category !== 'all') {
      query.set('category', params.category);
    }

    const qs = query.toString();
    const url = `${API_BASE_URL}/api/notifications/${qs ? `?${qs}` : ''}`;
    const signal = options.signal || params.signal;
    const data = await requestWithAuth(url, {
      method: 'GET',
      ...(signal ? { signal } : {}),
    });

    if (!data || typeof data !== 'object' || !Array.isArray(data.results)) {
      throw {
        status: 500,
        code: 'invalid_response',
        detail: 'Unexpected response format from notifications service.',
      };
    }

    return {
      count: typeof data.count === 'number' && Number.isFinite(data.count) ? data.count : data.results.length,
      next: data.next ?? null,
      previous: data.previous ?? null,
      results: data.results,
    };
  },

  async getUnreadCount(options = {}) {
    const data = await requestWithAuth(`${API_BASE_URL}/api/notifications/unread-count/`, {
      method: 'GET',
      ...(options.signal ? { signal: options.signal } : {}),
    });
    const raw = data?.unread_count;
    const rawMessages = data?.unread_message_count;
    return {
      unread_count: typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : 0,
      unread_message_count:
        typeof rawMessages === 'number' && Number.isFinite(rawMessages) && rawMessages >= 0 ? rawMessages : 0,
    };
  },

  async markAsRead(notificationId, options = {}) {
    return requestWithAuth(`${API_BASE_URL}/api/notifications/${notificationId}/read/`, {
      method: 'PATCH',
      ...(options.signal ? { signal: options.signal } : {}),
    });
  },

  async markAllAsRead(options = {}) {
    return requestWithAuth(`${API_BASE_URL}/api/notifications/mark-all-read/`, {
      method: 'POST',
      ...(options.signal ? { signal: options.signal } : {}),
    });
  },

  async deleteNotification(notificationId, options = {}) {
    return requestWithAuth(`${API_BASE_URL}/api/notifications/${notificationId}/`, {
      method: 'DELETE',
      ...(options.signal ? { signal: options.signal } : {}),
    });
  },
};
