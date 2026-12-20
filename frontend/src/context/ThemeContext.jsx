import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { THEME_STORAGE_KEY, ThemeContext, VALID_THEMES } from './useTheme';

function readStoredPreference() {
  try {
    const raw = window.localStorage?.getItem(THEME_STORAGE_KEY);
    return VALID_THEMES.includes(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

function getSystemTheme() {
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // Ignore restricted environments
  }
  return 'light';
}

function applyThemeToDocument(preference, resolvedTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = resolvedTheme;
  root.dataset.themePreference = preference;
  root.style.colorScheme = resolvedTheme;

  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', preference === 'system' ? 'light dark' : resolvedTheme);
  }
}

export const ThemeProvider = ({ children }) => {
  const [theme, setThemeState] = useState(() => readStoredPreference());
  const [systemTheme, setSystemTheme] = useState(() => getSystemTheme());

  const resolvedTheme = theme === 'system' ? systemTheme : theme;

  // Apply resolved theme and meta color-scheme immediately whenever preference or system theme changes
  useEffect(() => {
    applyThemeToDocument(theme, resolvedTheme);
  }, [theme, resolvedTheme]);

  // Enable smooth theme transitions only after initial paint to avoid FOUC motion
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const rafId = window.requestAnimationFrame(() => {
      document.documentElement.classList.add('theme-ready');
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Listen to operating system prefers-color-scheme changes with cleanup
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleChange = (event) => {
      setSystemTheme(event.matches ? 'dark' : 'light');
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }

    // Legacy Safari fallback
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  // Synchronize theme preference across browser tabs
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleStorage = (event) => {
      if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
      const next = VALID_THEMES.includes(event.newValue) ? event.newValue : readStoredPreference();
      setThemeState(next);
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const setTheme = useCallback((nextTheme) => {
    const normalized = VALID_THEMES.includes(nextTheme) ? nextTheme : 'system';
    setThemeState(normalized);
    try {
      window.localStorage?.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      // Safe fallback when storage is unavailable
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    setTheme(next);
  }, [resolvedTheme, setTheme]);

  const value = useMemo(
    () => ({
      theme,
      resolvedTheme,
      systemTheme,
      setTheme,
      toggleTheme,
    }),
    [theme, resolvedTheme, systemTheme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
