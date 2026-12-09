# Sasta OLX — Security Audit, Vulnerability Remediation & Production Hardening Report

**Audit Date:** 2026-12-09  
**Target Codebase:** Sasta OLX (`c:\Users\Jaydeep\OneDrive\Desktop\Sasta OLX`)  
**Baseline Commit:** `fb9e332` (+ local working tree verification)  
**Assessment Methodology:** White-box architecture and source audit, OWASP Top 10 / OWASP API Security Top 10 / OWASP ASVS alignment, concurrency & race-condition analysis, automated security regression tests, and local build/lint/deploy verification.

> [!IMPORTANT]
> No system can be declared "100% secure." This report distinguishes **confirmed and remediated vulnerabilities**, **remaining configuration-dependent / operational blockers before internet deployment**, and **intentionally deferred or unverified items**. Zero live credentials, private keys, JWTs, or real user PII appear in this document.

---

## 1. System & Asset Inventory

| Asset / Surface | Components | Sensitivity / Exposure |
| :--- | :--- | :--- |
| **Accounts & Identity** | `accounts.User` (`auth_version`, `firebase_uid`, `mobile_number`, `university_email`), JWT access + HttpOnly `refresh_token` cookies, password reset tokens, `StudentVerificationChallenge` | Critical — account takeover, token replay, identity spoofing |
| **Legal Compliance Ledger** | `LegalDocumentVersion` (`document_content_hash`, `publication_status`), `UserAgreement` | High — proof of consent and version binding |
| **Marketplace & Media** | `Listing`, `Wishlist`, Pillow WebP upload pipeline (`image_service.py`), `Listing.show_phone_number`, `ContactRevealLog` | High — PII phone disclosure, quota integrity, upload abuse |
| **Real-Time Chat & Requests** | `Request` (`campus_requests`), `Conversation`, `Message`, WebSocket tickets (`/api/chat/ws-ticket/`), Daphne ASGI `/ws/chat/<id>/` | High — private student communications, CSWSH, ticket replay |
| **Notifications & Probes** | `Notification` (`notifications`), `/health/live/`, `/health/ready/` | Medium — cross-user disclosure, availability & DoS surface |

---

## 2. Threat Model & Attack Surfaces

* **Threat Actors Evaluated:** Unauthenticated internet visitors, unverified registered users, verified students, cross-university accounts, malicious buyers/sellers, suspended/inactive users, automated credential-stuffing / scraping bots, attackers with stolen JWTs or XSS access, and concurrent race attackers.
* **Primary Attack Surfaces:**
  1. **REST API Endpoints (`/api/accounts/`, `/api/listings/`, `/api/requests/`, `/api/chat/`, `/api/notifications/`):** JSON payloads, authentication cookies (`refresh_token` with `SameSite=Lax`), file uploads, and filter/query parameters.
  2. **WebSocket Endpoint (`/ws/chat/<id>/`):** Initial HTTP Upgrade handshake (`Origin`, `?ticket=`), single-use ticket validation, message payload framing, and state changes across active connections.
  3. **Dependency & Supply Chain Surface:** Python (`venv`, `requirements.txt`) and Node/Vite (`package.json`, `package-lock.json`) runtime/dev packages.

---

## 3. Initial Baseline Posture

* **Baseline Commit:** `fb9e332`
* **Initial Backend Suite:** `87` existing tests (`check`: 0 issues; `makemigrations --check --dry-run`: clean).
* **Initial Frontend Audit (`npm audit`):** `10` vulnerabilities (`9` high, `1` critical).
* **Initial Gaps Observed During Code Inspection:** Missing login/signup/Google/conversation/listing/request rate limits; wildcard `ALLOWED_HOSTS` in local fallback; `BLACKLIST_AFTER_ROTATION` / `token_blacklist` inactive; missing origin checks on `SameSite=Lax` cookie refresh/logout & WebSocket ASGI upgrade; permissive `GoogleLoginView` claims & pre-activation UID binding; missing DB `Lower(email)` uniqueness; non-atomic cache ticket check/mark in WS middleware; missing `university.is_active` enforcement in `IsVerifiedStudent` & WS auth; incomplete legal hash/status matching; `ContactRevealLog.listing` cascade quota reset; `User`/`Listing` lock ordering inconsistency; client-supplied `listing_image` pass-through in chat conversation creation; missing HTTP security header & body-size middleware; missing `/health/` endpoints; and uncoordinated frontend 401 refresh bursts.

