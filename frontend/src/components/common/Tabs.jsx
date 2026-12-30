import React from 'react';
import './Tabs.css';

export const Tabs = ({
  items = [],
  activeKey,
  onChange,
  ariaLabel = 'Tabs',
  className = '',
}) => {
  return (
    <div className={`ui-tabs ${className}`.trim()} role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const isActive = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`ui-tab ${isActive ? 'active' : ''}`}
            onClick={() => onChange(item.key)}
          >
            <span>{item.label}</span>
            {item.count !== undefined && item.count !== null && (
              <span className="ui-tab-count">{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export default Tabs;
