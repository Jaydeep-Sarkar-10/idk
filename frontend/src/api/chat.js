import { authAPI } from './auth';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
const WS_BASE_URL = import.meta.env.VITE_WS_BASE_URL || 'ws://localhost:8000';

const getAuthHeaders = () => {
  const token = localStorage.getItem('access_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

async function requestWithAuth(url, options = {}) {
  const doFetch = () =>
    fetch(url, {
      ...options,
      headers: {
        ...getAuthHeaders(),
        ...(options.headers || {}),
      },
      credentials: 'include',
    });

  let res = await doFetch();
  if (res.status === 401 && localStorage.getItem('access_token')) {
    try {
      await authAPI.refreshAccessToken();
      res = await doFetch();
    } catch {
      // Session invalidation already handled by refreshAccessToken
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errObj = typeof data === 'object' && data !== null ? { ...data } : { detail: 'Request failed.' };
    errObj.status = res.status;
    throw errObj;
  }
  return data;
}

export const chatAPI = {
  /**
   * List all conversations for the authenticated user.
   */
  async getConversations() {
    return requestWithAuth(`${API_BASE_URL}/api/chat/conversations/`, { method: 'GET' });
  },

  /**
   * Retrieve a single conversation by ID.
   */
  async getConversation(id) {
    return requestWithAuth(`${API_BASE_URL}/api/chat/conversations/${id}/`, { method: 'GET' });
  },

  /**
   * Create or retrieve an existing conversation with another student.
   */
  async createOrGetConversation({ other_user_id, listing_id, request_id, listing_title }) {
    return requestWithAuth(`${API_BASE_URL}/api/chat/conversations/`, {
      method: 'POST',
      body: JSON.stringify({
        other_user_id: other_user_id || null,
        listing_id: listing_id || null,
        request_id: request_id || null,
        listing_title: listing_title || null,
      }),
    });
  },

  /**
   * Fetch paginated message history for a conversation.
   */
  async getMessages(conversationId, page = 1) {
    return requestWithAuth(`${API_BASE_URL}/api/chat/conversations/${conversationId}/messages/?page=${page}`, {
      method: 'GET',
    });
  },

  /**
   * Request a short-lived single-use WebSocket authentication ticket.
   */
  async getWsTicket() {
    return requestWithAuth(`${API_BASE_URL}/api/chat/ws-ticket/`, { method: 'POST' });
  },

  /**
   * Construct the secure WebSocket URL with the single-use ticket.
   */
  getWsUrl(conversationId, ticket) {
    const base = WS_BASE_URL.replace(/^http/, 'ws');
    return `${base}/ws/chat/${conversationId}/?ticket=${encodeURIComponent(ticket)}`;
  },
};
