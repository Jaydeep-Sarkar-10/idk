import hashlib
import json
from django.conf import settings


def compute_document_hash(doc_payload):
    canonical = json.dumps(doc_payload, sort_keys=True, ensure_ascii=True)
    return hashlib.sha256(canonical.encode('utf-8')).hexdigest()


def get_configured_contact_info():
    operator_name = getattr(settings, 'PLATFORM_OPERATOR_NAME', '').strip()
    support_email = getattr(settings, 'SUPPORT_EMAIL', '').strip()
    privacy_email = getattr(settings, 'PRIVACY_CONTACT_EMAIL', '').strip()
    grievance_name = getattr(settings, 'GRIEVANCE_CONTACT_NAME', '').strip()
    grievance_email = getattr(settings, 'GRIEVANCE_CONTACT_EMAIL', '').strip()
    contact_address = getattr(settings, 'PLATFORM_CONTACT_ADDRESS', '').strip()

    missing_fields = []
    if not operator_name:
        missing_fields.append('PLATFORM_OPERATOR_NAME')
    if not support_email:
        missing_fields.append('SUPPORT_EMAIL')
    if not privacy_email:
        missing_fields.append('PRIVACY_CONTACT_EMAIL')
    if not grievance_name:
        missing_fields.append('GRIEVANCE_CONTACT_NAME')
    if not grievance_email:
        missing_fields.append('GRIEVANCE_CONTACT_EMAIL')
    if not contact_address:
        missing_fields.append('PLATFORM_CONTACT_ADDRESS')

    return {
        'operator_name': operator_name,
        'support_email': support_email,
        'privacy_contact_email': privacy_email,
        'grievance_contact_name': grievance_name,
        'grievance_contact_email': grievance_email,
        'contact_address': contact_address,
        'is_configured': len(missing_fields) == 0,
        'missing_fields': missing_fields,
    }


