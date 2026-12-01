import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { listingsAPI } from '../../api/listings';
import { chatAPI } from '../../api/chat';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import {
  User,
  Clock,
  MessageSquare,
  AlertCircle,
  Image as ImageIcon,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import './ProductDetails.css';

export default function ProductDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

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
    try {
      setUpdatingStatus(true);
      setChatError(null);
      const updated = await listingsAPI.updateListing(product.id, { status: newStatus });
      setProduct((prev) => ({ ...prev, status: updated.status }));
    } catch (err) {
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
      <div className="container" style={{ padding: '4rem 2rem' }}>
        Loading...
      </div>
    );
  }

  if (loadError || !product) {
    return (
      <div className="container" style={{ padding: '4rem 2rem', textAlign: 'center' }}>
        <h2>Listing Unavailable</h2>
        <p style={{ color: 'var(--color-text-muted)', margin: '0.75rem 0 1.5rem' }}>
          {loadError || 'This listing could not be found.'}
        </p>
        <Link to="/marketplace">
          <Button variant="primary">Back to Marketplace</Button>
        </Link>
      </div>
    );
  }

  const isOwner = Boolean(user && product.seller_id && user.id === product.seller_id);

  return (
    <div className="container pdetails">
      <div className="pdetails-gallery">
        {product.images && product.images.length > 0 ? (
          <div className="gallery-scroll">
            {product.images.map((img, i) => (
              <img key={i} src={img} alt={`${product.title} ${i}`} className="gallery-img" />
            ))}
          </div>
        ) : (
          <div
            style={{
              aspectRatio: '4/3',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.75rem',
              background: 'var(--color-bg-subtle)',
              color: 'var(--color-text-light)',
            }}
          >
            <ImageIcon size={48} />
            <span style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600 }}>
              No photos added yet
            </span>
          </div>
        )}
      </div>

      <div className="pdetails-info-col">
        <div className="pdetails-header">
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <Badge type={product.type.toLowerCase()}>{product.type}</Badge>
            {product.status && product.status !== 'ACTIVE' && (
              <Badge type="default">{product.status}</Badge>
            )}
          </div>
          <span className="pdetails-date">
            <Clock size={14} /> {product.postedAt}
          </span>
        </div>

        <h1 className="pdetails-title">{product.title}</h1>
        <div className="pdetails-price">
          ₹{product.type === 'RENT' ? product.rentalPrice : product.price}
          {product.type === 'RENT' && <span className="price-suffix">/day</span>}
        </div>
        {product.type === 'RENT' && (
          <div className="pdetails-deposit">Security Deposit: ₹{product.deposit}</div>
        )}

        <div className="pdetails-seller card">
          <div className="seller-avatar">
            <User size={24} />
          </div>
          <div className="seller-info">
            <strong className="seller-name">{product.seller_username || product.seller}</strong>
            <div className="seller-meta">Registered Student Seller</div>
          </div>
        </div>

        <div className="pdetails-desc card">
          <h3>Description</h3>
          <p>{product.description}</p>
          <div className="desc-meta">
            <strong>Category:</strong> {product.category}
            <br />
            <strong>Status:</strong> {product.status}
          </div>
        </div>

        {chatError && (
          <div
            style={{
              background: '#fee2e2',
              color: '#b91c1c',
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: 'var(--font-size-sm)',
            }}
          >
            <AlertCircle size={16} />
            <span>{chatError}</span>
          </div>
        )}

        <div className="pdetails-actions border-top">
          {isOwner ? (
            <>
              <Button
                variant="outline"
                className="w-full btn-lg"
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
                <CheckCircle2 size={18} style={{ marginRight: '0.5rem' }} />
                {product.status === 'ACTIVE'
                  ? `Mark as ${product.type === 'RENT' ? 'Rented' : 'Sold'}`
                  : 'Reactivate Listing'}
              </Button>
              <Button
                variant="outline"
                className="btn-lg"
                onClick={handleDeleteListing}
                disabled={updatingStatus}
                style={{ color: '#b91c1c', borderColor: '#fecaca' }}
              >
                <Trash2 size={18} />
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="primary"
                className="w-full btn-lg"
                onClick={handleChatWithSeller}
                disabled={loadingChat}
              >
                <MessageSquare size={18} style={{ marginRight: '0.5rem' }} />
                {loadingChat ? 'Connecting...' : 'Chat with Seller'}
              </Button>
              <Button variant="outline" className="btn-lg">
                ♡ Save
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
