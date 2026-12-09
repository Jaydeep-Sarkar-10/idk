import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { authAPI } from '../../api/auth';
import './Footer.css';

export const Footer = () => {
  const [supportEmail, setSupportEmail] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    authAPI
      .getLegalCurrent({ includeSections: false, signal: controller.signal })
      .then((data) => {
        const email = data?.contact?.support_email?.trim();
        if (email) {
          setSupportEmail(email);
        }
      })
      .catch(() => {
        // Silently degrade if backend legal config is unavailable
      });

    return () => controller.abort();
  }, []);

  return (
    <footer className="site-footer">
      <div className="container site-footer-inner">
        <div className="site-footer-brand">
          <Link to="/" className="site-footer-logo">
            <span className="site-footer-mark" aria-hidden="true">
              S
            </span>
            <span className="site-footer-name">Sasta OLX</span>
          </Link>
          <p className="site-footer-tagline">Your campus. Your marketplace.</p>
          <p className="site-footer-disclaimer">
            Independent student marketplace · Not officially affiliated with Chandigarh University or OLX.
          </p>
        </div>

        <nav className="site-footer-nav" aria-label="Footer navigation">
          <div className="site-footer-link-row">
            <Link to="/marketplace" className="site-footer-link">
              Marketplace
            </Link>
            <Link to="/marketplace?cat=RENT" className="site-footer-link">
              Rentals
            </Link>
            <Link to="/requests" className="site-footer-link">
              Campus Requests
            </Link>
          </div>

          <div className="site-footer-link-row">
            <Link to="/privacy-policy" className="site-footer-link site-footer-legal-link">
              Privacy Policy
            </Link>
            <Link to="/terms" className="site-footer-link site-footer-legal-link">
              Terms of Service
            </Link>
            {supportEmail ? (
              <a href={`mailto:${supportEmail}`} className="site-footer-link site-footer-legal-link">
                Contact Support
              </a>
            ) : (
              <Link to="/privacy-policy#configured-contact-status" className="site-footer-link site-footer-legal-link">
                Contact &amp; Grievances
              </Link>
            )}
          </div>
        </nav>
      </div>
    </footer>
  );
};