PRIVACY_POLICY_1_0 = {
    'document_type': 'PRIVACY_POLICY',
    'version': '1.0',
    'title': 'Privacy Policy',
    'effective_date': '2026-12-09',
    'summary_of_changes': 'Initial draft tailored to the implemented CUmarketplace campus marketplace.',
    'sections': [
        {
            'id': 'introduction',
            'number': '1',
            'title': 'Introduction & Scope',
            'paragraphs': [
                'CUmarketplace is an independent student-to-student campus marketplace initially designed for students at Chandigarh University, with future expansion across India contemplated. Unless expressly confirmed in an official announcement, CUmarketplace is not officially affiliated with, endorsed by, or operated by Chandigarh University or OLX.',
                'This Privacy Policy explains how personal information is collected, used, displayed, stored, and protected when you browse listings or use account-based features on CUmarketplace. Please review it carefully alongside our Terms of Service.',
                'Current document status: Reviewable draft prepared for platform owner confirmation and qualified Indian legal review prior to public launch. Where operator identity or grievance contact details remain unconfigured in this environment, those fields are intentionally blank rather than fabricated.',
            ],
        },
        {
            'id': 'information-we-collect',
            'number': '2',
            'title': 'Information We Collect',
            'paragraphs': [
                'CUmarketplace collects only information needed for the implemented platform features. We distinguish between mandatory account fields and optional profile or marketplace fields:',
            ],
            'bullets': [
                'Account & Authentication Data (Required): Username, registered email address, and account creation timestamps. Password-based accounts store cryptographic password hashes (never plaintext passwords). Google Sign-In stores your Firebase UID and verified Google email identifier.',
                'Mobile Number (Required on standard email signup; optional on Google Sign-In and editable in Profile): Used only for login lookup or optional listing-level buyer contact when you explicitly opt in.',
                'University Verification Data (Optional unless using restricted campus actions such as posting/editing listings, starting chats, or viewing seller phone numbers): University affiliation, university email address, verification status flag, and verification timestamp.',
                'Marketplace, Wishlist & Communication Content (User-Submitted): Product/rental titles, descriptions, categories, selling/rental prices, security deposit amounts, availability status, single uploaded product photographs (processed to WebP format), Campus Requests, saved Wishlist listing references, in-app Notifications, and chat messages.',
                'Security, Rate-Limiting & Legal Audit Records (Automatically Generated): HttpOnly session/JWT versioning metadata (`auth_version`), IP addresses recorded on OTP/contact/upload/password-recovery throttling logs (only `request_ip` when present), keyed HMAC-SHA256 digests of email addresses for password recovery throttling, contact-reveal audit logs (recording viewer, seller, listing, and timestamp without storing the disclosed mobile number), and timestamped UserAgreement acceptance/acknowledgment records.',
            ],
        },
        {
            'id': 'how-we-use-information',
            'number': '3',
            'title': 'How We Use Information',
            'paragraphs': [
                'We process personal information strictly for defined marketplace and security purposes, relying on contractual necessity, legitimate security safeguards, or explicit opt-in consent where required:',
            ],
            'bullets': [
                'Account Registration, Login & Recovery: Creating accounts, authenticating via email/mobile or Firebase Google Sign-In, issuing session tokens, invalidating sessions upon password reset, and sending account-recovery or security confirmation emails.',
                'Student Verification: Delivering one-time passcodes (OTPs) to an eligible university email domain and recording verified student status.',
                'Marketplace, Campus Requests, Wishlist & Notifications: Publishing active listings and Campus Requests, serving search/filtering/pagination, saving Wishlist entries, delivering in-app notifications (price drops, availability transitions, chat messages), and rendering public seller summaries.',
                'Real-Time Chat & Optional Phone Disclosure: Enabling verified-student conversations and revealing seller phone numbers only when the seller explicitly grants listing-level consent.',
                'Anti-Abuse, Rate Limiting & Legal Compliance: Enforcing OTP, contact-reveal, image-upload, Wishlist, and password-reset quotas; preventing unauthorized access; recording versioned Terms acceptance and Privacy Policy acknowledgment; and responding to support or legal requests.',
                'No Blanket Unrelated Processing: CUmarketplace does not sell user personal data or run third-party advertising networks.',
            ],
        },
        {
            'id': 'publicly-visible-information',
            'number': '4',
            'title': 'Publicly Visible Information',
            'paragraphs': [
                'Certain information is visible to guests and other Marketplace users without logging in, including product listing details (title, description, category, price or daily rental rate, security deposit, availability status, product image, creation time), public Campus Requests, seller username, public seller user ID, verification badge status, university name (when verified and university is active), member-since month and year, and aggregate active/sell/rent listing counts.',
                'Private account email addresses, university email addresses, Firebase UIDs, password hashes, Wishlist contents, Notifications, and private chat messages are NOT exposed through public APIs. However, any information displayed publicly on Marketplace listings, Campus Requests, or public profiles can be viewed or copied by other visitors.',
                'Governance Note for Owner Review: In the current codebase, Public Seller Profile pages (`/seller/:id`) are accessible for currently verified students even if they have zero active listings. Prior to public launch, the platform owner should approve whether profiles of verified students with zero listings should remain public or be narrowed strictly to users who have posted at least one listing.',
            ],
        },
        {
            'id': 'seller-phone-privacy',
            'number': '5',
            'title': 'Seller Phone Number Privacy',
            'paragraphs': [
                'CUmarketplace does NOT verify mobile numbers via SMS OTP and never treats a stored mobile number as SMS-verified. Phone disclosure uses strict opt-in controls:',
            ],
            'bullets': [
                'Disabled by Default: Every listing is created with direct phone sharing off unless the seller explicitly opts in per listing.',
                'Eligibility & Same-University Restriction: Only active, verified students belonging to the same active university as the seller can request to view a seller’s phone number through the explicit contact action.',
                'Automatic Revocation on Number Change: Updating or removing your mobile number in Profile automatically clears `show_phone_number` consent across your existing listings until you review and re-enable it.',
                'Rate Limiting & Irreversibility Notice: Contact-reveal requests are rate-limited and logged to deter scraping. Disabling phone sharing prevents future disclosures but cannot retrieve a phone number already viewed or copied by another student.',
            ],
        },
        {
            'id': 'student-verification',
            'number': '6',
            'title': 'Student Verification',
            'paragraphs': [
                'University email addresses are collected solely to check domain eligibility and deliver verification OTPs via configured email infrastructure. They are never intentionally displayed on public listings or public seller profiles.',
                'Administrators may revoke verification when eligibility changes or upon misuse. Important limitation: university email verification only indicates control of a campus mailbox at the time of verification; it does not guarantee a user’s current enrollment, legal identity, conduct, or transaction safety.',
            ],
        },
        {
            'id': 'chat-privacy',
            'number': '7',
            'title': 'Chat & Communication Privacy',
            'paragraphs': [
                'Chat messages and conversation metadata are stored in our PostgreSQL database so authorized participants can maintain conversation history across devices and sessions.',
                'Chats on CUmarketplace are NOT end-to-end encrypted. Authorized platform administrators and systems maintaining database security, abuse investigation, or legal compliance technically have access to stored messages and metadata. Do not share sensitive passwords, financial credentials, or confidential personal records inside marketplace chat.',
            ],
        },
        {
            'id': 'cookies-and-storage',
            'number': '8',
            'title': 'Cookies & Browser Storage',
            'paragraphs': [
                'CUmarketplace uses essential browser storage and cookies strictly required for authentication and security, plus optional Firebase SDK support:',
            ],
            'bullets': [
                'HttpOnly `refresh_token` Cookie: Issued by the Django backend (`SameSite=Lax`, `Secure` when `DEBUG=False`) solely to rotate JWT sessions without exposing refresh tokens to frontend JavaScript.',
                'Browser `localStorage` (`access_token`): Stores the short-lived JWT access token (`15`-minute lifetime) so authenticated API requests can attach Authorization headers across tabs and reloads, and is cleared on logout or session invalidation.',
                'Firebase Google Authentication Storage: When using Google Sign-In, the Firebase SDK may use browser storage (`indexedDB` / `localStorage`) for popup OAuth session handoff.',
                'Firebase Analytics Notice: While `firebase/analytics` was bundled in initial frontend setup, automatic tracking initialization is disabled by default unless explicitly enabled and approved (`VITE_ENABLE_FIREBASE_ANALYTICS`). No third-party advertising trackers or marketing pixels are used.',
            ],
        },
        {
            'id': 'third-party-services',
            'number': '9',
            'title': 'Third-Party Service Providers',
            'paragraphs': [
                'Current implemented environment dependencies include Firebase Authentication (for Google Sign-In verification), Gmail SMTP / Google email infrastructure (for student OTP delivery and password recovery emails), and PostgreSQL / Channels infrastructure hosted in the deployment environment.',
                'Planned future infrastructure such as Cloudinary media storage or managed cloud hosting providers are NOT yet active. This Privacy Policy must be updated prior to enabling any additional cloud processors or hosting regions.',
            ],
        },
        {
            'id': 'data-retention',
            'number': '10',
            'title': 'Data Retention & Cleanup',
            'paragraphs': [
                'We maintain transparent distinction between configured retention windows and automated scheduled deletion:',
            ],
            'bullets': [
                'Configured Cleanup Commands (Manual / Scheduler-Ready): In-app notifications (`90` days via `cleanup_notifications`), password recovery logs (`30` days via `cleanup_password_reset_logs`), and contact-reveal audit logs (`90` days via `cleanup_old_contact_logs` service helper). Note: In this codebase, automated background cron/Celery execution is not pre-scheduled, so operators must run scheduled tasks or add cron jobs before claiming automatic periodic deletion in production.',
                'Persisted Records Until Deleted or Updated: User accounts, listings, uploaded product images (old/replaced images are deleted from storage after commit), Wishlist relationships (cascaded when user/listing is deleted), Campus Requests, and chat messages remain stored until removed by the user, cascaded upon deletion, or cleared by an administrator.',
                'Agreement Records: Stored with version history to evidence acceptance/acknowledgment of applicable Terms and Privacy Notices; removed on user account CASCADE deletion unless anonymized audit retention is adopted after legal review.',
                'Database Backups: Hosted database backups are not instantaneously purged on individual row deletions.',
            ],
        },
        {
            'id': 'data-security',
            'number': '11',
            'title': 'Data Security Measures',
            'paragraphs': [
                'Implemented technical safeguards include Django cryptographic password hashing, short-lived JWT access tokens + HttpOnly refresh cookies, session revocation via `auth_version` upon password reset, single-use signed WebSocket tickets, per-endpoint rate limiting, strict serializer field allowlists, and listing-level phone disclosure controls.',
                'No internet platform can guarantee absolute security, and production transport security (HTTPS/TLS) and encrypted database-at-rest controls depend on final hosting configuration prior to public launch.',
            ],
        },
        {
            'id': 'user-rights',
            'number': '12',
            'title': 'Your Privacy Rights & Manual Request Process',
            'paragraphs': [
                'Depending on applicable Indian law once relevant provisions take effect, users may request access, correction/updating, account deletion/erasure, withdrawal of applicable consent, or grievance redressal.',
                'What Self-Service Controls Exist Today: Authenticated users can edit their mobile number, disable listing phone sharing, edit/delete their own listings and uploaded images, remove Wishlist entries, and delete individual notifications. Automated self-service account deletion and automated portable data-export tools are NOT yet implemented.',
                'Manual Request Process: Once verified owner support and privacy contact channels are configured prior to launch, authenticated requests for account deletion, data access, or privacy grievances will be verified against your registered account before actioning, while respecting legal retention obligations and protecting other users’ private chat or profile records.',
            ],
        },
        {
            'id': 'age-eligibility',
            'number': '13',
            'title': 'Age Eligibility & Children’s Privacy',
            'paragraphs': [
                'Not every university student is necessarily 18 years of age or older. Proposed Pilot Policy (Pending Owner Confirmation): Because verifiable parental consent and minor-account safety workflows under India’s Digital Personal Data Protection framework add significant legal requirements, this draft recommends restricting the initial pilot strictly to individuals aged 18 years and older.',
                'If the platform owner permits users under 18, verifiable parental-consent and minor-protection safeguards will be treated as mandatory pre-launch blockers. Self-declaration alone would not constitute verified age assurance.',
            ],
        },
        {
            'id': 'policy-changes',
            'number': '14',
            'title': 'Changes to This Privacy Policy',
            'paragraphs': [
                'Each version of this Privacy Policy carries an explicit version number (`v1.0`) and fixed effective date (`2026-12-09`), alongside an immutable historical snapshot stored in the platform registry. When material privacy changes are introduced, CUmarketplace will update the policy version and prompt authenticated users for renewed acknowledgment before continuing restricted Marketplace activities.',
            ],
        },
        {
            'id': 'contact-and-grievances',
            'number': '15',
            'title': 'Contact & Grievance Officer Information',
            'paragraphs': [
                'Owner contact, privacy contact, and Grievance Officer details are loaded dynamically from deployment configuration and intentionally remain unpopulated until verified by the platform owner. Providing accurate operator, support, privacy, and grievance details is a mandatory requirement before public production launch.',
            ],
        },
    ],
}


