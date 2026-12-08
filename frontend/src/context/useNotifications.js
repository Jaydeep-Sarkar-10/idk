import { createContext, useContext } from 'react';

export const NotificationContext = createContext({
  unreadCount: 0,
  recentNotifications: [],
  recentLoading: false,
  recentError: '',
  unreadError: '',
  pendingIds: {},
  markingAllRead: false,
  refreshUnreadCount: async () => 0,
  fetchRecentNotifications: async () => [],
  markAsRead: async () => ({ ok: false }),
  markAllAsRead: async () => ({ ok: false }),
  deleteNotification: async () => ({ ok: false }),
  bumpMutationEpoch: () => {},
  mutationEpoch: 0,
});

export const useNotifications = () => useContext(NotificationContext);
