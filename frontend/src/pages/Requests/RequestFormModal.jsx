import React, { useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { categories } from '../../data/categories';
import { requestsAPI } from '../../api/requests';

const extractErrorMessage = (err) => {
  if (!err) return 'Failed to save request. Please try again.';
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
  return 'Please check your request details and try again.';
};

export default function RequestFormModal({ initialRequest = null, onClose, onSaved }) {
  const isEditing = Boolean(initialRequest);

  const [title, setTitle] = useState(initialRequest?.title || '');
  const [category, setCategory] = useState(initialRequest?.category || '');
  const [description, setDescription] = useState(initialRequest?.description || '');
  const [minBudget, setMinBudget] = useState(
    initialRequest?.min_budget !== null && initialRequest?.min_budget !== undefined
      ? String(initialRequest.min_budget)
      : ''
  );
  const [maxBudget, setMaxBudget] = useState(
    initialRequest?.max_budget !== null && initialRequest?.max_budget !== undefined
      ? String(initialRequest.max_budget)
      : ''
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Please enter a title for your request.');
      return;
    }
    if (!category) {
      setError('Please select a category.');
      return;
    }
    if (!description.trim()) {
      setError('Please enter a description of what you are looking for.');
      return;
    }

    const parsedMin = minBudget !== '' ? Number(minBudget) : null;
    const parsedMax = maxBudget !== '' ? Number(maxBudget) : null;

    if (parsedMin !== null && (Number.isNaN(parsedMin) || parsedMin < 0)) {
      setError('Minimum budget cannot be negative.');
      return;
    }
    if (parsedMax !== null && (Number.isNaN(parsedMax) || parsedMax < 0)) {
      setError('Maximum budget cannot be negative.');
      return;
    }
    if (parsedMin !== null && parsedMax !== null && parsedMin > parsedMax) {
      setError('Minimum budget cannot exceed maximum budget.');
      return;
    }

    const payload = {
      title: title.trim(),
      category,
      description: description.trim(),
      min_budget: parsedMin !== null ? parsedMin.toFixed(2) : null,
      max_budget: parsedMax !== null ? parsedMax.toFixed(2) : null,
    };

    try {
      setSubmitting(true);
      const saved = isEditing
        ? await requestsAPI.updateRequest(initialRequest.id, payload)
        : await requestsAPI.createRequest(payload);
      onSaved(saved);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="request-modal-overlay">
      <div className="request-modal-card">
        <div className="request-modal-header">
          <h2>{isEditing ? 'Edit Campus Request' : 'Post a Campus Request'}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <X size={20} />
          </button>
        </div>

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

        <form className="request-form" onSubmit={handleSubmit}>
          <div className="request-form-group">
            <label htmlFor="req-title">Title *</label>
            <input
              id="req-title"
              type="text"
              className="request-form-control"
              placeholder="e.g. Looking for a second-hand bicycle"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={255}
              required
            />
          </div>

          <div className="request-form-group">
            <label htmlFor="req-category">Category *</label>
            <select
              id="req-category"
              className="request-form-control"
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

          <div className="request-form-row">
            <div className="request-form-group">
              <label htmlFor="req-min-budget">Min Budget (₹, optional)</label>
              <input
                id="req-min-budget"
                type="number"
                className="request-form-control"
                placeholder="e.g. 2000"
                min="0"
                step="0.01"
                value={minBudget}
                onChange={(e) => setMinBudget(e.target.value)}
              />
            </div>

            <div className="request-form-group">
              <label htmlFor="req-max-budget">Max Budget (₹, optional)</label>
              <input
                id="req-max-budget"
                type="number"
                className="request-form-control"
                placeholder="e.g. 3000"
                min="0"
                step="0.01"
                value={maxBudget}
                onChange={(e) => setMaxBudget(e.target.value)}
              />
            </div>
          </div>

          <div className="request-form-group">
            <label htmlFor="req-desc">Description *</label>
            <textarea
              id="req-desc"
              rows={4}
              className="request-form-control"
              placeholder="Describe what you need, preferred condition, campus hostel/block, etc."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>

          <div className="request-form-actions">
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Post Request'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
