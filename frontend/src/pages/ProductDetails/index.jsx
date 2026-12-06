import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { listingsAPI } from '../../api/listings';
import { chatAPI } from '../../api/chat';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import {
  ArrowLeft,
  Clock,
  MessageSquare,
  AlertCircle,
  Image as ImageIcon,
  Trash2,
  CheckCircle2,
  Tag,
  ShieldAlert,
} from 'lucide-react';
import './ProductDetails.css';

export default function ProductDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [loadingChat, setLoadingChat] = useState(false);
  const [chatError, setChatError] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const loadProduct = async () => {
      try {
        setLoading(true);
        setLoadError('');
        const data = await api.getProduct(id);
        if (isMounted) {
          setProduct(data);
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(err?.detail || err?.error || 'Listing not found or unavailable.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    loadProduct();
    return () => {
      isMounted = false;
    };
  }, [id]);

  const handleChatWithSeller = async () => {
    setChatError(null);

    if (!user) {
      navigate('/login', { state: { from: `/product/${id}` } });
      return;
    }

    if (!user.is_student_verified) {
      navigate(`/verify-student?next=${encodeURIComponent(`/product/${id}`)}`, {
        state: { from: `/product/${id}` },
      });
      return;
    }

    const sellerId = product?.seller_id;
    if (!sellerId) {
      setChatError('Seller information is unavailable for this listing.');
      return;
    }

    if (user.id === sellerId) {
      setChatError('You cannot message yourself about your own listing.');
      return;
    }

    try {
      setLoadingChat(true);
      const conversation = await chatAPI.createOrGetConversation({
        other_user_id: sellerId,
        listing_id: product.id,
        listing_title: product.title,
        listing_image: product.images?.[0] || null,
      });
      navigate(`/chat?conv=${conversation.id}`);
    } catch (err) {
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate(`/verify-student?next=${encodeURIComponent(`/product/${id}`)}`, {
          state: { from: `/product/${id}` },
        });
        return;
      }
      console.error('Error starting conversation:', err);
      const msg =
        err?.other_user_id?.[0] ||
        err?.listing_id?.[0] ||
        err?.error ||
        err?.detail ||
        'Failed to start conversation with seller.';
      setChatError(msg);
    } finally {
      setLoadingChat(false);
    }
  };

  const handleMarkStatus = async (newStatus) => {
    if (!product) return;
    if (user && !user.is_student_verified) {
      navigate(`/verify-student?next=${encodeURIComponent(`/product/${id}`)}`, {
        state: { from: `/product/${id}` },
      });
      return;
    }
    try {
      setUpdatingStatus(true);
      setChatError(null);
      const updated = await listingsAPI.updateListing(product.id, { status: newStatus });
      setProduct((prev) => ({ ...prev, status: updated.status }));
    } catch (err) {
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate(`/verify-student?next=${encodeURIComponent(`/product/${id}`)}`, {
          state: { from: `/product/${id}` },
        });
        return;
      }
      setChatError(err?.detail || err?.error || 'Failed to update listing status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleDeleteListing = async () => {
    if (!product) return;
    if (!window.confirm('Are you sure you want to delete this listing?')) return;
    try {
      setUpdatingStatus(true);
      await listingsAPI.deleteListing(product.id);
      navigate('/marketplace');
    } catch (err) {
      setChatError(err?.detail || err?.error || 'Failed to delete listing.');
      setUpdatingStatus(false);
    }
  };

  if (loading) {
    return (
      <div className="container pdetails-page">
        <div className="pdetails-grid">
          <div className="skeleton" style={{ aspectRatio: '4 / 3', borderRadius: 'var(--radius-xl)' }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <div className="skeleton" style={{ height: '24px', width: '30%' }} />
            <div className="skeleton" style={{ height: '40px', width: '85%' }} />
            <div className="skeleton" style={{ height: '48px', width: '45%' }} />
            <div className="skeleton" style={{ height: '140px', width: '100%' }} />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !product) {
    return (
      <div className="container pdetails-page">
        <div className="empty-state">
          <div className="empty-state-icon">
            <ShieldAlert size={24} aria-hidden="true" />
          </div>
          <h1 className="empty-state-title">Listing Unavailable</h1>
          <p className="empty-state-desc">
            {loadError || 'This listing could not be found or is no longer active.'}
          </p>
          <Link to="/marketplace">
            <Button variant="primary">Back to Marketplace</Button>
          </Link>
        </div>
      </div>
    );
  }

  const isOwner = Boolean(user && product.seller_id && user.id === product.seller_id);
  const sellerDisplayName = product.seller_username || product.seller || 'Student';
  const sellerInitial = sellerDisplayName.charAt(0).toUpperCase();

  return (
    <div className="container pdetails-page">
      <Link to="/marketplace" className="pdetails-back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Back to Marketplace</span>
      </Link>

      <div className="pdetails-grid">
        {/* Left: Product Visual */}
        <div className="pdetails-media-col">
          <div className="pdetails-gallery">
            {product.images && product.images.length > 0 ? (
              <div className="gallery-scroll">
                {product.images.map((img, i) => (
                  <img key={i} src={img} alt={`${product.title} ${i + 1}`} className="gallery-img" />
                ))}
              </div>
            ) : (
              <div className="pdetails-no-photo">
                <div className="pdetails-no-photo-icon">
                  <ImageIcon size={32} aria-hidden="true" />
                </div>
                <p className="pdetails-no-photo-title">No photos added</p>
                <span className="pdetails-no-photo-sub">
                  Photo uploads are not enabled for listings yet.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Information & Actions */}
        <div className="pdetails-info-col">
          <div className="pdetails-summary-card">
            <div className="pdetails-meta-top">
              <div className="pdetails-badges">
                <Badge type={product.type.toLowerCase()}>{product.type}</Badge>
                {product.status && product.status !== 'ACTIVE' && (
                  <Badge type="default">{product.status}</Badge>
                )}
              </div>
              <span className="pdetails-date">
                <Clock size={14} aria-hidden="true" />
                {product.postedAt}
              </span>
            </div>

            <h1 className="pdetails-title">{product.title}</h1>

            <div className="pdetails-price-row">
              <span className="pdetails-price">
                ₹
                {Number(
                  product.type === 'RENT' ? product.rentalPrice : product.price
                ).toLocaleString('en-IN')}
              </span>
              {product.type === 'RENT' && <span className="price-suffix">/ day</span>}
            </div>

            {product.type === 'RENT' && (
              <div className="pdetails-deposit">
                Security Deposit: ₹{Number(product.deposit).toLocaleString('en-IN')}
              </div>
            )}

            <div className="pdetails-category-row">
              <Tag size={14} aria-hidden="true" />
              <span>{product.category}</span>
            </div>
          </div>

          <section className="pdetails-section-card" aria-labelledby="pdetails-desc-heading">
            <h2 id="pdetails-desc-heading" className="pdetails-section-title">
              Description
            </h2>
            <p className="pdetails-desc-text">{product.description}</p>
            <dl className="pdetails-specs">
              <div className="pdetails-spec-row">
                <dt>Category</dt>
                <dd>{product.category}</dd>
              </div>
              <div className="pdetails-spec-row">
                <dt>Listing Type</dt>
                <dd>{product.type === 'RENT' ? 'Daily Rental' : 'For Sale'}</dd>
              </div>
              <div className="pdetails-spec-row">
                <dt>Status</dt>
                <dd>{product.status}</dd>
              </div>
            </dl>
          </section>

          <section className="pdetails-seller-card" aria-label="Seller information">
            <div className="seller-avatar" aria-hidden="true">
              {sellerInitial}
            </div>
            <div className="seller-info">
              <span className="seller-eyebrow">Listed by</span>
              <strong className="seller-name">{sellerDisplayName}</strong>
              <span className="seller-meta">
                {product.seller_verified ? 'Verified University Student' : 'Registered student seller'}
              </span>
            </div>
          </section>

          {chatError && (
            <div className="alert alert-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{chatError}</span>
            </div>
          )}

          <div className="pdetails-actions">
            {isOwner ? (
              <>
                <Button
                  variant="outline"
                  size="lg"
                  className="pdetails-primary-btn"
                  onClick={() =>
                    handleMarkStatus(
                      product.status === 'ACTIVE'
                        ? product.type === 'RENT'
                          ? 'RENTED'
                          : 'SOLD'
                        : 'ACTIVE'
                    )
                  }
                  disabled={updatingStatus}
                >
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <span>
                    {product.status === 'ACTIVE'
                      ? `Mark as ${product.type === 'RENT' ? 'Rented' : 'Sold'}`
                      : 'Reactivate Listing'}
                  </span>
                </Button>
                <Button
                  variant="danger"
                  size="lg"
                  onClick={handleDeleteListing}
                  disabled={updatingStatus}
                  aria-label="Delete listing"
                >
                  <Trash2 size={18} aria-hidden="true" />
                  <span>Delete</span>
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                size="lg"
                className="pdetails-primary-btn"
                onClick={handleChatWithSeller}
                disabled={loadingChat}
              >
                <MessageSquare size={18} aria-hidden="true" />
                <span>{loadingChat ? 'Connecting...' : 'Chat with Seller'}</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
