import React from 'react';
import { X } from 'lucide-react';
import './Input.css';

export const Input = ({
  icon: Icon,
  onClear,
  clearLabel = 'Clear',
  className = '',
  wrapperClassName = '',
  value,
  ...props
}) => {
  const showWrapper = Boolean(Icon || onClear);

  if (!showWrapper) {
    return (
      <input
        className={`ui-input field-control ${className}`.trim()}
        value={value}
        {...props}
      />
    );
  }

  return (
    <div className={`ui-input-wrap ${wrapperClassName}`.trim()}>
      {Icon && (
        <Icon size={16} strokeWidth={1.75} className="ui-input-icon" aria-hidden="true" />
      )}
      <input
        className={`ui-input-bare ${className}`.trim()}
        value={value}
        {...props}
      />
      {onClear && value ? (
        <button
          type="button"
          className="ui-input-clear"
          onClick={onClear}
          aria-label={clearLabel}
        >
          <X size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
};

export default Input;
