import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Pencil,
  Image as ImageIcon,
  ImagePlus,
  RefreshCw,
  Trash2,
  X,
  Phone,
  MessageSquare,
  Lock,
  AlertCircle,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { listingsAPI } from '../../api/listings';
import { categories } from '../../data/categories';
import { LISTING_CONDITIONS, CAMPUS_PICKUP_SUGGESTIONS } from '../../data/listingConstants';
import { Button, Badge, Input, Select } from '../../components/common';
import '../CreateListing/CreateListing.css';
import './EditListing.css';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp)$/i;

const extractApiError = (err) => {
  if (!err) return 'Failed to update listing. Please check your details and try again.';
  if (typeof err === 'string') return err;
  if (err.detail) return err.detail;
  if (err.error) return err.error;

  const firstKey = Object.keys(err)[0];
  if (firstKey) {
    const val = err[firstKey];
    if (Array.isArray(val) && val.length > 0) {
      return `${firstKey}: ${val[0]}`;
    }
    if (typeof val === 'string') {
      return `${firstKey}: ${val}`;
    }
  }
  return 'Please check your listing details and try again.';
};

export default function EditListing() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [listingMeta, setListingMeta] = useState(null);
  const [initialSnapshot, setInitialSnapshot] = useState(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [condition, setCondition] = useState('');
  const [pickupLocation, setPickupLocation] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [rentalPrice, setRentalPrice] = useState('');
  const [securityDeposit, setSecurityDeposit] = useState('');
  const [showPhoneNumber, setShowPhoneNumber] = useState(false);

  const [existingImageUrl, setExistingImageUrl] = useState(null);
  const [replacementFile, setReplacementFile] = useState(null);
  const [replacementPreviewUrl, setReplacementPreviewUrl] = useState('');
  const [markedRemoveImage, setMarkedRemoveImage] = useState(false);
  const [brokenExistingImg, setBrokenExistingImg] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [showDiscardDialog, setShowDiscardDialog] = useState(false);

  const fileInputRef = useRef(null);
  const discardDialogRef = useRef(null);

  useEffect(() => {
    refreshUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentUserId = user?.id;

  useEffect(() => {
    let isMounted = true;
    const loadListing = async () => {
      try {
        setLoading(true);
        setLoadError('');
        const data = await listingsAPI.getListing(id);
        if (!isMounted) return;

        if (!currentUserId || data.seller_id !== currentUserId) {
          setLoadError('You do not have permission to edit this listing.');
          return;
        }

        setListingMeta({
          id: data.id,
          listing_type: data.listing_type,
          status: data.status,
          seller_id: data.seller_id,
        });

        const snap = {
          title: data.title || '',
          category: data.category || '',
          condition: data.condition || '',
          pickupLocation: data.pickup_location || '',
          description: data.description || '',
          price: data.price !== null && data.price !== undefined ? String(data.price) : '',
          rentalPrice:
            data.rental_price !== null && data.rental_price !== undefined ? String(data.rental_price) : '',
          securityDeposit:
            data.security_deposit !== null && data.security_deposit !== undefined
              ? String(data.security_deposit)
              : '',
          showPhoneNumber: Boolean(data.show_phone_number),
        };

        setInitialSnapshot(snap);
        setTitle(snap.title);
        setCategory(snap.category);
        setCondition(snap.condition);
        setPickupLocation(snap.pickupLocation);
        setDescription(snap.description);
        setPrice(snap.price);
        setRentalPrice(snap.rentalPrice);
        setSecurityDeposit(snap.securityDeposit);
        setShowPhoneNumber(snap.showPhoneNumber);
        setExistingImageUrl(data.image_url || null);
        setReplacementFile(null);
        setMarkedRemoveImage(false);
        setBrokenExistingImg(false);
      } catch (err) {
        if (!isMounted) return;
        if (err?.status === 401) {
          navigate('/login', { state: { from: `/my-listings/${id}/edit` }, replace: true });
          return;
        }
        setLoadError(err?.detail || err?.error || 'Listing not found or unavailable.');
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    if (currentUserId) {
      loadListing();
    }
    return () => {
      isMounted = false;
    };
  }, [id, currentUserId, navigate]);

  useEffect(() => {
    if (!replacementFile) {
      setReplacementPreviewUrl('');
      return undefined;
    }
    const objUrl = URL.createObjectURL(replacementFile);
    setReplacementPreviewUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [replacementFile]);

  const hasUnsavedChanges = useMemo(() => {
    if (!initialSnapshot) return false;
    return (
      title !== initialSnapshot.title ||
      category !== initialSnapshot.category ||
      condition !== initialSnapshot.condition ||
      pickupLocation !== initialSnapshot.pickupLocation ||
      description !== initialSnapshot.description ||
      price !== initialSnapshot.price ||
      rentalPrice !== initialSnapshot.rentalPrice ||
      securityDeposit !== initialSnapshot.securityDeposit ||
      showPhoneNumber !== initialSnapshot.showPhoneNumber ||
      Boolean(replacementFile) ||
      markedRemoveImage
    );
  }, [
    initialSnapshot,
    title,
    category,
    condition,
    pickupLocation,
    description,
    price,
    rentalPrice,
    securityDeposit,
    showPhoneNumber,
    replacementFile,
    markedRemoveImage,
  ]);

  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    const dialog = discardDialogRef.current;
    if (!dialog) return;
    if (showDiscardDialog && !dialog.open) dialog.showModal();
    else if (!showDiscardDialog && dialog.open) dialog.close();
  }, [showDiscardDialog]);

  const isVerified = Boolean(user?.is_student_verified);
  const hasValidMobile = Boolean(user?.mobile_number && /^\d{10}$/.test(user.mobile_number));

  const handlePhotoFileChange = (e) => {
    const files = e.target.files;
    e.target.value = '';
    setPhotoError('');
    if (!files || files.length === 0) return;

    if (!isVerified) {
      navigate(`/verify-student?next=${encodeURIComponent(`/my-listings/${id}/edit`)}`, {
        state: { from: `/my-listings/${id}/edit` },
      });
      return;
    }

    if (files.length > 1) {
      setPhotoError('Only one product photograph can be attached to a listing.');
      return;
    }

    const file = files[0];
    if (file.size === 0) {
      setPhotoError('Selected file is empty. Please choose a valid JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setPhotoError('Photo size must not exceed 5 MB.');
      return;
    }
    const typeOk = ALLOWED_MIME_TYPES.includes(file.type) || ALLOWED_EXT_RE.test(file.name);
    if (!typeOk) {
      setPhotoError('Only JPG, PNG, and WebP photographs are supported.');
      return;
    }

    setReplacementFile(file);
    setMarkedRemoveImage(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || !listingMeta) return;

    setSaveError('');
    setFieldErrors({});

    // Unverified owners may strictly disable phone sharing or remove their existing photo.
    if (!isVerified) {
      const onlyRemovingOrDisabling =
        (markedRemoveImage && existingImageUrl) ||
        (initialSnapshot?.showPhoneNumber && !showPhoneNumber);

      if (!onlyRemovingOrDisabling) {
        navigate(`/verify-student?next=${encodeURIComponent(`/my-listings/${id}/edit`)}`, {
          state: { from: `/my-listings/${id}/edit` },
        });
        return;
      }

      try {
        setSaving(true);
        if (markedRemoveImage && existingImageUrl) {
          await listingsAPI.removeListingImage(listingMeta.id);
        }
        if (initialSnapshot?.showPhoneNumber && !showPhoneNumber) {
          await listingsAPI.updateListing(listingMeta.id, { show_phone_number: false });
        }
        navigate('/my-listings', {
          state: { feedback: 'Privacy settings updated successfully.' },
        });
      } catch (err) {
        setSaveError(extractApiError(err));
      } finally {
        setSaving(false);
      }
      return;
    }

    const nextFieldErrors = {};
    if (!title.trim()) nextFieldErrors.title = 'Title cannot be empty.';
    if (!category) nextFieldErrors.category = 'Please select a category.';
    if (!description.trim()) nextFieldErrors.description = 'Description cannot be empty.';

    if (listingMeta.listing_type === 'SELL') {
      const numPrice = Number(price);
      if (!price || Number.isNaN(numPrice) || numPrice <= 0) {
        nextFieldErrors.price = 'Selling price must be greater than zero.';
      }
    } else {
      const numRental = Number(rentalPrice);
      const numDeposit = Number(securityDeposit);
      if (!rentalPrice || Number.isNaN(numRental) || numRental <= 0) {
        nextFieldErrors.rental_price = 'Daily rental price must be greater than zero.';
      }
      if (securityDeposit === '' || Number.isNaN(numDeposit) || numDeposit < 0) {
        nextFieldErrors.security_deposit = 'Security deposit cannot be negative.';
      }
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setSaveError('Please fix the highlighted fields before saving.');
      return;
    }

    const phoneConsentChanged =
      initialSnapshot !== null && showPhoneNumber !== initialSnapshot.showPhoneNumber;

    const fieldsPayload = {
      title: title.trim(),
      description: description.trim(),
      category,
      condition,
      pickup_location: pickupLocation.trim(),
      listing_type: listingMeta.listing_type,
      ...(phoneConsentChanged
        ? { show_phone_number: showPhoneNumber && hasValidMobile }
        : {}),
      ...(listingMeta.listing_type === 'SELL'
        ? { price: Number(price).toFixed(2) }
        : {
            rental_price: Number(rentalPrice).toFixed(2),
            security_deposit: Number(securityDeposit).toFixed(2),
          }),
    };

    let requestBody = fieldsPayload;
    if (replacementFile) {
      const formData = new FormData();
      Object.entries(fieldsPayload).forEach(([k, v]) => formData.append(k, String(v)));
      formData.append('image', replacementFile);
      requestBody = formData;
    } else if (markedRemoveImage) {
      requestBody = {
        ...fieldsPayload,
        remove_image: true,
      };
    }

    try {
      setSaving(true);
      await listingsAPI.updateListing(listingMeta.id, requestBody);
      navigate('/my-listings', {
        state: { feedback: `Listing "${title.trim()}" updated successfully.` },
      });
    } catch (err) {
      if (err?.status === 401) {
        navigate('/login', { state: { from: `/my-listings/${id}/edit` }, replace: true });
        return;
      }
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate(`/verify-student?next=${encodeURIComponent(`/my-listings/${id}/edit`)}`, {
          state: { from: `/my-listings/${id}/edit` },
        });
        return;
      }
      if (err?.status === 429 || err?.code === 'upload_rate_limit_exceeded') {
        setSaveError(err?.detail || 'Too many image upload attempts. Please wait and try again.');
        return;
      }
      if (typeof err === 'object' && err !== null) {
        const mappedErrors = {};
        ['title', 'category', 'condition', 'pickup_location', 'description', 'price', 'rental_price', 'security_deposit', 'show_phone_number', 'image'].forEach((k) => {
          if (Array.isArray(err[k]) && err[k][0]) {
            mappedErrors[k] = err[k][0];
          } else if (typeof err[k] === 'string') {
            mappedErrors[k] = err[k];
          }
        });
        if (Object.keys(mappedErrors).length > 0) {
          setFieldErrors(mappedErrors);
        }
      }
      setSaveError(extractApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCancelClick = () => {
    if (hasUnsavedChanges) {
      setShowDiscardDialog(true);
      return;
    }
    navigate('/my-listings');
  };

  if (loading) {
    return (
      <div className="container edit-listing-page">
        <div className="skeleton" style={{ height: '110px', borderRadius: 'var(--radius-xl)', marginBottom: 'var(--space-6)' }} />
        <div className="skeleton" style={{ height: '420px', borderRadius: 'var(--radius-xl)' }} />
      </div>
    );
  }

  if (loadError || !listingMeta) {
    return (
      <div className="container edit-listing-page">
        <div className="empty-state">
          <div className="empty-state-icon">
            <ShieldAlert size={24} aria-hidden="true" />
          </div>
          <h1 className="empty-state-title">Unable to Edit Listing</h1>
          <p className="empty-state-desc">{loadError || 'This listing is unavailable.'}</p>
          <Link to="/my-listings">
            <Button variant="primary">Back to My Listings</Button>
          </Link>
        </div>
      </div>
    );
  }

  const displayedPhotoUrl = replacementPreviewUrl
    ? replacementPreviewUrl
    : !markedRemoveImage && existingImageUrl && !brokenExistingImg
      ? existingImageUrl
      : '';

  return (
    <div className="container edit-listing-page">
      <Link to="/my-listings" className="el-back-link">
        <ArrowLeft size={15} aria-hidden="true" />
        <span>Back to My Listings</span>
      </Link>

      <header className="el-header">
        <div>
          <span className="el-eyebrow">
            <Pencil size={12} aria-hidden="true" />
            <span>Edit Listing</span>
          </span>
          <h1 className="el-title">{initialSnapshot?.title || 'Update Listing'}</h1>
          <p className="el-subtitle">
            Update pricing, description, product photograph, or contact preferences.
          </p>
        </div>

        <div className="el-header-meta">
          <Badge type={listingMeta.listing_type.toLowerCase()}>{listingMeta.listing_type}</Badge>
          <Badge type="default">Status: {listingMeta.status}</Badge>
        </div>
      </header>

      {!isVerified && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-5)' }}>
          <Lock size={16} aria-hidden="true" />
          <div style={{ flex: 1 }}>
            University verification is required to edit listing content, prices, or photos. You can still disable phone sharing or remove an existing photo below.
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() =>
              navigate(`/verify-student?next=${encodeURIComponent(`/my-listings/${id}/edit`)}`, {
                state: { from: `/my-listings/${id}/edit` },
              })
            }
          >
            Verify Now
          </Button>
        </div>
      )}

      {saveError && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-5)' }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>{saveError}</span>
        </div>
      )}

      <form className="el-card" onSubmit={handleSubmit} noValidate>
        {/* Basic Details */}
        <section className="el-section" aria-labelledby="el-details-heading">
          <h2 id="el-details-heading" className="el-section-title">
            Listing Information
          </h2>

          <div className="el-form-grid">
            <div className="el-field-full el-readonly-box">
              <div>
                <strong>Listing Type: {listingMeta.listing_type === 'RENT' ? 'Rent Out' : 'For Sale'}</strong>
                <p className="el-readonly-note">
                  Listing type cannot be converted after creation. Current availability status:{' '}
                  <strong>{listingMeta.status}</strong> (change status from{' '}
                  <Link to="/my-listings" style={{ textDecoration: 'underline' }}>
                    My Listings
                  </Link>
                  ).
                </p>
              </div>
              <Badge type={listingMeta.listing_type.toLowerCase()}>{listingMeta.listing_type}</Badge>
            </div>

            <div className="field-group el-field-full">
              <label htmlFor="edit-title" className="field-label">
                Title
              </label>
              <input
                id="edit-title"
                type="text"
                className="field-control"
                maxLength={255}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={!isVerified || saving}
                required
              />
              {fieldErrors.title && <span className="field-error">{fieldErrors.title}</span>}
            </div>

            <div className="field-group el-field-full">
              <label htmlFor="edit-category" className="field-label">
                Category
              </label>
              <Select
                id="edit-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                disabled={!isVerified || saving}
                required
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </Select>
              {fieldErrors.category && <span className="field-error">{fieldErrors.category}</span>}
            </div>

            <div className="field-group">
              <label htmlFor="edit-condition" className="field-label">
                Condition
              </label>
              <Select
                id="edit-condition"
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                disabled={!isVerified || saving}
              >
                <option value="">Not specified</option>
                {LISTING_CONDITIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
              {fieldErrors.condition && <span className="field-error">{fieldErrors.condition}</span>}
            </div>

            <div className="field-group">
              <label htmlFor="edit-pickup" className="field-label">
                Pickup location
              </label>
              <Input
                id="edit-pickup"
                type="text"
                list="edit-campus-pickup-list"
                maxLength={120}
                placeholder="e.g. Zakir Hostel, D-Block"
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                disabled={!isVerified || saving}
              />
              <datalist id="edit-campus-pickup-list">
                {CAMPUS_PICKUP_SUGGESTIONS.map((loc) => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
              {fieldErrors.pickup_location && (
                <span className="field-error">{fieldErrors.pickup_location}</span>
              )}
            </div>

            {listingMeta.listing_type === 'SELL' ? (
              <div className="field-group el-field-full">
                <label htmlFor="edit-price" className="field-label">
                  Selling Price (₹)
                </label>
                <input
                  id="edit-price"
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="field-control"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  disabled={!isVerified || saving}
                  required
                />
                {fieldErrors.price && <span className="field-error">{fieldErrors.price}</span>}
              </div>
            ) : (
              <>
                <div className="field-group">
                  <label htmlFor="edit-rental-price" className="field-label">
                    Daily Rental Price (₹ / day)
                  </label>
                  <input
                    id="edit-rental-price"
                    type="number"
                    min="0.01"
                    step="0.01"
                    className="field-control"
                    value={rentalPrice}
                    onChange={(e) => setRentalPrice(e.target.value)}
                    disabled={!isVerified || saving}
                    required
                  />
                  {fieldErrors.rental_price && (
                    <span className="field-error">{fieldErrors.rental_price}</span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="edit-deposit" className="field-label">
                    Security Deposit (₹)
                  </label>
                  <input
                    id="edit-deposit"
                    type="number"
                    min="0"
                    step="0.01"
                    className="field-control"
                    value={securityDeposit}
                    onChange={(e) => setSecurityDeposit(e.target.value)}
                    disabled={!isVerified || saving}
                    required
                  />
                  {fieldErrors.security_deposit && (
                    <span className="field-error">{fieldErrors.security_deposit}</span>
                  )}
                </div>
              </>
            )}

            <div className="field-group el-field-full">
              <label htmlFor="edit-description" className="field-label">
                Description
              </label>
              <textarea
                id="edit-description"
                rows={5}
                className="field-control"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={!isVerified || saving}
                required
              />
              {fieldErrors.description && (
                <span className="field-error">{fieldErrors.description}</span>
              )}
            </div>
          </div>
        </section>

        {/* Single Photo Management */}
        <section className="el-section" aria-labelledby="el-photo-heading">
          <div className="photo-step-header">
            <h2 id="el-photo-heading" className="el-section-title" style={{ marginBottom: 0 }}>
              Product Photograph
            </h2>
            <span className={`photo-count-badge ${displayedPhotoUrl ? 'filled' : ''}`}>
              {displayedPhotoUrl ? '1/1 Photo Attached' : '0/1 Photo Attached'}
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="visually-hidden"
            onChange={handlePhotoFileChange}
            aria-label="Choose replacement product photograph"
          />

          {(photoError || fieldErrors.image) && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-3)' }}>
              <AlertCircle size={15} aria-hidden="true" />
              <span>{photoError || fieldErrors.image}</span>
            </div>
          )}

          <div className="el-photo-box">
            {displayedPhotoUrl ? (
              <div className="el-photo-frame">
                <img
                  src={displayedPhotoUrl}
                  alt={title || 'Listing photograph'}
                  className="el-photo-img"
                  onError={() => {
                    if (!replacementPreviewUrl) setBrokenExistingImg(true);
                  }}
                />
              </div>
            ) : (
              <div className="el-photo-empty">
                <ImageIcon size={28} aria-hidden="true" />
                <span>
                  {markedRemoveImage
                    ? 'Current photograph marked for removal upon saving.'
                    : 'No product photograph attached (JPG, PNG, WebP · max 5 MB).'}
                </span>
              </div>
            )}

            <div className="el-photo-footer">
              <div className="el-photo-actions">
                {isVerified && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={saving}
                  >
                    {displayedPhotoUrl ? (
                      <>
                        <RefreshCw size={14} aria-hidden="true" />
                        <span>Replace Photo</span>
                      </>
                    ) : (
                      <>
                        <ImagePlus size={14} aria-hidden="true" />
                        <span>Add Photo</span>
                      </>
                    )}
                  </Button>
                )}

                {replacementFile && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setReplacementFile(null);
                      setPhotoError('');
                    }}
                    disabled={saving}
                  >
                    <X size={14} aria-hidden="true" />
                    <span>Cancel Replacement</span>
                  </Button>
                )}

                {!replacementFile && existingImageUrl && !markedRemoveImage && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setMarkedRemoveImage(true);
                      setPhotoError('');
                    }}
                    disabled={saving}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Remove Photo</span>
                  </Button>
                )}

                {markedRemoveImage && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setMarkedRemoveImage(false)}
                    disabled={saving}
                  >
                    <span>Undo Removal</span>
                  </Button>
                )}
              </div>

              <span className="el-readonly-note">
                Max 1 photo · Compressed automatically to WebP
              </span>
            </div>
          </div>
        </section>

        {/* Contact Preferences */}
        <section className="el-section" aria-labelledby="el-contact-heading">
          <h2 id="el-contact-heading" className="el-section-title">
            Contact Preferences
          </h2>

          <div className="contact-prefs-card" style={{ marginTop: 0 }}>
            <div className="contact-pref-item">
              <div className="contact-pref-icon" aria-hidden="true">
                <MessageSquare size={18} />
              </div>
              <div className="contact-pref-content">
                <strong className="contact-pref-label">In-app chat</strong>
                <p className="contact-pref-desc">
                  Always enabled according to verified student chat eligibility rules.
                </p>
              </div>
            </div>

            <div className="contact-pref-divider" />

            <div className="contact-pref-item">
              <div className="contact-pref-icon contact-pref-icon-phone" aria-hidden="true">
                <Phone size={18} />
              </div>
              <div className="contact-pref-content">
                <div className="contact-pref-toggle-row">
                  <label htmlFor="edit-show-phone" className="contact-pref-label">
                    Allow direct phone contact
                  </label>
                  <label className="contact-switch">
                    <input
                      id="edit-show-phone"
                      type="checkbox"
                      checked={showPhoneNumber}
                      disabled={
                        saving ||
                        (!showPhoneNumber && (!isVerified || !hasValidMobile))
                      }
                      onChange={(e) => setShowPhoneNumber(e.target.checked)}
                    />
                    <span className="contact-switch-slider" aria-hidden="true" />
                  </label>
                </div>

                <p className="contact-pref-desc">
                  Current status:{' '}
                  <strong>{showPhoneNumber ? 'Direct Phone Shared' : 'Private — In-App Chat Only'}</strong>.{' '}
                  Allow verified students from your university to reveal your mobile number and contact you directly.
                </p>

                {fieldErrors.show_phone_number && (
                  <p className="field-error" style={{ marginTop: 6 }}>
                    {fieldErrors.show_phone_number}
                  </p>
                )}

                {!hasValidMobile && !showPhoneNumber && (
                  <div style={{ marginTop: 'var(--space-2)' }}>
                    <p className="contact-pref-desc" style={{ marginBottom: 4 }}>
                      Add a mobile number to your profile to enable direct phone contact.
                    </p>
                    <Link
                      to="/profile"
                      state={{ from: `/my-listings/${id}/edit` }}
                      className="contact-profile-link"
                    >
                      Go to Profile
                    </Link>
                  </div>
                )}

                <div className="contact-pref-privacy-note">
                  <Lock size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    Buyers who reveal your number may retain it. Disabling stops future reveals immediately, but cannot retract previously disclosed numbers. Mobile numbers are not independently verified.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="el-actions-footer">
          <Link to={`/product/${listingMeta.id}`}>
            <Button type="button" variant="outline" size="md">
              View Public Page
            </Button>
          </Link>

          <div className="el-actions-right">
            <Button type="button" variant="outline" size="md" onClick={handleCancelClick} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={saving || !hasUnsavedChanges}
            >
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{saving ? 'Saving Changes...' : 'Save Changes'}</span>
            </Button>
          </div>
        </div>
      </form>

      {/* Unsaved Changes Confirmation Dialog */}
      <dialog
        ref={discardDialogRef}
        className="ml-confirm-dialog"
        aria-labelledby="el-discard-title"
        onCancel={(e) => {
          e.preventDefault();
          setShowDiscardDialog(false);
        }}
      >
        <div className="ml-confirm-inner">
          <h2 id="el-discard-title" className="ml-confirm-title">
            Discard Unsaved Changes?
          </h2>
          <p className="ml-confirm-body">
            You have unsaved changes to this listing. Leaving now will discard your edits.
          </p>
          <div className="ml-confirm-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowDiscardDialog(false)}
            >
              Keep Editing
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => navigate('/my-listings')}
            >
              Discard Changes
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
