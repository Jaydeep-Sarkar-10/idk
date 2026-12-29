import React from 'react';
import { Link } from 'react-router-dom';
import { Image as ImageIcon } from 'lucide-react';
import { Badge } from './common/Badge';
import WishlistButton from './WishlistButton';
import './ListingCard.css';

export default function ListingCard({
  product,
  isImageBroken = false,
  onImageError,
  onWishlistFeedback,
}) {
  if (!product) return null;

  const listingUrl = `/product/${product.id}`;
  const priceValue = product.type === 'RENT' ? product.rentalPrice : product.price;
  const metaParts = [product.conditionLabel, product.pickupLocation, product.postedAt].filter(
    Boolean
  );

  return (
    <article className="product-card">
      <WishlistButton
        listingId={product.id}
        sellerId={product.seller_id}
        variant="icon"
        className="product-card-wishlist-btn"
        onFeedback={onWishlistFeedback}
      />

      <div className="product-image-wrap">
        {product.image_url && !isImageBroken ? (
          <img
            src={product.image_url}
            alt={product.title}
            className="product-image"
            loading="lazy"
            decoding="async"
            onError={() => onImageError?.(product.id)}
          />
        ) : (
          <div className="product-image-placeholder">
            <ImageIcon size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>No photo</span>
          </div>
        )}
        {product.type === 'RENT' && (
          <Badge type="rent" className="badge-overlay">
            RENT
          </Badge>
        )}
      </div>

      <div className="product-info">
        {metaParts.length > 0 && (
          <p className="product-meta" title={metaParts.join(' · ')}>
            {metaParts.join(' · ')}
          </p>
        )}

        <div className="product-title-price-row">
          <h3 className="product-title" title={product.title}>
            <Link to={listingUrl} className="listing-card-title-link">
              {product.title}
            </Link>
          </h3>

          <p className="product-price">
            ₹{Number(priceValue).toLocaleString('en-IN')}
            {product.type === 'RENT' && <span className="price-unit">/d</span>}
          </p>
        </div>
      </div>
    </article>
  );
}
