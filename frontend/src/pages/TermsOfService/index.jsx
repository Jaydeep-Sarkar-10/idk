import React from 'react';
import LegalDocumentView from '../../components/legal/LegalDocumentView';
import './TermsOfService.css';

export default function TermsOfService() {
  return (
    <div className="terms-of-service-wrapper">
      <LegalDocumentView documentType="TERMS" />
    </div>
  );
}