---

## 4. Classified Security Findings & Remediations

| ID | Severity | Area / File(s) | Preconditions & Impact | Fix Applied | Regression Test | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | **High** | `accounts/views.py` (`GoogleLoginView`), `accounts/firebase_admin.py` | Malformed/non-Google provider Firebase tokens, omitted `email_verified`, inactive account UID mutation, overwriting established `firebase_uid`, or SDK error leakage | Enforced `firebase.sign_in_provider == 'google.com'`, `email_verified is True`, inactive check before mutating `firebase_uid`, `403 firebase_uid_mismatch`, atomic creation, and sanitized error messages | `SecurityAuditHardeningTests.test_google_strict_claims_inactive_no_mutation_and_uid_conflict` | **Fixed & Verified** |
| **SEC-02** | **High** | `accounts/views.py`, `accounts/throttles.py`, `listings/views.py`, `campus_requests/views.py`, `chat/views.py` | Unauthenticated bots could brute-force `/api/accounts/login/`, `/signup/`, `/google/`, `/token/refresh/`, `/legal/accept/`, `/chat/ws-ticket/`, `/conversations/`, `/listings/`, `/requests/`, or spoof `X-Forwarded-For` | Added `TrustedIPRateThrottle` (honoring `TRUSTED_PROXY_IPS`), `LoginIPThrottle`, SHA-256 `LoginIdentifierThrottle`, `SignupIPThrottle`, `GoogleAuthIPThrottle`, `TokenRefreshIPThrottle`, `LegalAcceptRateThrottle`, `WsTicketThrottle`, `ConversationCreateThrottle`, `ListingCreateThrottle`, `RequestCreateThrottle` | `SecurityAuditHardeningTests.test_login_throttling_case_insensitive_duplicate_signup_and_mass_assignment` | **Fixed & Verified** |
| **SEC-03** | **High** | `config/asgi.py`, `chat/middleware.py`, `chat/consumers.py` | Cross-site WebSocket hijacking (CSWSH), TOCTOU replay of WS single-use tickets under concurrency, missing `university.is_active` check, or oversized WS payloads | Added `TrustedWebSocketOriginMiddleware` (closes `4003`), atomic `cache.add(f'ws_ticket_used_{nonce}', 1, timeout=65)`, `university__is_active=True` gate, and 16 KB WS frame cap | `SecurityWebSocketAndConcurrencyTests.test_ws_origin_rejection_and_atomic_concurrent_ticket_redemption` | **Fixed & Verified** |
| **SEC-04** | **High** | `config/settings.py`, `accounts/views.py` (`CustomTokenRefreshView`, `LogoutView`) | Rotated refresh tokens remained valid if `auth_version` did not bump; logout did not blacklist current refresh token; cookie endpoints lacked explicit `Origin`/`Referer` guard | Enabled `'rest_framework_simplejwt.token_blacklist'` + `BLACKLIST_AFTER_ROTATION=True`, added `_is_trusted_browser_origin` on cookie refresh/logout, blacklisted refresh tokens on logout | `SecurityAuditHardeningTests.test_refresh_rotation_blacklist_logout_revocation_and_origin_guard` | **Fixed & Verified** |
| **SEC-05** | **Medium** | `accounts/models.py`, `accounts/migrations/0007_user_unique_lower_account_email.py`, `accounts/serializers.py` | Case-variant signup (`User@Example.com` vs `user@example.com`) could create duplicate accounts or raise unhandled 500 `IntegrityError` | Added `UniqueConstraint(Lower('email'), name='unique_lower_account_email')`, `email__iexact` check, and atomic `IntegrityError` handling in `SignupSerializer` | `SecurityAuditHardeningTests.test_login_throttling_case_insensitive_duplicate_signup_and_mass_assignment` | **Fixed & Verified** |
| **SEC-06** | **Medium** | `accounts/permissions.py` (`IsVerifiedStudent`), `accounts/agreement_service.py` | Deactivating a `University` did not block `IsVerifiedStudent`; draft `UserAgreement` rows could satisfy `LEGAL_DOCUMENTS_APPROVED=True` if version string stayed `1.0` | Required `university__is_active=True` in `IsVerifiedStudent`; checked `document_content_hash` + `document_snapshot__publication_status` in `agreement_service.py` | `SecurityAuditHardeningTests.test_university_deactivation_and_legal_draft_to_approved_transition` | **Fixed & Verified** |
| **SEC-07** | **Medium** | `listings/models.py`, `listings/migrations/0005_alter_contactreveallog_listing.py`, `listings/contact_service.py`, `listings/serializers.py` | Deleting a listing cascaded `ContactRevealLog`, allowing quota reset; per-IP contact cap had a race window; inconsistent `Listing` vs `User` lock ordering risked deadlocks with profile mobile edits | Changed `ContactRevealLog.listing` to `SET_NULL`, enforced `VerificationQuotaLock('contact_ip:<ip>')`, standardized canonical `User -> Listing` lock ordering | `SecurityWebSocketAndConcurrencyTests.test_concurrent_ip_quota_and_deadlock_free_mobile_vs_contact_updates` | **Fixed & Verified** |
| **SEC-08** | **Medium** | `chat/serializers.py` (`ConversationCreateSerializer`) | Buyers could open chats against `SOLD`/`RENTED`/`INACTIVE` listings or inject untrusted third-party `listing_image` tracking URLs | Enforced `Listing.Status.ACTIVE` and `Request.Status.OPEN` on new conversations; derived `listing_image` strictly server-side from uploaded storage | `SecurityWebSocketAndConcurrencyTests.test_ws_origin_rejection_and_atomic_concurrent_ticket_redemption` | **Fixed & Verified** |
| **SEC-09** | **Medium** | `config/middleware.py`, `config/settings.py`, `config/health.py`, `config/urls.py`, `accounts/checks.py` | Missing global JSON body-size cap, missing defensive headers (`nosniff`, `Referrer-Policy`, `Permissions-Policy`), weak production host/cache checks, no health probes | Added `RequestSizeAndSecurityHeadersMiddleware` (`413 payload_too_large`), non-wildcard `ALLOWED_HOSTS` when `DEBUG=False`, Redis cache config option, `/health/live/`, `/health/ready/`, `check_security_launch_readiness`, `validate_production_configuration()` | `SecurityAuditHardeningTests.test_health_endpoints_body_size_cap_production_fail_fast_and_cleanup` | **Fixed & Verified** |
| **SEC-10** | **Low** | `accounts/management/commands/cleanup_security_logs.py` | Verification challenges, attempt logs, contact logs, and image upload logs lacked unified retention pruning | Added `cleanup_security_logs` (`--days`, `--dry-run`) covering all 5 security audit tables | `SecurityAuditHardeningTests.test_health_endpoints_body_size_cap_production_fail_fast_and_cleanup` | **Fixed & Verified** |
| **SEC-11** | **Low** | `frontend/src/api/{auth,listings,notifications,requests,chat}.js`, `AuthContext.jsx`, `Chat/index.jsx` | Concurrent 401 responses triggered uncoordinated duplicate `/token/refresh/` calls (racing with token rotation); `chat.js` lacked `401` retry & `legal_agreement_required` handling | Added single-flight `authAPI.refreshAccessToken()` promise deduplication across all API modules, cookie refresh recovery on init, and `legal_agreement_required` navigation in chat | Frontend `vite build` + `oxlint` passed | **Fixed & Verified** |
| **SEC-12** | **Low / Operational** | `frontend/package.json` / `package-lock.json` | Vulnerable transitive packages (`websocket-driver`, `vite`, `react-router-dom`, `re2js`, `source-map-js`) | Executed non-breaking `npm audit fix` (patched 6 advisories down to 4 remaining high transitive advisories in `@grpc/grpc-js` via `@firebase/firestore`, unused by Firebase Auth) | `vite build` + `oxlint` + `npm audit` | **Partially Mitigated (Monitor)** |

