import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api, mapListingToProduct } from '../../services/api';
import { listingsAPI } from '../../api/listings';
import { chatAPI } from '../../api/chat';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/common/Button';
import WishlistButton from '../../components/WishlistButton';
import {
  ArrowLeft,
  MessageSquare,
  AlertCircle,
  Image as ImageIcon,
  ImagePlus,
  RefreshCw,
  Trash2,
  X,
  CheckCircle2,
  ShieldAlert,
  Phone,
  Copy,
  ShieldCheck,
  Lock,
  Check,
  EyeOff,
  Pencil,
  ChevronRight,
} from 'lucide-react';
import './ProductDetails.css';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp)$/i;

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

  const [revealedPhoneState, setRevealedPhoneState] = useState(null);
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealErrorState, setRevealErrorState] = useState(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [clipboardNotice, setClipboardNotice] = useState('');

  const [prefLoading, setPrefLoading] = useState(false);
  const [prefFeedback, setPrefFeedback] = useState('');
  const [prefError, setPrefError] = useState('');

  const [failedImageUrl, setFailedImageUrl] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState('');
  const [imageSuccess, setImageSuccess] = useState('');
  const [wishlistFeedback, setWishlistFeedback] = useState(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const ownerFileInputRef = useRef(null);
  const lightboxRef = useRef(null);

  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;
    if (lightboxOpen && !dialog.open) {
      dialog.showModal();
    } else if (!lightboxOpen && dialog.open) {
      dialog.close();
    }
  }, [lightboxOpen]);

  const phoneContextKey = `${id}:${user?.id || 'guest'}:${Boolean(user?.is_student_verified)}`;
  const revealedPhone =
    revealedPhoneState?.key === phoneContextKey ? revealedPhoneState.number : null;
  const revealError =
    revealErrorState?.key === phoneContextKey ? revealErrorState.message : '';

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
        listing_image: product.image_url || null,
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
    if (!window.confirm(`Are you sure you want to mark "${product.title}" as ${newStatus}?`)) {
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

  const handleRevealPhone = async () => {
    if (revealLoading || !product) return;
    setRevealErrorState(null);
    setClipboardNotice('');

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

    if (user.id === product.seller_id) {
      return;
    }

    try {
      setRevealLoading(true);
      const data = await listingsAPI.revealSellerPhone(product.id);
      if (data?.mobile_number) {
        setRevealedPhoneState({ key: phoneContextKey, number: data.mobile_number });
        setCopiedPhone(false);
      } else {
        setRevealErrorState({
          key: phoneContextKey,
          message: 'Phone contact is not available for this listing.',
        });
      }
    } catch (err) {
      if (err?.status === 401) {
        navigate('/login', { state: { from: `/product/${id}` } });
        return;
      }
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate(`/verify-student?next=${encodeURIComponent(`/product/${id}`)}`, {
          state: { from: `/product/${id}` },
        });
        return;
      }
      if (err?.status === 429 || err?.code === 'contact_rate_limit_exceeded') {
        const waitHint = err?.retry_after ? ` Try again in about ${err.retry_after} seconds.` : '';
        setRevealErrorState({
          key: phoneContextKey,
          message: (err?.detail || 'You have reached the contact request limit.') + waitHint,
        });
        return;
      }
      if (err?.code === 'contact_not_available' || err?.status === 404) {
        setProduct((prev) => (prev ? { ...prev, phone_contact_available: false } : prev));
      }
      setRevealErrorState({
        key: phoneContextKey,
        message: err?.detail || err?.error || 'Phone contact is not available for this listing.',
      });
    } finally {
      setRevealLoading(false);
    }
  };

  const handleCopyPhone = async () => {
    if (!revealedPhone) return;
    setClipboardNotice('');
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      setClipboardNotice('Clipboard access is unavailable in this browser. Please copy the number manually.');
      return;
    }
    try {
      await navigator.clipboard.writeText(`+91${revealedPhone}`);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2500);
    } catch {
      setClipboardNotice('Unable to copy automatically. Please select and copy the number manually.');
    }
  };

  const handleHidePhone = () => {
    setRevealedPhoneState(null);
    setCopiedPhone(false);
    setClipboardNotice('');
    setRevealErrorState(null);
  };

  const handleTogglePhonePreference = async (enable) => {
    if (!product || prefLoading) return;
    setPrefError('');
    setPrefFeedback('');

    if (enable && user && !user.is_student_verified) {
      navigate(`/verify-student?next=${encodeURIComponent(`/product/${id}`)}`, {
        state: { from: `/product/${id}` },
      });
      return;
    }

    try {
      setPrefLoading(true);
      const updated = await listingsAPI.updateListing(product.id, {
        show_phone_number: enable,
      });
      setProduct((prev) =>
        prev
          ? {
              ...prev,
              show_phone_number: updated.show_phone_number,
              phone_contact_available: Boolean(updated.phone_contact_available),
            }
          : prev
      );
      setPrefFeedback(
        enable
          ? 'Direct phone contact enabled for verified students from your university.'
          : 'Direct phone contact disabled. Future reveal requests are blocked.'
      );
    } catch (err) {
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate(`/verify-student?next=${encodeURIComponent(`/product/${id}`)}`, {
          state: { from: `/product/${id}` },
        });
        return;
      }
      const msg =
        err?.show_phone_number?.[0] ||
        err?.detail ||
        err?.error ||
        'Failed to update contact preferences.';
      setPrefError(msg);
    } finally {
      setPrefLoading(false);
    }
  };

  const handleOwnerImageSelect = async (e) => {
    const files = e.target.files;
    e.target.value = '';
    if (!files || files.length === 0 || !product || imageBusy) return;

    setImageError('');
    setImageSuccess('');

    if (user && !user.is_student_verified) {
      navigate(`/verify-student?next=${encodeURIComponent(`/product/${id}`)}`, {
        state: { from: `/product/${id}` },
      });
      return;
    }

    if (files.length > 1) {
      setImageError('Only one product photograph can be added per listing.');
      return;
    }

    const file = files[0];
    if (file.size === 0) {
      setImageError('Selected file is empty. Please choose a valid JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError('Photo size must not exceed 5 MB.');
      return;
    }
    const typeOk = ALLOWED_MIME_TYPES.includes(file.type) || ALLOWED_EXT_RE.test(file.name);
    if (!typeOk) {
      setImageError('Only JPG, PNG, and WebP photographs are supported.');
      return;
    }

    const formData = new FormData();
    formData.append('image', file);

    try {
      setImageBusy(true);
      const updated = await listingsAPI.updateListing(product.id, formData);
      setProduct(mapListingToProduct(updated));
      setFailedImageUrl('');
      setImageSuccess(
        product.image_url ? 'Product photograph replaced successfully.' : 'Product photograph added successfully.'
      );
    } catch (err) {
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate(`/verify-student?next=${encodeURIComponent(`/product/${id}`)}`, {
          state: { from: `/product/${id}` },
        });
        return;
      }
      if (err?.status === 429 || err?.code === 'upload_rate_limit_exceeded') {
        setImageError(err?.detail || 'Too many upload attempts. Please wait and try again.');
        return;
      }
      const msg = err?.image?.[0] || err?.detail || err?.error || 'Failed to upload product photograph.';
      setImageError(msg);
    } finally {
      setImageBusy(false);
    }
  };

  const handleOwnerRemoveImage = async () => {
    if (!product || !product.image_url || imageBusy) return;
    setImageError('');
    setImageSuccess('');

    try {
      setImageBusy(true);
      await listingsAPI.removeListingImage(product.id);
      setProduct((prev) => (prev ? { ...prev, image_url: null, images: [] } : prev));
      setFailedImageUrl('');
      setLightboxOpen(false);
      setImageSuccess('Product photograph removed.');
    } catch (err) {
      setImageError(err?.detail || err?.error || 'Failed to remove product photograph.');
    } finally {
      setImageBusy(false);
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
  const hasVisibleImage = Boolean(product.image_url && failedImageUrl !== product.image_url);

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
            {hasVisibleImage ? (
              <button
                type="button"
                className="pdetails-single-img-btn"
                onClick={() => setLightboxOpen(true)}
                aria-label={`View full size photo of ${product.title}`}
              >
                <img
                  src={product.image_url}
                  alt={product.title}
                  className="pdetails-single-img"
                  onError={() => setFailedImageUrl(product.image_url)}
                />
              </button>
            ) : (
              <div className="pdetails-no-photo">
                <div className="pdetails-no-photo-icon">
                  <ImageIcon size={32} aria-hidden="true" />
                </div>
                <p className="pdetails-no-photo-title">No photo added</p>
                <span className="pdetails-no-photo-sub">
                  {isOwner
                    ? 'You can add a single photograph of your item below.'
                    : 'The seller did not attach a photograph to this listing.'}
                </span>
              </div>
            )}
          </div>

          {isOwner && (
            <div className="pdetails-owner-photo-bar">
              <input
                ref={ownerFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="visually-hidden"
                onChange={handleOwnerImageSelect}
                aria-label="Upload listing photograph"
              />

              {imageError && (
                <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-3)' }}>
                  <AlertCircle size={15} aria-hidden="true" />
                  <span>{imageError}</span>
                </div>
              )}

              {imageSuccess && (
                <div className="alert alert-success" role="status" style={{ marginBottom: 'var(--space-3)' }}>
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <span>{imageSuccess}</span>
                </div>
              )}

              <div className="owner-photo-actions">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (user && !user.is_student_verified) {
                      navigate(`/verify-student?next=${encodeURIComponent(`/product/${id}`)}`, {
                        state: { from: `/product/${id}` },
                      });
                      return;
                    }
                    ownerFileInputRef.current?.click();
                  }}
                  disabled={imageBusy}
                >
                  {product.image_url ? (
                    <>
                      <RefreshCw size={14} aria-hidden="true" />
                      <span>{imageBusy ? 'Updating...' : 'Replace Photo'}</span>
                    </>
                  ) : (
                    <>
                      <ImagePlus size={14} aria-hidden="true" />
                      <span>{imageBusy ? 'Uploading...' : 'Add Photo'}</span>
                    </>
                  )}
                </Button>

                {product.image_url && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={handleOwnerRemoveImage}
                    disabled={imageBusy}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>{imageBusy ? 'Removing...' : 'Remove Photo'}</span>
                  </Button>
                )}
              </div>
            </div>
          )}

          <dialog
            ref={lightboxRef}
            className="pdetails-lightbox"
            aria-label={`Full size photo of ${product.title}`}
            onCancel={() => setLightboxOpen(false)}
            onClick={(e) => {
              if (e.target === lightboxRef.current) {
                setLightboxOpen(false);
              }
            }}
          >
            <div className="pdetails-lightbox-inner">
              <button
                type="button"
                className="pdetails-lightbox-close"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close enlarged photo"
              >
                <X size={20} aria-hidden="true" />
              </button>
              {hasVisibleImage && (
                <img
                  src={product.image_url}
                  alt={product.title}
                  className="pdetails-lightbox-img"
                />
              )}
            </div>
          </dialog>
        </div>

        {/* Right: Single hairline-bordered editorial buy/info box */}
        <div className="pdetails-info-col">
          <div className="pdetails-box">
            {!isOwner && product.status === 'ACTIVE' && (
              <div className="pdetails-box-wishlist">
                <WishlistButton
                  listingId={product.id}
                  sellerId={product.seller_id}
                  variant="icon"
                  className="pdetails-corner-heart"
                  onFeedback={setWishlistFeedback}
                />
              </div>
            )}

            <h1 className="pdetails-title">{product.title}</h1>

            <p className="pdetails-price">
              ₹
              {Number(
                product.type === 'RENT' ? product.rentalPrice : product.price
              ).toLocaleString('en-IN')}
              {product.type === 'RENT' && <span className="price-suffix"> / day</span>}
            </p>

            <p className="pdetails-submeta">
              {product.category}
              {product.type === 'RENT' && product.deposit !== null && product.deposit !== undefined
                ? ` · Deposit ₹${Number(product.deposit).toLocaleString('en-IN')}`
                : ''}
              {product.postedAt ? ` · ${product.postedAt}` : ''}
              {product.status && product.status !== 'ACTIVE' ? ` · ${product.status}` : ''}
            </p>

            <p className="pdetails-desc-text">{product.description}</p>

            {product.conditionLabel && (
              <div className="pdetails-field-block">
                <span className="pdetails-field-label">Condition</span>
                <div className="pdetails-condition-tiles" aria-label={`Condition: ${product.conditionLabel}`}>
                  {['New', 'Like new', 'Good', 'Fair'].map((label) => (
                    <span
                      key={label}
                      className={`pdetails-cond-tile ${
                        product.conditionLabel.toLowerCase() === label.toLowerCase() ? 'active' : ''
                      }`}
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {product.pickupLocation && (
              <div className="pdetails-field-block">
                <span className="pdetails-field-label">Pickup location</span>
                <p className="pdetails-field-value">{product.pickupLocation}</p>
              </div>
            )}

            <div className="pdetails-seller-line">
              <div className="seller-avatar" aria-hidden="true">
                {sellerInitial}
              </div>
              <div className="seller-info">
                {product.seller_id ? (
                  <Link to={`/seller/${product.seller_id}`} className="seller-name-link">
                    {sellerDisplayName}
                  </Link>
                ) : (
                  <strong className="seller-name">{sellerDisplayName}</strong>
                )}
                <div className="seller-meta-row">
                  {product.seller_verified ? (
                    <span className="seller-verified-pill">
                      <ShieldCheck size={12} strokeWidth={1.75} aria-hidden="true" />
                      <span>Verified</span>
                    </span>
                  ) : (
                    <span className="seller-meta">Student</span>
                  )}
                  {product.seller_university && (
                    <span className="seller-uni-name">{product.seller_university}</span>
                  )}
                </div>
              </div>
              {product.seller_id && (
                <Link to={`/seller/${product.seller_id}`} className="seller-profile-cta">
                  <span>Profile</span>
                  <ChevronRight size={13} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              )}
            </div>

            {revealError && (
              <div className="alert alert-error pdetails-inline-alert" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{revealError}</span>
              </div>
            )}

            {chatError && (
              <div className="alert alert-error pdetails-inline-alert" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{chatError}</span>
              </div>
            )}

            {wishlistFeedback?.type === 'error' && (
              <div className="alert alert-error pdetails-inline-alert" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{wishlistFeedback.message}</span>
              </div>
            )}

            <div className="pdetails-actions">
              {isOwner ? (
                <>
                  <Link to={`/my-listings/${product.id}/edit`} className="pdetails-full-link">
                    <Button variant="primary" size="md" type="button" className="pdetails-cta-btn">
                      <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
                      <span>EDIT LISTING</span>
                    </Button>
                  </Link>
                  <div className="pdetails-owner-subactions">
                    <Button
                      variant="outline"
                      size="sm"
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
                      <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>
                        {product.status === 'ACTIVE'
                          ? `Mark ${product.type === 'RENT' ? 'rented' : 'sold'}`
                          : 'Reactivate'}
                      </span>
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={handleDeleteListing}
                      disabled={updatingStatus}
                      aria-label="Delete listing"
                    >
                      <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>Delete</span>
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <Button
                    variant="primary"
                    size="md"
                    className="pdetails-cta-btn"
                    onClick={handleChatWithSeller}
                    disabled={loadingChat}
                  >
                    <MessageSquare size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>{loadingChat ? 'CONNECTING...' : 'CHAT WITH SELLER'}</span>
                  </Button>
                  {product.phone_contact_available && !revealedPhone && (
                    <Button
                      variant="outline"
                      size="md"
                      className="pdetails-cta-btn pdetails-phone-btn"
                      onClick={handleRevealPhone}
                      disabled={revealLoading}
                    >
                      <Phone size={15} strokeWidth={1.75} aria-hidden="true" />
                      <span>{revealLoading ? 'REVEALING...' : 'SHOW PHONE NUMBER'}</span>
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          {!isOwner && revealedPhone && (
            <section className="pdetails-phone-revealed-card" aria-label="Seller mobile number">
              <div className="revealed-phone-top">
                <div className="revealed-phone-label">
                  <Phone size={15} aria-hidden="true" />
                  <span>Seller Mobile Number</span>
                </div>
                <button
                  type="button"
                  className="revealed-hide-btn"
                  onClick={handleHidePhone}
                  aria-label="Hide phone number"
                >
                  <EyeOff size={14} aria-hidden="true" />
                  <span>Hide Number</span>
                </button>
              </div>

              <div className="revealed-phone-value">+91 {revealedPhone}</div>

              <div className="revealed-phone-actions">
                <a href={`tel:+91${revealedPhone}`} className="revealed-call-link">
                  <Phone size={15} aria-hidden="true" />
                  <span>Call Seller</span>
                </a>
                <button
                  type="button"
                  className="revealed-copy-btn"
                  onClick={handleCopyPhone}
                >
                  {copiedPhone ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  <span>{copiedPhone ? 'Copied' : 'Copy Number'}</span>
                </button>
              </div>

              {clipboardNotice && (
                <p className="revealed-clipboard-note" role="status">
                  {clipboardNotice}
                </p>
              )}

              <p className="revealed-privacy-note">
                <Lock size={12} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>Shared by seller for direct campus contact. Keep communication respectful.</span>
              </p>
            </section>
          )}

          {isOwner && (
            <section className="pdetails-owner-contact-card" aria-labelledby="owner-contact-pref-heading">
              <div className="owner-contact-header">
                <div>
                  <h2 id="owner-contact-pref-heading" className="owner-contact-title">
                    Contact Preferences
                  </h2>
                  <p className="owner-contact-status">
                    {product.show_phone_number
                      ? 'Direct phone contact enabled (plus in-app chat)'
                      : 'Private — In-app chat only'}
                  </p>
                </div>
                <span className={`owner-pref-pill ${product.show_phone_number ? 'enabled' : 'private'}`}>
                  {product.show_phone_number ? (
                    <>
                      <Phone size={12} aria-hidden="true" />
                      <span>Phone Shared</span>
                    </>
                  ) : (
                    <>
                      <Lock size={12} aria-hidden="true" />
                      <span>Private</span>
                    </>
                  )}
                </span>
              </div>

              <p className="owner-contact-privacy">
                {product.show_phone_number
                  ? 'Verified students from your university can reveal your mobile number on this listing. Disabling prevents future reveals but cannot retract numbers already viewed.'
                  : 'Allow verified students from your university to reveal your mobile number and contact you directly.'}
              </p>

              {prefError && (
                <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-3)' }}>
                  <AlertCircle size={15} aria-hidden="true" />
                  <span>{prefError}</span>
                </div>
              )}

              {prefFeedback && (
                <div className="alert alert-success" role="status" style={{ marginBottom: 'var(--space-3)' }}>
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <span>{prefFeedback}</span>
                </div>
              )}

              {!product.show_phone_number && !(user?.mobile_number && /^\d{10}$/.test(user.mobile_number)) ? (
                <div className="owner-missing-phone">
                  <p>Add a mobile number to your profile to enable direct phone contact.</p>
                  <Link to="/profile" state={{ from: `/product/${id}` }} className="owner-profile-cta">
                    Go to Profile
                  </Link>
                </div>
              ) : (
                <div className="owner-contact-actions">
                  {product.show_phone_number ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleTogglePhonePreference(false)}
                      disabled={prefLoading}
                    >
                      <EyeOff size={15} aria-hidden="true" />
                      <span>{prefLoading ? 'Updating...' : 'Disable Phone Contact'}</span>
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleTogglePhonePreference(true)}
                      disabled={prefLoading}
                    >
                      <Phone size={15} aria-hidden="true" />
                      <span>{prefLoading ? 'Enabling...' : 'Enable Phone Contact'}</span>
                    </Button>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
