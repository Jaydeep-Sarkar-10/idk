import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI } from '../api/auth';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Initialize auth state cleanly, attempting coordinated refresh-cookie recovery if access_token expired.
  useEffect(() => {
    let active = true;
    const initAuth = async () => {
      const token = localStorage.getItem('access_token');
      if (token) {
        try {
          const userData = await authAPI.getMe(token);
          if (active) setUser(userData);
        } catch {
          try {
            const freshToken = await authAPI.refreshAccessToken();
            const userData = await authAPI.getMe(freshToken);
            if (active) setUser(userData);
          } catch {
            localStorage.removeItem('access_token');
            if (active) setUser(null);
          }
        }
      }
      if (active) setLoading(false);
    };
    initAuth();
    return () => {
      active = false;
    };
  }, []);

  const login = async (credentials) => {
    const data = await authAPI.login(credentials);
    localStorage.setItem('access_token', data.access);
    setUser(data.user);
    return data.user;
  };

  const googleLogin = async (idToken, agreementData = null) => {
    const data = await authAPI.googleLogin(idToken, agreementData);
    localStorage.setItem('access_token', data.access);
    setUser(data.user);
    return data.user;
  };

  const signup = async (userData) => {
    const data = await authAPI.signup(userData);
    localStorage.setItem('access_token', data.access);
    setUser(data.user);
    return data.user;
  };

  const acceptLegalAgreements = useCallback(async (payload) => {
    const data = await authAPI.acceptLegalAgreements(payload);
    if (data?.user) {
      setUser(data.user);
    }
    return data;
  }, []);

  const logout = async () => {
    try {
      const token = localStorage.getItem('access_token');
      if (token) {
        await authAPI.logout(token);
      }
    } catch (err) {
      console.error('Logout error', err);
    } finally {
      localStorage.removeItem('access_token');
      setUser(null);
    }
  };

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('access_token');
    if (!token) {
      setUser(null);
      return null;
    }
    try {
      const userData = await authAPI.getMe(token);
      setUser(userData);
      return userData;
    } catch {
      try {
        const refreshed = await authAPI.refreshToken();
        if (refreshed?.access) {
          localStorage.setItem('access_token', refreshed.access);
          const userData = await authAPI.getMe(refreshed.access);
          setUser(userData);
          return userData;
        }
      } catch {
        // Ignore refresh failures here
      }
      return null;
    }
  }, []);

  const clearLocalSession = useCallback(() => {
    localStorage.removeItem('access_token');
    setUser(null);
  }, []);

  useEffect(() => {
    const handleInvalidated = () => {
      clearLocalSession();
    };
    window.addEventListener('cu-marketplace:session-invalidated', handleInvalidated);
    return () => window.removeEventListener('cu-marketplace:session-invalidated', handleInvalidated);
  }, [clearLocalSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        refreshUser,
        clearLocalSession,
        login,
        googleLogin,
        signup,
        acceptLegalAgreements,
        logout,
        loading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
