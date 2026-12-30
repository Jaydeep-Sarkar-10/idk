const API_ORIGIN = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
const API_BASE_URL = `${API_ORIGIN}/api/accounts`;

let activeRefreshPromise = null;

export const authAPI = {
  async signup(data) {
    const res = await fetch(`${API_BASE_URL}/signup/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errObj = typeof payload === 'object' && payload !== null ? { ...payload } : { detail: 'Signup failed.' };
      errObj.status = res.status;
      throw errObj;
    }
    return payload;
  },

  async login(data) {
    const res = await fetch(`${API_BASE_URL}/login/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errObj = typeof payload === 'object' && payload !== null ? { ...payload } : { detail: 'Login failed.' };
      errObj.status = res.status;
      throw errObj;
    }
    return payload;
  },

  async googleLogin(idToken, agreementData = null) {
    const bodyPayload = {
      id_token: idToken,
      ...(agreementData && typeof agreementData === 'object' ? agreementData : {}),
    };
    const res = await fetch(`${API_BASE_URL}/google/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(bodyPayload),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errObj = typeof payload === 'object' && payload !== null ? { ...payload } : { detail: 'Google login failed.' };
      errObj.status = res.status;
      throw errObj;
    }
    return payload;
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

  async refreshAccessToken() {
    if (!activeRefreshPromise) {
      activeRefreshPromise = this.refreshToken()
        .then((refreshed) => {
          if (!refreshed?.access) {
            throw new Error('Session expired');
          }
          localStorage.setItem('access_token', refreshed.access);
          return refreshed.access;
        })
        .catch((err) => {
          localStorage.removeItem('access_token');
          window.dispatchEvent(new CustomEvent('cu-marketplace:session-invalidated'));
          throw err;
        })
        .finally(() => {
          activeRefreshPromise = null;
        });
    }
    return activeRefreshPromise;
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
        await this.refreshAccessToken();
        res = await doFetch();
      } catch {
        // Session invalidation already dispatched by refreshAccessToken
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

  async getPublicSeller(sellerId, options = {}) {
    const rawId = sellerId !== undefined && sellerId !== null ? String(sellerId).trim() : '';
    if (!/^\d+$/.test(rawId) || Number(rawId) < 1) {
      throw { status: 404, detail: 'This seller profile is unavailable.' };
    }

    let res;
    try {
      res = await fetch(`${API_BASE_URL}/sellers/${rawId}/`, {
        method: 'GET',
        credentials: 'include',
        ...(options.signal ? { signal: options.signal } : {}),
      });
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

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errObj = typeof data === 'object' && data !== null ? { ...data } : { detail: 'Unable to load seller profile.' };
      errObj.status = res.status;
      throw errObj;
    }
    return data;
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
  },

  async _publicPost(path, payload, options = {}) {
    let res;
    try {
      res = await fetch(`${API_BASE_URL}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        ...(options.signal ? { signal: options.signal } : {}),
      });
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
  },

  async requestPasswordReset(email, options = {}) {
    return this._publicPost('/password-reset/request/', { email }, options);
  },

  async validatePasswordResetToken(uid, token, options = {}) {
    return this._publicPost('/password-reset/validate/', { uid, token }, options);
  },

  async confirmPasswordReset({ uid, token, new_password, confirm_password }, options = {}) {
    return this._publicPost(
      '/password-reset/confirm/',
      { uid, token, new_password, confirm_password },
      options
    );
  },

  async getLegalCurrent(options = {}) {
    const includeSections = options.includeSections !== false;
    const qs = includeSections ? '' : '?include_sections=false';
    let res;
    try {
      res = await fetch(`${API_BASE_URL}/legal/current/${qs}`, {
        method: 'GET',
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch (err) {
      if (err?.name === 'AbortError' || options.signal?.aborted) {
        throw err;
      }
      throw {
        status: 0,
        code: 'network_error',
        detail: 'Unable to load legal document details right now.',
      };
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errObj = typeof data === 'object' && data !== null ? { ...data } : { detail: 'Unable to load legal documents.' };
      errObj.status = res.status;
      throw errObj;
    }
    return data;
  },

  async getLegalStatus() {
    return this._requestWithAuth('/legal/status/', { method: 'GET' });
  },

  async acceptLegalAgreements(payload) {
    return this._requestWithAuth('/legal/accept/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
};