---

## 5. Additional Audit Notes & Residual Risks

* **JWT Access Storage in `localStorage`:** Short-lived access tokens remain in `localStorage` for SPA Bearer auth alongside HttpOnly `refresh_token` cookies. If any future XSS vulnerability were introduced, a short-lived access token could be stolen; strict React escaping, absence of `dangerouslySetInnerHTML`, `X-Content-Type-Options: nosniff`, and short access TTL mitigate exposure. Adding a strict nonce-based CSP at the reverse proxy is recommended at deployment.
* **Legacy JWT `auth_version` Fallback:** Existing tokens without an explicit `auth_version` claim still default cleanly during `VersionedJWTAuthentication` compatibility checks; rotate/flush sessions before tightening this policy in production.
* **Python Dependency Audit (`pip-audit`):** `pip check` reported `No broken requirements found.`; `pip-audit` is not installed in `backend/venv` and should be run in CI/CD prior to production release.
* **Runtime Media & Ephemeral Disk:** Local `MEDIA_ROOT` (`FileSystemStorage`) is excluded from Git and suitable for single-host development; switch `STORAGES['default']` to object storage (e.g., Cloudinary/S3) before multi-replica scaling.
* **Deployment Warnings Expected Locally:** Running `manage.py check --deploy` in local development (`DEBUG=True`, `LocMemCache`, unapproved draft legal copy) raises 11 expected warnings/errors (`accounts.E001`, `accounts.W001`–`W004`, `security.W004`, `W008`, `W009`, `W012`, `W016`, `W018`). All 11 must be resolved via production `.env` configuration before public launch.
* **Responsive Browser Testing:** No interactive Chrome DevTools session was executed during this hardening pass; responsive UI CSS was preserved unmodified, and frontend changes were verified via Vite production bundling and `oxlint`.

