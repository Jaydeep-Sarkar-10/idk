import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import './Pagination.css';

function buildPageItems(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => ({
      type: 'page',
      page: i + 1,
    }));
  }

  const items = [{ type: 'page', page: 1 }];

  let windowStart = Math.max(2, currentPage - 1);
  let windowEnd = Math.min(totalPages - 1, currentPage + 1);

  if (currentPage <= 3) {
    windowStart = 2;
    windowEnd = 5;
  } else if (currentPage >= totalPages - 2) {
    windowStart = totalPages - 4;
    windowEnd = totalPages - 1;
  }

  if (windowStart > 2) {
    items.push({ type: 'ellipsis', id: 'left' });
  }

  for (let page = windowStart; page <= windowEnd; page += 1) {
    items.push({ type: 'page', page });
  }

  if (windowEnd < totalPages - 1) {
    items.push({ type: 'ellipsis', id: 'right' });
  }

  items.push({ type: 'page', page: totalPages });
  return items;
}

export default function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  disabled = false,
  ariaLabel = 'Marketplace pagination',
}) {
  const safeCurrent = Number.isFinite(currentPage) && currentPage >= 1 ? Math.floor(currentPage) : 1;
  const safeTotal = Number.isFinite(totalPages) && totalPages >= 1 ? Math.floor(totalPages) : 0;

  const pageItems = useMemo(
    () => (safeTotal > 1 ? buildPageItems(Math.min(safeCurrent, safeTotal), safeTotal) : []),
    [safeCurrent, safeTotal]
  );

  if (safeTotal <= 1) {
    return null;
  }

  const handleSelect = (targetPage) => {
    if (
      disabled ||
      !Number.isInteger(targetPage) ||
      targetPage < 1 ||
      targetPage > safeTotal ||
      targetPage === safeCurrent
    ) {
      return;
    }
    onPageChange(targetPage);
  };

  return (
    <nav className="pagination-nav" aria-label={ariaLabel}>
      <div className="pagination-controls">
        <button
          type="button"
          className="pagination-btn pagination-step-btn"
          onClick={() => handleSelect(safeCurrent - 1)}
          disabled={disabled || safeCurrent <= 1}
          aria-label="Go to previous page"
        >
          <ChevronLeft size={16} aria-hidden="true" />
          <span>Previous</span>
        </button>

        <ul className="pagination-pages-list">
          {pageItems.map((item) => {
            if (item.type === 'ellipsis') {
              return (
                <li key={`ellipsis-${item.id}`} className="pagination-ellipsis" aria-hidden="true">
                  <MoreHorizontal size={16} />
                </li>
              );
            }

            const isActive = item.page === safeCurrent;
            const isBoundaryOrNear =
              isActive ||
              item.page === 1 ||
              item.page === safeTotal ||
              Math.abs(item.page - safeCurrent) <= 1;

            return (
              <li
                key={`page-${item.page}`}
                className={isBoundaryOrNear ? 'pagination-page-item' : 'pagination-page-item pagination-page-extra'}
              >
                <button
                  type="button"
                  className={`pagination-btn pagination-page-btn ${isActive ? 'active' : ''}`}
                  onClick={() => handleSelect(item.page)}
                  disabled={disabled}
                  aria-current={isActive ? 'page' : undefined}
                  aria-label={isActive ? `Page ${item.page}, current page` : `Go to page ${item.page}`}
                >
                  {item.page}
                </button>
              </li>
            );
          })}
        </ul>

        <span className="pagination-mobile-summary" aria-live="polite">
          Page {safeCurrent} of {safeTotal}
        </span>

        <button
          type="button"
          className="pagination-btn pagination-step-btn"
          onClick={() => handleSelect(safeCurrent + 1)}
          disabled={disabled || safeCurrent >= safeTotal}
          aria-label="Go to next page"
        >
          <span>Next</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
