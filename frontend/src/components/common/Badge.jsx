import React from 'react';
import './Badge.css';

export const Badge = ({ children, type = 'default', className = '' }) => (
  <span className={`badge badge-${type} ${className}`.trim()}>{children}</span>
);
