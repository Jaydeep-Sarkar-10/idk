import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronUp, FileText, Mail, ShieldAlert, ShieldCheck } from 'lucide-react';
import { authAPI } from '../../api/auth';
import './LegalDocument.css';

const FALLBACK_META = {
  TERMS: {
    version: '1.0',
    title: 'Terms of Service',
    effective_date: '2026-12-09',
    publication_status: 'DRAFT',
    sections: [
      {
        id: 'acceptance-of-terms',
        number: '1',
        title: 'Acceptance of Terms',
        paragraphs: [
          'Connect to the Sasta OLX backend API to view the complete Terms of Service text and current published version metadata.',
        ],
      },
    ],
  },
  PRIVACY_POLICY: {
    version: '1.0',
    title: 'Privacy Policy',
    effective_date: '2026-12-09',
    publication_status: 'DRAFT',
    sections: [
      {
        id: 'introduction',
        number: '1',
        title: 'Introduction & Scope',
        paragraphs: [
          'Connect to the Sasta OLX backend API to view the complete Privacy Policy text and current published version metadata.',
        ],
      },
    ],
  },
};

export default function LegalDocumentView({ documentType }) {
  const isPrivacy = documentType === 'PRIVACY_POLICY';
  const [bundle, setBundle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tocOpen, setTocOpen] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    authAPI
      .getLegalCurrent({ includeSections: true, signal: controller.signal })
      .then((data) => {
        if (!active) return;
        setBundle(data);
        setLoadError('');
      })
      .catch((err) => {
        if (!active || err?.name === 'AbortError') return;
        setLoadError(err?.detail || 'Unable to load the latest legal document from the server.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [documentType]);

  const doc = (isPrivacy ? bundle?.privacy_policy : bundle?.terms) || FALLBACK_META[documentType];
  const sections = useMemo(() => (Array.isArray(doc?.sections) ? doc.sections : []), [doc]);
  const contact = bundle?.contact || {};
  const isDraft = bundle ? Boolean(bundle.is_draft) : true;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = `${doc.title} | Sasta OLX`;
    }
  }, [doc.title]);

  useEffect(() => {
    if (!sections.length || typeof IntersectionObserver === 'undefined') return undefined;

    const sectionEls = sections
      .map((s) => document.getElementById(s.id))
      .filter(Boolean);
    if (!sectionEls.length) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target?.id) {
          setActiveSectionId(visible.target.id);
        }
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0 }
    );

    sectionEls.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [sections]);

  return (
    <div className="legal-page">
      <header className="legal-hero">
        <div className="container legal-hero-inner">
          <div className="legal-nav-back-row">
            <Link to="/" className="legal-back-link">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
            <Link to="/marketplace" className="legal-back-link">
              <span>Browse Marketplace</span>
            </Link>
          </div>

          <div className="legal-badge-row">
            <span className="legal-version-pill">Version {doc.version}</span>
            <span className="legal-date-pill">Effective: {doc.effective_date}</span>
            <span className={`legal-status-pill ${isDraft ? 'is-draft' : 'is-approved'}`}>
              {isDraft ? 'Reviewable Draft' : 'Approved'}
            </span>
          </div>

          <h1 className="legal-hero-title">{doc.title}</h1>
          <p className="legal-hero-subtitle">
            {isPrivacy
              ? 'How Sasta OLX collects, displays, stores, protects, and lets you manage your personal information across the campus marketplace.'
              : 'Rules, responsibilities, prohibited conduct, and marketplace limitations for using Sasta OLX.'}
          </p>
        </div>
      </header>

      <div className="container legal-body-container">
        {isDraft && (
          <div className="legal-draft-banner" role="note">
            <ShieldAlert size={18} aria-hidden="true" />
            <div>
              <strong>Owner &amp; Legal Counsel Review Required (Draft):</strong> This document reflects the currently
              implemented Sasta OLX architecture and is published as a pre-launch draft. Implementing these pages alone
              does not constitute legal certification or guaranteed compliance.
            </div>
          </div>
        )}

        {loadError && (
          <div className="alert alert-warning" role="alert" style={{ marginBottom: 'var(--space-5)' }}>
            <FileText size={16} aria-hidden="true" />
            <span>{loadError}</span>
          </div>
        )}

        {loading && !bundle ? (
          <div className="legal-skeleton-wrap">
            <div className="skeleton" style={{ height: '240px', marginBottom: '1rem' }} />
            <div className="skeleton" style={{ height: '320px' }} />
          </div>
        ) : (
          <div className="legal-grid">
            <aside className="legal-toc-aside" aria-label="Document sections">
              <button
                type="button"
                className="legal-toc-mobile-toggle"
                aria-expanded={tocOpen}
                aria-controls="legal-toc-list"
                onClick={() => setTocOpen((prev) => !prev)}
              >
                <span>Table of Contents ({sections.length} sections)</span>
                {tocOpen ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
              </button>

              <nav
                id="legal-toc-list"
                aria-label={`${doc.title} sections`}
                className={`legal-toc-nav ${tocOpen ? 'is-open' : ''}`}
              >
                <div className="legal-toc-heading">Contents</div>
                <ol className="legal-toc-list">
                  {sections.map((sec) => {
                    const isCurrent = activeSectionId === sec.id;
                    return (
                      <li key={sec.id}>
                        <a
                          href={`#${sec.id}`}
                          className={`legal-toc-link ${isCurrent ? 'is-current' : ''}`}
                          aria-current={isCurrent ? 'true' : undefined}
                          onClick={() => setTocOpen(false)}
                        >
                          <span className="legal-toc-num">{sec.number}.</span>
                          <span>{sec.title}</span>
                        </a>
                      </li>
                    );
                  })}
                </ol>

                <div className="legal-toc-crosslink">
                  {isPrivacy ? (
                    <Link to="/terms" className="legal-cross-btn">
                      View Terms of Service
                    </Link>
                  ) : (
                    <Link to="/privacy-policy" className="legal-cross-btn">
                      View Privacy Policy
                    </Link>
                  )}
                </div>
              </nav>
            </aside>

            <div className="legal-content-column">
              {sections.map((sec) => (
                <section key={sec.id} id={sec.id} tabIndex={-1} className="legal-section-card">
                  <h2 className="legal-section-heading">
                    <span className="legal-section-number">{sec.number}.</span> {sec.title}
                  </h2>

                  {Array.isArray(sec.paragraphs) &&
                    sec.paragraphs.map((para, idx) => (
                      <p key={idx} className="legal-paragraph">
                        {para}
                      </p>
                    ))}

                  {Array.isArray(sec.bullets) && sec.bullets.length > 0 && (
                    <ul className="legal-bullet-list">
                      {sec.bullets.map((bullet, idx) => (
                        <li key={idx}>{bullet}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}

              <section id="configured-contact-status" tabIndex={-1} className="legal-contact-panel">
                <div className="legal-contact-header">
                  <Mail size={18} aria-hidden="true" />
                  <h2 className="legal-contact-heading">Platform Operator &amp; Grievance Contact Details</h2>
                </div>

                {contact?.is_configured ? (
                  <dl className="legal-contact-dl">
                    <div className="legal-contact-row">
                      <dt>Operator</dt>
                      <dd>{contact.operator_name}</dd>
                    </div>
                    <div className="legal-contact-row">
                      <dt>Support Email</dt>
                      <dd>
                        <a href={`mailto:${contact.support_email}`} className="legal-inline-link">
                          {contact.support_email}
                        </a>
                      </dd>
                    </div>
                    <div className="legal-contact-row">
                      <dt>Privacy Contact</dt>
                      <dd>
                        <a href={`mailto:${contact.privacy_contact_email}`} className="legal-inline-link">
                          {contact.privacy_contact_email}
                        </a>
                      </dd>
                    </div>
                    <div className="legal-contact-row">
                      <dt>Grievance Contact</dt>
                      <dd>
                        {contact.grievance_contact_name} (
                        <a href={`mailto:${contact.grievance_contact_email}`} className="legal-inline-link">
                          {contact.grievance_contact_email}
                        </a>
                        )
                      </dd>
                    </div>
                    <div className="legal-contact-row">
                      <dt>Correspondence Address</dt>
                      <dd>{contact.contact_address}</dd>
                    </div>
                  </dl>
                ) : (
                  <div className="legal-contact-unconfigured">
                    <ShieldCheck size={16} aria-hidden="true" />
                    <div>
                      <p>
                        <strong>Unconfigured (Pre-Launch Requirement):</strong> Operator identity, support email,
                        privacy contact, Grievance Officer contact, and correspondence address are intentionally left
                        blank until confirmed by the platform owner via environment configuration.
                      </p>
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
