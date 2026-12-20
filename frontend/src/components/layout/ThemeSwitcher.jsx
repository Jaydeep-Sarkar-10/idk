import React from 'react';
import { useTheme } from '../../context/useTheme';
import { LiquidToggle, NimbusToggleIcons } from '../ui/liquid-glass-toggle';
import './ThemeSwitcher.css';

export default function ThemeSwitcher({ variant = 'desktop' }) {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const handleToggleChange = (checked) => {
    setTheme(checked ? 'dark' : 'light');
  };

  if (variant === 'mobile') {
    return (
      <div className="theme-mobile-group" role="group" aria-label="Appearance settings">
        <div className="theme-mobile-toggle-row">
          <div className="theme-mobile-copy">
            <span className="theme-mobile-label">Dark mode</span>
            <span className="theme-mobile-status">
              {isDark ? 'Dark' : 'Light'}
            </span>
          </div>
          <LiquidToggle
            size={64}
            tone={isDark ? 'dark' : 'light'}
            checked={isDark}
            onCheckedChange={handleToggleChange}
            icons={{ off: NimbusToggleIcons.sun, on: NimbusToggleIcons.moon }}
            label="Dark mode"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="theme-switcher-wrap">
      <LiquidToggle
        size={38}
        tone={isDark ? 'dark' : 'light'}
        checked={isDark}
        onCheckedChange={handleToggleChange}
        icons={{ off: NimbusToggleIcons.sun, on: NimbusToggleIcons.moon }}
        label="Dark mode"
      />
    </div>
  );
}