TERMS_OF_SERVICE_1_0 = {
    'document_type': 'TERMS',
    'version': '1.0',
    'title': 'Terms of Service',
    'effective_date': '2026-12-09',
    'summary_of_changes': 'Initial draft governing CUmarketplace campus marketplace participation.',
    'sections': [
        {
            'id': 'acceptance-of-terms',
            'number': '1',
            'title': 'Acceptance of Terms',
            'paragraphs': [
                'These Terms of Service (Draft v1.0, effective 2026-12-09) govern your access to and use of CUmarketplace. By creating an account or clicking to accept these Terms, you agree to be bound by the version presented to you.',
                'This document is an owner-reviewable draft prepared to align with currently built platform features and requires qualified Indian legal review and owner confirmation prior to production launch.',
            ],
        },
        {
            'id': 'platform-description',
            'number': '2',
            'title': 'Platform Description & Role',
            'paragraphs': [
                'CUmarketplace is an independent peer-to-peer student classifieds and campus marketplace enabling students to discover buy/sell listings, daily rentals, Campus Requests, saved Wishlist items, and direct buyer-seller messaging.',
                'Important Platform Limitations: CUmarketplace does NOT take ownership of listed goods, hold inventory, verify physical product quality, process payments, provide escrow, arrange shipping/delivery, collect or hold rental deposits, or guarantee that any transaction will be completed. Subject to applicable Indian law, the platform acts solely as a listing and communication venue.',
            ],
        },
        {
            'id': 'account-eligibility',
            'number': '3',
            'title': 'Account Eligibility & Security',
            'paragraphs': [
                'Guests may browse public Marketplace listings, Campus Requests, and eligible public seller profiles without registering. Creating listings, editing listings, posting Campus Requests, revealing permitted seller phone numbers, and using real-time chat require an active account and verified university email.',
                'You are responsible for providing accurate account information, safeguarding your password and Google sign-in access, notifying us upon unauthorized access, and complying with the approved minimum-age policy (18+ pilot policy recommended pending owner approval). Impersonation and shared or unauthorized account use are prohibited.',
            ],
        },
        {
            'id': 'seller-responsibilities',
            'number': '4',
            'title': 'Seller & Lender Responsibilities',
            'paragraphs': [
                'If you post a SELL or RENT listing, you must:',
            ],
            'bullets': [
                'Provide accurate, non-misleading descriptions, clear selling or daily rental prices, and disclosed security deposit terms.',
                'Upload genuine photographs of the actual item you have legal authority to sell or rent.',
                'Disclose material defects, missing accessories, or usage restrictions within the listing description or chat.',
                'Update listing status promptly to SOLD, RENTED, or INACTIVE when availability changes, and respect third-party intellectual property rights.',
            ],
        },
        {
            'id': 'buyer-responsibilities',
            'number': '5',
            'title': 'Buyer & Borrower Responsibilities',
            'paragraphs': [
                'Buyers and borrowers must inspect items carefully in person, verify product suitability before exchanging money, communicate respectfully, honor agreed pickup/payment terms, and comply with applicable laws and campus policies.',
                'Safety Recommendation: Meet during daytime in well-lit, populated public campus areas and avoid sending unverified advance payments to strangers.',
            ],
        },
        {
            'id': 'rental-transactions',
            'number': '6',
            'title': 'Rental Transactions',
            'paragraphs': [
                'For RENT listings, lenders and borrowers are independently responsible for agreeing in writing (such as via chat) on exact rental duration, daily rate, refundable security deposit, return deadline, physical condition at handover, and responsibility for damage or loss.',
                'CUmarketplace does NOT collect, safeguard, escrow, or refund rental fees or security deposits.',
            ],
        },
        {
            'id': 'prohibited-products',
            'number': '7',
            'title': 'Prohibited Products & Services',
            'paragraphs': [
                'You may not list, request, or promote prohibited or unlawful items, including:',
            ],
            'bullets': [
                'Illegal narcotics, controlled substances, alcohol, or unlawfully distributed prescription medications.',
                'Unauthorized weapons, ammunition, explosives, or hazardous materials.',
                'Stolen goods, counterfeit products, or pirated media/software.',
                'Fraudulent IDs, forged documents, or unlawfully disclosed personal data.',
                'Unauthorized academic materials such as leaked examination papers, impersonation exam aids, or academic-dishonesty services (legitimate second-hand textbooks, permitted notes, and study supplies remain allowed).',
                'Any good or service prohibited under applicable Indian law or host campus rules.',
            ],
        },
        {
            'id': 'prohibited-conduct',
            'number': '8',
            'title': 'Prohibited Conduct',
            'paragraphs': [
                'Users must not engage in scams, payment fraud, harassment, threats, hate speech or unlawful discrimination, spam, phishing, unauthorized scraping/harvesting of phone numbers or profiles, bypassing student verification or security rate limits, misusing Campus Requests or chat, or probing/exploiting software vulnerabilities.',
            ],
        },
        {
            'id': 'user-generated-content',
            'number': '9',
            'title': 'User-Generated Content License',
            'paragraphs': [
                'You retain responsibility and ownership rights in descriptions, requests, messages, and photographs you submit, and confirm you have permission to upload them.',
                'By submitting content, you grant CUmarketplace a limited, non-exclusive, revocable license solely as needed to host, process (including WebP image conversion), display, and operate platform features for you and marketplace visitors while the content remains active.',
            ],
        },
        {
            'id': 'suspension-and-removal',
            'number': '10',
            'title': 'Account Restriction & Content Removal',
            'paragraphs': [
                'CUmarketplace may deactivate accounts, revoke student verification, or remove listings/requests for fraud, prohibited goods, harassment, security risks, Terms violations, or legal compliance.',
                'Pilot Limitation: Dedicated in-app Report/Block tools and an automated moderation queue have not been implemented yet. Moderation actions are currently handled through administrator review (Django Admin) and manual support/grievance complaints once configured prior to launch.',
            ],
        },
        {
            'id': 'transactions-and-disputes',
            'number': '11',
            'title': 'Student Transactions & Disputes',
            'paragraphs': [
                'Transactions are negotiated and completed directly between students. Users should resolve ordinary item disputes directly and responsibly. For complaints involving platform behavior, safety concerns, or prohibited content, use the configured support or grievance channel.',
                'Nothing in these Terms waives statutory rights or remedies that cannot lawfully be excluded under applicable Indian law.',
            ],
        },
        {
            'id': 'availability-and-limitations',
            'number': '12',
            'title': 'Service Availability & Disclaimers',
            'paragraphs': [
                'CUmarketplace may update features or experience scheduled maintenance, temporary downtime, or technical errors. Except where liability cannot be restricted under applicable Indian law, the platform is provided on an "as available" basis during pilot operation.',
            ],
        },
        {
            'id': 'intellectual-property-branding',
            'number': '13',
            'title': 'Intellectual Property & Branding Notice',
            'paragraphs': [
                'Software code, interface design, and platform assets remain subject to verified operator ownership rights. CUmarketplace makes NO claim of affiliation with OLX or Chandigarh University.',
                'Pre-Launch Trademark Review Notice: The "CUmarketplace" name should undergo independent trademark and brand-clearance review by the platform owner before public commercial launch.',
            ],
        },
        {
            'id': 'governing-law-grievances',
            'number': '14',
            'title': 'Governing Law & Grievance Redressal',
            'paragraphs': [
                'These Terms are drafted with reference to applicable laws of India. Specific exclusive court jurisdiction or arbitration clauses are intentionally omitted pending platform owner confirmation and Indian legal counsel review, and nothing herein restricts statutory consumer or data-protection grievance rights.',
            ],
        },
        {
            'id': 'changes-to-terms',
            'number': '15',
            'title': 'Changes to These Terms',
            'paragraphs': [
                'Updated Terms will carry a new version identifier (`v1.0` baseline) and fixed effective date. For material changes, existing users will be presented with an acceptance notice on login and required to review and accept the current version before continuing Marketplace transactions.',
            ],
        },
        {
            'id': 'contact-information',
            'number': '16',
            'title': 'Contact Information',
            'paragraphs': [
                'Verified platform operator, support email, and Grievance Officer contact details will appear dynamically once populated in production environment settings prior to launch.',
            ],
        },
    ],
}


