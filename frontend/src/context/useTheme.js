import { createContext, useContext } from 'react';

export const THEME_STORAGE_KEY = 'cu-marketplace-theme';
export const VALID_THEMES = ['light', 'dark', 'system'];

export const ThemeContext = createContext(null);

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
};
