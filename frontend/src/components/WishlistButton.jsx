import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Heart } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWishlist } from '../context/useWishlist';
import { sanitizeReturnPath } from '../utils/redirect';
import './WishlistButton.css';

export default function WishlistButton({
  listingId,
  sellerId,
  variant = 'icon',
  className = '',
  onFeedback,
}) {
  const { user } = useAuth();
  const { isSaved, isPending, toggleWishlist } = useWishlist();
  const navigate = useNavigate();
  const location = useLocation();

  // Never display an enabled save button for the seller's own listing
  if (user && sellerId && user.id === sellerId) {
    return null;
  }

  const saved = isSaved(listingId);
  const pending = isPending(listingId);

  const handleClick = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (pending) return;

    if (!user) {
      const returnPath = sanitizeReturnPath(`${location.pathname}${location.search}`, '/marketplace');
      navigate('/login', { state: { from: returnPath } });
      return;
    }

    const result = await toggleWishlist(listingId);
    if (!result.ok && !result.duplicate && !result.stale && result.error) {
      onFeedback?.({ type: 'error', message: result.error });
    } else if (result.ok) {
      onFeedback?.({
        type: 'success',
        message: saved ? 'Removed from Wishlist.' : 'Saved to Wishlist.',
      });
    }
  };

  if (variant === 'button') {
    return (
      <button
        type="button"
        className={`wishlist-action-btn ${saved ? 'saved' : ''} ${className}`.trim()}
        onClick={handleClick}
        disabled={pending}
        aria-pressed={saved}
        aria-label={saved ? 'Remove from Wishlist' : 'Save to Wishlist'}
      >
        <Heart
          size={17}
          className="wishlist-heart-svg"
          fill={saved ? 'currentColor' : 'none'}
          aria-hidden="true"
        />
        <span>
          {pending ? 'Updating...' : saved ? 'Saved to Wishlist' : 'Save to Wishlist'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`wishlist-icon-btn ${saved ? 'saved' : ''} ${className}`.trim()}
      onClick={handleClick}
      disabled={pending}
      aria-pressed={saved}
      aria-label={saved ? 'Remove from Wishlist' : 'Save to Wishlist'}
      title={saved ? 'Remove from Wishlist' : 'Save to Wishlist'}
    >
      <Heart
        size={18}
        className="wishlist-heart-svg"
        fill={saved ? 'currentColor' : 'none'}
        aria-hidden="true"
      />
    </button>
  );
}
