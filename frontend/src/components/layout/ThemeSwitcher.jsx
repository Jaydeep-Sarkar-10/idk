import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../../context/useTheme';
import './ThemeSwitcher.css';

export default function ThemeSwitcher({ variant = 'desktop' }) {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const handleToggle = () => {
    setTheme(isDark ? 'light' : 'dark');
  };

  if (variant === 'mobile') {
    return (
      <div className="theme-mobile-group" role="group" aria-label="Appearance settings">
        <button
          type="button"
          className="theme-mobile-btn"
          onClick={handleToggle}
          aria-pressed={isDark}
        >
          <span className="theme-mobile-copy">
            <span className="theme-mobile-label">Appearance</span>
            <span className="theme-mobile-status">
              {isDark ? 'Dark mode' : 'Light mode'}
            </span>
          </span>
          <span className="theme-mobile-icon" aria-hidden="true">
            {isDark ? <Moon size={18} strokeWidth={1.75} /> : <Sun size={18} strokeWidth={1.75} />}
          </span>
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      className="theme-toggle-btn"
      onClick={handleToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {isDark ? (
        <Sun size={18} strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <Moon size={18} strokeWidth={1.75} aria-hidden="true" />
      )}
    </button>
  );
}
