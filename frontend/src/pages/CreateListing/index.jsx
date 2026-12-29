import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Button, Input, Select, PageHeader } from '../../components/common';
import { categories } from '../../data/categories';
import { LISTING_CONDITIONS, CAMPUS_PICKUP_SUGGESTIONS } from '../../data/listingConstants';
import { listingsAPI } from '../../api/listings';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Upload,
  Trash2,
  RefreshCw,
  Check,
  ArrowRight,
  MessageSquare,
  Phone,
  Lock,
} from 'lucide-react';
import './CreateListing.css';

const STEPS = [
  { number: 1, label: 'Item Details' },
  { number: 2, label: 'Pricing & Description' },
  { number: 3, label: 'Photo & Contact' },
];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp)$/i;

const extractErrorMessage = (err) => {
  if (!err) return 'Failed to publish listing. Please try again.';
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

export default function CreateListing() {
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();

  useEffect(() => {
    refreshUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [step, setStep] = useState(1);
  const [type, setType] = useState('SELL');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [condition, setCondition] = useState('GOOD');
  const [pickupLocation, setPickupLocation] = useState('');
  const [price, setPrice] = useState('');
  const [rentalPrice, setRentalPrice] = useState('');
  const [securityDeposit, setSecurityDeposit] = useState('');
  const [description, setDescription] = useState('');
  const [showPhoneNumber, setShowPhoneNumber] = useState(false);

  const [selectedImage, setSelectedImage] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [imageError, setImageError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!selectedImage) {
      setPreviewUrl('');
      return undefined;
    }
    const objUrl = URL.createObjectURL(selectedImage);
    setPreviewUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [selectedImage]);

  const hasValidMobile = Boolean(user?.mobile_number && /^\d{10}$/.test(user.mobile_number));

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleCandidateFiles = (fileList) => {
    setImageError('');
    if (!fileList || fileList.length === 0) return;

    if (fileList.length > 1) {
      setImageError('Only one product photograph can be added per listing.');
      return;
    }

    const file = fileList[0];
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

    setSelectedImage(file);
  };

  const handleFileInputChange = (e) => {
    handleCandidateFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    handleCandidateFiles(e.dataTransfer?.files);
  };

  const handleRemoveSelectedImage = () => {
    setSelectedImage(null);
    setImageError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleStepSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (step === 1) {
      if (!title.trim()) {
        setError('Please enter a listing title.');
        return;
      }
      if (!category) {
        setError('Please select a category.');
        return;
      }
      if (!condition) {
        setError('Please select the item condition.');
        return;
      }
      if (!pickupLocation.trim()) {
        setError('Please enter a campus pickup location.');
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      if (type === 'SELL') {
        const numPrice = Number(price);
        if (!price || Number.isNaN(numPrice) || numPrice <= 0) {
          setError('Please enter a valid selling price greater than 0.');
          return;
        }
      } else {
        const numRental = Number(rentalPrice);
        const numDeposit = Number(securityDeposit);
        if (!rentalPrice || Number.isNaN(numRental) || numRental <= 0) {
          setError('Please enter a valid daily rental price greater than 0.');
          return;
        }
        if (securityDeposit === '' || Number.isNaN(numDeposit) || numDeposit < 0) {
          setError('Please enter a valid non-negative security deposit.');
          return;
        }
      }

      if (!description.trim()) {
        setError('Please enter a description for your item.');
        return;
      }
      setStep(3);
      return;
    }

    if (submitting) return;

    const baseFields = {
      title: title.trim(),
      description: description.trim(),
      category,
      condition,
      pickup_location: pickupLocation.trim(),
      listing_type: type,
      show_phone_number: hasValidMobile ? Boolean(showPhoneNumber) : false,
      ...(type === 'SELL'
        ? { price: Number(price).toFixed(2) }
        : {
            rental_price: Number(rentalPrice).toFixed(2),
            security_deposit: Number(securityDeposit).toFixed(2),
          }),
    };

    let requestBody = baseFields;
    if (selectedImage) {
      const formData = new FormData();
      Object.entries(baseFields).forEach(([key, val]) => {
        formData.append(key, String(val));
      });
      formData.append('image', selectedImage);
      requestBody = formData;
    }

    try {
      setSubmitting(true);
      const created = await listingsAPI.createListing(requestBody);
      setSuccess('Listing published successfully! Redirecting...');
      setTimeout(() => {
        navigate(`/product/${created.id}`);
      }, 600);
    } catch (err) {
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        navigate('/verify-student?next=/sell', { state: { from: '/sell' } });
        return;
      }
      if (err?.status === 429 || err?.code === 'upload_rate_limit_exceeded') {
        setError(err?.detail || 'Too many upload attempts. Please wait and try again.');
        return;
      }
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container create-listing-page">
      <PageHeader
        title="Post listing"
        subtitle="List an item to sell or rent out to fellow Chandigarh University students."
      />

      {/* Step Progress Indicator */}
      <nav aria-label="Listing progress" className="create-steps-nav">
        <ol className="create-steps-list">
          {STEPS.map((s) => {
            const isCompleted = step > s.number;
            const isCurrent = step === s.number;
            return (
              <li
                key={s.number}
                className={`create-step-item ${isCurrent ? 'active' : ''} ${isCompleted ? 'completed' : ''}`}
                aria-current={isCurrent ? 'step' : undefined}
              >
                <span className="create-step-badge" aria-hidden="true">
                  {isCompleted ? <Check size={14} /> : s.number}
                </span>
                <span className="create-step-label">{s.label}</span>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="listing-form-card">
        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-5)' }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="alert alert-success" role="status" style={{ marginBottom: 'var(--space-5)' }}>
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        <form className="listing-form" onSubmit={handleStepSubmit}>
          {step === 1 && (
            <div className="form-step">
              <h2 className="form-step-heading">Item Details</h2>

              <div className="field-group">
                <span className="field-label">Transaction Type</span>
                <div className="type-choice-grid" role="group" aria-label="Transaction type">
                  <button
                    type="button"
                    className={`type-choice-card ${type === 'SELL' ? 'active' : ''}`}
                    onClick={() => setType('SELL')}
                    aria-pressed={type === 'SELL'}
                  >
                    <strong>Sell Item</strong>
                    <span>One-time sale to a student</span>
                  </button>
                  <button
                    type="button"
                    className={`type-choice-card ${type === 'RENT' ? 'active' : ''}`}
                    onClick={() => setType('RENT')}
                    aria-pressed={type === 'RENT'}
                  >
                    <strong>Rent Out</strong>
                    <span>Charge a daily rate + deposit</span>
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="listing-title" className="field-label">
                  Title
                </label>
                <input
                  id="listing-title"
                  name="title"
                  type="text"
                  className="field-control"
                  placeholder="e.g. Casio fx-991EX ClassWiz Calculator"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={255}
                  required
                />
              </div>

              <div className="field-group">
                <label htmlFor="listing-category" className="field-label">
                  Category
                </label>
                <Select
                  id="listing-category"
                  name="category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Select a category
                  </option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="pricing-two-col">
                <div className="field-group">
                  <label htmlFor="listing-condition" className="field-label">
                    Condition
                  </label>
                  <Select
                    id="listing-condition"
                    name="condition"
                    value={condition}
                    onChange={(e) => setCondition(e.target.value)}
                    required
                  >
                    {LISTING_CONDITIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="field-group">
                  <label htmlFor="listing-pickup" className="field-label">
                    Pickup location
                  </label>
                  <Input
                    id="listing-pickup"
                    name="pickup_location"
                    type="text"
                    list="campus-pickup-list"
                    placeholder="e.g. Zakir Hostel, D-Block"
                    value={pickupLocation}
                    onChange={(e) => setPickupLocation(e.target.value)}
                    maxLength={120}
                    required
                  />
                  <datalist id="campus-pickup-list">
                    {CAMPUS_PICKUP_SUGGESTIONS.map((loc) => (
                      <option key={loc} value={loc} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="form-step">
              <h2 className="form-step-heading">Pricing &amp; Description</h2>

              {type === 'SELL' ? (
                <div className="field-group">
                  <label htmlFor="listing-price" className="field-label">
                    Selling Price (₹)
                  </label>
                  <input
                    id="listing-price"
                    name="price"
                    type="number"
                    className="field-control"
                    placeholder="e.g. 500"
                    min="0.01"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    required
                  />
                </div>
              ) : (
                <div className="pricing-two-col">
                  <div className="field-group">
                    <label htmlFor="listing-rental-price" className="field-label">
                      Daily Rental Price (₹)
                    </label>
                    <input
                      id="listing-rental-price"
                      name="rental_price"
                      type="number"
                      className="field-control"
                      placeholder="e.g. 50"
                      min="0.01"
                      step="0.01"
                      value={rentalPrice}
                      onChange={(e) => setRentalPrice(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label htmlFor="listing-deposit" className="field-label">
                      Security Deposit (₹)
                    </label>
                    <input
                      id="listing-deposit"
                      name="security_deposit"
                      type="number"
                      className="field-control"
                      placeholder="e.g. 500"
                      min="0"
                      step="0.01"
                      value={securityDeposit}
                      onChange={(e) => setSecurityDeposit(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              <div className="field-group">
                <label htmlFor="listing-description" className="field-label">
                  Description
                </label>
                <textarea
                  id="listing-description"
                  name="description"
                  className="field-control"
                  rows={5}
                  placeholder="Describe item condition, age, included accessories, or pickup location on campus..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="form-step">
              <div className="photo-step-header">
                <h2 className="form-step-heading" style={{ marginBottom: 0 }}>
                  Product Photo &amp; Contact Preferences
                </h2>
                <span className={`photo-count-badge ${selectedImage ? 'filled' : ''}`}>
                  {selectedImage ? '1/1 Photo Selected' : '0/1 Photo Added'}
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="visually-hidden"
                onChange={handleFileInputChange}
                aria-label="Choose product photograph"
              />

              {imageError && (
                <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
                  <AlertCircle size={16} aria-hidden="true" />
                  <span>{imageError}</span>
                </div>
              )}

              {!selectedImage ? (
                <div
                  className={`upload-dropzone ${isDragging ? 'dragging' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                >
                  <div className="upload-dropzone-icon" aria-hidden="true">
                    <ImagePlus size={28} />
                  </div>
                  <p className="upload-dropzone-title">Add one product photograph (optional)</p>
                  <p className="upload-dropzone-desc">
                    Drag and drop a single photo here, or choose from your device. Supported formats: JPG, PNG, WebP · Max size: 5 MB · Automatically compressed to WebP.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={15} aria-hidden="true" />
                    <span>Choose Photo</span>
                  </Button>
                </div>
              ) : (
                <div className="upload-preview-card">
                  <div className="upload-preview-frame">
                    {previewUrl && (
                      <img
                        src={previewUrl}
                        alt="Selected product preview"
                        className="upload-preview-img"
                      />
                    )}
                  </div>
                  <div className="upload-preview-footer">
                    <div className="upload-preview-meta">
                      <strong className="upload-preview-name">{selectedImage.name}</strong>
                      <span className="upload-preview-size">
                        {(selectedImage.size / (1024 * 1024)).toFixed(2)} MB
                      </span>
                    </div>
                    <div className="upload-preview-actions">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={submitting}
                      >
                        <RefreshCw size={14} aria-hidden="true" />
                        <span>Replace Photo</span>
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={handleRemoveSelectedImage}
                        disabled={submitting}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>Remove Photo</span>
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              <section className="contact-prefs-card" aria-labelledby="contact-prefs-heading">
                <h3 id="contact-prefs-heading" className="contact-prefs-title">
                  Contact Preferences
                </h3>

                <div className="contact-pref-item">
                  <div className="contact-pref-icon" aria-hidden="true">
                    <MessageSquare size={18} />
                  </div>
                  <div className="contact-pref-content">
                    <strong className="contact-pref-label">In-app chat</strong>
                    <p className="contact-pref-desc">
                      Always available according to verified student chat eligibility rules.
                    </p>
                  </div>
                </div>

                <div className="contact-pref-divider" />

                <div className="contact-pref-item">
                  <div className="contact-pref-icon contact-pref-icon-phone" aria-hidden="true">
                    <Phone size={18} />
                  </div>
                  <div className="contact-pref-content">
                    {hasValidMobile ? (
                      <>
                        <div className="contact-pref-toggle-row">
                          <label htmlFor="allow-phone-contact" className="contact-pref-label">
                            Allow direct phone contact
                          </label>
                          <label className="contact-switch">
                            <input
                              id="allow-phone-contact"
                              type="checkbox"
                              checked={showPhoneNumber}
                              onChange={(e) => setShowPhoneNumber(e.target.checked)}
                            />
                            <span className="contact-switch-slider" aria-hidden="true" />
                          </label>
                        </div>
                        <p className="contact-pref-desc">
                          Allow verified students from your university to reveal your phone number and contact you directly.
                        </p>
                        <div className="contact-pref-privacy-note">
                          <Lock size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
                          <span>
                            Buyers who reveal your number may retain it. Disabling phone sharing later prevents future reveals but cannot retract previously disclosed numbers. Your university email is never shared, and phone numbers are not independently verified.
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <strong className="contact-pref-label">Allow direct phone contact</strong>
                        <p className="contact-pref-desc">
                          Add a mobile number to your profile to enable direct phone contact. You can still publish this listing using in-app chat only.
                        </p>
                        <div style={{ marginTop: 'var(--space-2)' }}>
                          <Link
                            to="/profile"
                            state={{ from: '/sell' }}
                            className="contact-profile-link"
                          >
                            Add Mobile Number in Profile
                          </Link>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          <div className="form-actions">
            {step > 1 && (
              <Button
                variant="outline"
                size="md"
                type="button"
                onClick={() => {
                  setError('');
                  setStep(step - 1);
                }}
                disabled={submitting}
              >
                Back
              </Button>
            )}
            <div className="form-actions-right">
              {step < 3 ? (
                <Button variant="primary" size="md" type="submit">
                  <span>Continue</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Button>
              ) : (
                <Button variant="primary" size="md" type="submit" disabled={submitting}>
                  {submitting ? 'Publishing...' : 'Publish Listing'}
                </Button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
