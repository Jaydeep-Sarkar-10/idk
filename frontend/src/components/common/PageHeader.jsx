import React from 'react';
import './PageHeader.css';

export const PageHeader = ({
  title,
  subtitle,
  actions,
  className = '',
  bordered = true,
}) => {
  return (
    <header
      className={`ui-page-header ${bordered ? 'is-bordered' : ''} ${className}`.trim()}
    >
      <div className="ui-page-header-copy">
        <h1 className="ui-page-header-title">{title}</h1>
        {subtitle && (
          <p className="ui-page-header-subtitle" aria-live="polite">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="ui-page-header-actions">{actions}</div>}
    </header>
  );
};

export default PageHeader;
