import React from 'react';
import './Select.css';

export const Select = ({ className = '', children, ...props }) => {
  return (
    <select className={`ui-select field-control ${className}`.trim()} {...props}>
      {children}
    </select>
  );
};

export default Select;