---

## 6. Verification Evidence

* **Full Django Test Suite (`python manage.py test --noinput -v 2`):** **94 / 94 passed**, `0` failures, `0` skipped (`479.701s`, elapsed script `489.835s`). Includes all `87` baseline tests plus `7` new tests in `SecurityAuditHardeningTests` (5) and `SecurityWebSocketAndConcurrencyTests` (2).
* **Django System & Migration Checks:**
  * `manage.py check`: `0` issues.
  * `manage.py makemigrations --check --dry-run`: `No changes detected`.
  * Applied new migrations: `accounts.0007_user_unique_lower_account_email`, `listings.0005_alter_contactreveallog_listing`, `token_blacklist.0001`–`0013`.
* **PostgreSQL Live Data Preservation:** Confirmed untouched across all 12 checked tables (`users: 2`, `listings: 3`, `wishlist: 1`, `requests: 1`, `conversations: 4`, `messages: 4`, `universities: 1`, `domains: 1`, `notifications: 0`, `pw_reset_logs: 2`, `legal_doc_versions: 2`, `user_agreements: 2`).
* **Frontend Build & Lint (`frontend`):**
  * `npm run build` (`vite v8.4.2`): Passed in `2.04s` (`dist/index.html 0.82 kB`, `index.css 134.86 kB`, `index.js 659.82 kB`).
  * `npm run lint` (`oxlint`): `0` errors, `1` pre-existing Fast Refresh warning (`src/context/AuthContext.jsx:138`).
* **Git & Secret Hygiene:** `backend/.env`, `backend/firebase-adminsdk.json`, and `backend/media/` verified ignored by `.gitignore`; history scans for committed `.env`, private keys, and Google API keys returned clean.
