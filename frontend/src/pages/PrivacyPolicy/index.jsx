import React from 'react';
import LegalDocumentView from '../../components/legal/LegalDocumentView';
import './PrivacyPolicy.css';

export default function PrivacyPolicy() {
  return (
    <div className="privacy-policy-wrapper">
      <LegalDocumentView documentType="PRIVACY_POLICY" />
    </div>
  );
}
