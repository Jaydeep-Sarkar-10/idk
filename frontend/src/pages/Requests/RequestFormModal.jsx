import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, AlertCircle } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { categories } from '../../data/categories';
import { requestsAPI } from '../../api/requests';
import { useAuth } from '../../context/AuthContext';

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
  const dialogRef = useRef(null);
  const navigate = useNavigate();
  const { refreshUser } = useAuth();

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

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    return () => {
      if (dialog && dialog.open) {
        dialog.close();
      }
    };
  }, []);

  const handleCancel = (e) => {
    e.preventDefault();
    onClose();
  };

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
      if (err?.code === 'student_verification_required') {
        await refreshUser();
        onClose();
        navigate('/verify-student?next=/requests', { state: { from: '/requests' } });
        return;
      }
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby="req-modal-title"
      onCancel={handleCancel}
    >
      <div className="app-dialog-inner">
        <div className="app-dialog-header">
          <h1 id="req-modal-title" className="app-dialog-title">
            {isEditing ? 'Edit Campus Request' : 'Post a Campus Request'}
          </h1>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-4)' }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form className="request-form" onSubmit={handleSubmit}>
          <div className="field-group">
            <label htmlFor="req-title" className="field-label">
              Title
            </label>
            <input
              id="req-title"
              name="title"
              type="text"
              className="field-control"
              placeholder="e.g. Looking for a second-hand bicycle"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={255}
              required
              autoFocus
            />
          </div>

          <div className="field-group">
            <label htmlFor="req-category" className="field-label">
              Category
            </label>
            <select
              id="req-category"
              name="category"
              className="field-control"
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
            <div className="field-group">
              <label htmlFor="req-min-budget" className="field-label">
                Min Budget (₹, optional)
              </label>
              <input
                id="req-min-budget"
                name="min_budget"
                type="number"
                className="field-control"
                placeholder="e.g. 2000"
                min="0"
                step="0.01"
                value={minBudget}
                onChange={(e) => setMinBudget(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label htmlFor="req-max-budget" className="field-label">
                Max Budget (₹, optional)
              </label>
              <input
                id="req-max-budget"
                name="max_budget"
                type="number"
                className="field-control"
                placeholder="e.g. 3000"
                min="0"
                step="0.01"
                value={maxBudget}
                onChange={(e) => setMaxBudget(e.target.value)}
              />
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="req-desc" className="field-label">
              Description
            </label>
            <textarea
              id="req-desc"
              name="description"
              rows={4}
              className="field-control"
              placeholder="Describe what you need, preferred condition, or campus pickup area..."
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
    </dialog>
  );
}
