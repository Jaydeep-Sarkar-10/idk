const API_BASE_URL = 'http://localhost:8000/api/accounts';

export const authAPI = {
  async signup(data) {
    const res = await fetch(`${API_BASE_URL}/signup/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw err;
    }
    return res.json();
  },

  async login(data) {
    const res = await fetch(`${API_BASE_URL}/login/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw err;
    }
    return res.json();
  },

  async googleLogin(idToken) {
    const res = await fetch(`${API_BASE_URL}/google/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ id_token: idToken }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw err;
    }
    return res.json();
  },

  async logout(token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const res = await fetch(`${API_BASE_URL}/logout/`, {
      method: 'POST',
      headers,
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Logout failed');
    return res.json();
  },

  async getMe(token) {
    const res = await fetch(`${API_BASE_URL}/me/`, {
      headers: {
        'Authorization': `Bearer ${token}`
      },
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to fetch user');
    return res.json();
  },

  async updateMe(token, data) {
    const res = await fetch(`${API_BASE_URL}/me/`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      credentials: 'include',
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json();
      throw err;
    }
    return res.json();
  },

  async refreshToken() {
    const res = await fetch(`${API_BASE_URL}/token/refresh/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Session expired');
    return res.json();
  },

  async _requestWithAuth(path, options = {}) {
    const doFetch = () => {
      const token = localStorage.getItem('access_token');
      return fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers: {
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.headers || {}),
        },
        credentials: 'include',
      });
    };

    let res = await doFetch();
    if (res.status === 401 && localStorage.getItem('access_token')) {
      try {
        const refreshed = await this.refreshToken();
        if (refreshed?.access) {
          localStorage.setItem('access_token', refreshed.access);
          res = await doFetch();
        }
      } catch {
        // Fall through to error handling
      }
    }

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { detail: text || 'Request failed.' };
    }

    if (!res.ok) {
      const retryAfterHeader = res.headers.get('Retry-After');
      const errObj = typeof data === 'object' && data !== null ? { ...data } : { detail: 'Request failed.' };
      errObj.status = res.status;
      if (retryAfterHeader && !errObj.retry_after) {
        errObj.retry_after = parseInt(retryAfterHeader, 10);
      }
      throw errObj;
    }

    return data;
  },

  async getUniversities() {
    const res = await fetch(`${API_BASE_URL}/universities/`, {
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to load universities');
    return res.json();
  },

  async getStudentStatus() {
    return this._requestWithAuth('/student/status/', { method: 'GET' });
  },

  async sendStudentOtp(payload) {
    return this._requestWithAuth('/student/send-otp/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async verifyStudentOtp(payload) {
    return this._requestWithAuth('/student/verify-otp/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
};
