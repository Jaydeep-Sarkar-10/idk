import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { categories } from '../../data/categories';
import { listingsAPI } from '../../api/listings';
import { AlertCircle, CheckCircle2, Image as ImageIcon } from 'lucide-react';
import './CreateListing.css';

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

    // Step 3: Publish Listing to backend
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
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container create-listing">
      <div className="form-header">
        <h1>Create Listing</h1>
        <div className="steps-indicator">Step {step} of 3</div>
      </div>

      <div className="card listing-form-card">
        {error && (
          <div
            style={{
              background: '#fee2e2',
              color: '#b91c1c',
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-md)',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: 'var(--font-size-sm)',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            style={{
              background: '#dcfce7',
              color: '#166534',
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-md)',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: 'var(--font-size-sm)',
            }}
          >
            <CheckCircle2 size={16} />
            <span>{success}</span>
          </div>
        )}

        <form className="listing-form" onSubmit={handleStepSubmit}>
          {step === 1 && (
            <div className="form-step">
              <h2>Item Details</h2>
              <div className="form-group">
                <label>Transaction Type</label>
                <div className="type-toggle">
                  <Button
                    variant={type === 'SELL' ? 'primary' : 'outline'}
                    onClick={() => setType('SELL')}
                    type="button"
                    className="flex-1"
                  >
                    Sell
                  </Button>
                  <Button
                    variant={type === 'RENT' ? 'primary' : 'outline'}
                    onClick={() => setType('RENT')}
                    type="button"
                    className="flex-1"
                  >
                    Rent
                  </Button>
                </div>
              </div>

              <div className="form-group">
                <label>Title</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="What are you listing?"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={255}
                  required
                />
              </div>

              <div className="form-group">
                <label>Category</label>
                <select
                  className="form-input"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Select Category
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
              <h2>Pricing & Description</h2>
              {type === 'SELL' ? (
                <div className="form-group">
                  <label>Price (₹)</label>
                  <input
                    type="number"
                    className="form-input"
                    placeholder="e.g. 500"
                    min="0.01"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    required
                  />
                </div>
              ) : (
                <>
                  <div className="form-group">
                    <label>Price per day (₹)</label>
                    <input
                      type="number"
                      className="form-input"
                      placeholder="e.g. 50"
                      min="0.01"
                      step="0.01"
                      value={rentalPrice}
                      onChange={(e) => setRentalPrice(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Security Deposit (₹)</label>
                    <input
                      type="number"
                      className="form-input"
                      placeholder="e.g. 500"
                      min="0"
                      step="0.01"
                      value={securityDeposit}
                      onChange={(e) => setSecurityDeposit(e.target.value)}
                      required
                    />
                  </div>
                </>
              )}

              <div className="form-group">
                <label>Description</label>
                <textarea
                  className="form-input"
                  rows="4"
                  placeholder="Describe condition, reasons for selling, etc."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                ></textarea>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="form-step">
              <h2>Photos</h2>
              <div className="upload-area">
                <ImageIcon size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.45 }} />
                <p>Photo upload coming soon.</p>
                <span className="text-muted text-sm">
                  You can publish your listing now without photos.
                </span>
              </div>
            </div>
          )}

          <div className="form-actions border-top">
            {step > 1 && (
              <Button
                variant="outline"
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
            {step < 3 ? (
              <Button variant="primary" type="submit" className="ml-auto">
                Next
              </Button>
            ) : (
              <Button variant="accent" type="submit" className="ml-auto" disabled={submitting}>
                {submitting ? 'Publishing...' : 'Publish Listing'}
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