LEGAL_DOCUMENT_REGISTRY = {
    ('PRIVACY_POLICY', '1.0'): PRIVACY_POLICY_1_0,
    ('TERMS', '1.0'): TERMS_OF_SERVICE_1_0,
}


def get_current_versions():
    return {
        'terms_version': getattr(settings, 'LEGAL_TERMS_VERSION', '1.0') or '1.0',
        'privacy_policy_version': getattr(settings, 'LEGAL_PRIVACY_POLICY_VERSION', '1.0') or '1.0',
    }


def get_document_definition(document_type, version):
    key = (str(document_type).upper(), str(version).strip())
    doc = LEGAL_DOCUMENT_REGISTRY.get(key)
    if not doc:
        return None
    is_approved = bool(getattr(settings, 'LEGAL_DOCUMENTS_APPROVED', False))
    payload = {
        'document_type': doc['document_type'],
        'version': doc['version'],
        'title': doc['title'],
        'effective_date': doc['effective_date'],
        'publication_status': 'APPROVED' if is_approved else 'DRAFT',
        'owner_approved': is_approved,
        'summary_of_changes': doc['summary_of_changes'],
        'sections': doc['sections'],
    }
    payload['content_hash'] = compute_document_hash({
        'document_type': doc['document_type'],
        'version': doc['version'],
        'title': doc['title'],
        'effective_date': doc['effective_date'],
        'sections': doc['sections'],
    })
    return payload
