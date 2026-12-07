import React from 'react';
import { Link } from 'react-router-dom';
import { Image as ImageIcon, User, Clock } from 'lucide-react';
import { Card } from './common/Card';
import { Badge } from './common/Badge';
import WishlistButton from './WishlistButton';
import './ListingCard.css';

export default function ListingCard({
  product,
  isImageBroken = false,
  onImageError,
  onWishlistFeedback,
  showSellerLink = true,
}) {
  if (!product) return null;

  const listingUrl = `/product/${product.id}`;
  const sellerUrl = product.seller_id ? `/seller/${product.seller_id}` : null;
  const priceValue = product.type === 'RENT' ? product.rentalPrice : product.price;

  return (
    <div className="product-card-wrapper">
      <WishlistButton
        listingId={product.id}
        sellerId={product.seller_id}
        variant="icon"
        className="product-card-wishlist-btn"
        onFeedback={onWishlistFeedback}
      />

      <Card className="product-card listing-card-interactive">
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
              <ImageIcon size={26} aria-hidden="true" />
              <span>No photo added</span>
            </div>
          )}
          <Badge type={product.type.toLowerCase()} className="badge-overlay">
            {product.type}
          </Badge>
        </div>

        <div className="product-info">
          <span className="product-cat-label">{product.category}</span>
          <h3 className="product-title" title={product.title}>
            <Link to={listingUrl} className="listing-card-title-link">
              {product.title}
            </Link>
          </h3>
          <p className="product-price">
            ₹{Number(priceValue).toLocaleString('en-IN')}
            {product.type === 'RENT' && <span className="price-unit"> /day</span>}
          </p>
          <div className="product-meta">
            {showSellerLink && sellerUrl ? (
              <Link
                to={sellerUrl}
                className="product-seller-link"
                aria-label={`View ${product.seller_username || 'seller'} profile`}
              >
                <User size={13} aria-hidden="true" />
                <span>{product.seller_username || product.campus}</span>
              </Link>
            ) : (
              <span className="product-meta-item">
                <User size={13} aria-hidden="true" />
                {product.seller_username || product.campus}
              </span>
            )}
            <span className="product-meta-item">
              <Clock size={13} aria-hidden="true" />
              {product.postedAt}
            </span>
          </div>
        </div>
      </Card>
    </div>
  );
}
