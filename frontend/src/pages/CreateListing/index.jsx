import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/common/Button';
import { categories } from '../../data/categories';
import { listingsAPI } from '../../api/listings';
import { AlertCircle, CheckCircle2, Image as ImageIcon, Check, ArrowRight } from 'lucide-react';
import './CreateListing.css';

const STEPS = [
  { number: 1, label: 'Item Details' },
  { number: 2, label: 'Pricing & Description' },
  { number: 3, label: 'Photos' },
];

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
  const { refreshUser } = useAuth();

  const [step, setStep] = useState(1);
  const [type, setType] = useState('SELL');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [rentalPrice, setRentalPrice] = useState('');
  const [securityDeposit, setSecurityDeposit] = useState('');
  const [description, setDescription] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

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

    const payload = {
      title: title.trim(),
      description: description.trim(),
      category,
      listing_type: type,
      ...(type === 'SELL'
        ? { price: Number(price).toFixed(2) }
        : {
            rental_price: Number(rentalPrice).toFixed(2),
            security_deposit: Number(securityDeposit).toFixed(2),
          }),
    };

    try {
      setSubmitting(true);
      const created = await listingsAPI.createListing(payload);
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
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container create-listing-page">
      <div className="create-listing-header">
        <span className="create-listing-eyebrow">New Marketplace Listing</span>
        <h1 className="create-listing-title">Create a Listing</h1>
        <p className="create-listing-subtitle">
          List an item to sell or rent out to fellow Chandigarh University students.
        </p>
      </div>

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
                <select
                  id="listing-category"
                  name="category"
                  className="field-control"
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
                </select>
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
              <h2 className="form-step-heading">Photos</h2>
              <div className="upload-placeholder-card" aria-label="Photo upload unavailable">
                <div className="upload-placeholder-icon">
                  <ImageIcon size={28} aria-hidden="true" />
                </div>
                <p className="upload-placeholder-title">Photo uploads are currently unavailable</p>
                <p className="upload-placeholder-desc">
                  You can publish your listing right now without photos. Review your details and click
                  Publish Listing below.
                </p>
              </div>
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
