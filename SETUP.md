# Sasta OLX — Setup Guide

This guide explains how to set up and run the Sasta OLX project locally after cloning the private GitHub repository.

---

## 1. Prerequisites

Install the following:

* Git
* Python 3.12+
* Node.js and npm
* PostgreSQL 18.x
* Access to the project's Firebase project

Verify the installations:

```powershell
git --version
python --version
node --version
npm --version
psql --version
```

---

# 2. Clone the Repository

The repository is private, so you must be added as a GitHub collaborator before cloning.

```powershell
git clone https://github.com/Jaydeep-Sarkar-10/idk.git
cd idk
```

Project structure:

```text
idk/
├── backend/
└── frontend/
```

---

# 3. Backend Setup

## 3.1 Go to the Backend

```powershell
cd backend
```

## 3.2 Create a Virtual Environment

```powershell
python -m venv venv
```

Activate it:

```powershell
.\venv\Scripts\Activate.ps1
```

If PowerShell does not allow activation, you can use the virtual environment's Python directly:

```powershell
.\venv\Scripts\python.exe manage.py runserver
```

---

## 3.3 Install Backend Dependencies

```powershell
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Or install manually:

```powershell
pip install django djangorestframework psycopg psycopg-binary django-cors-headers djangorestframework-simplejwt python-dotenv firebase-admin channels daphne channels_redis redis
```

---

# 4. PostgreSQL Setup

Make sure PostgreSQL is installed and running.

Create the project database:

```sql
CREATE DATABASE sasta_olx;
```

The backend uses:

```text
Database: sasta_olx
User: postgres
Host: localhost
Port: 5432
```

**Important:** Do not modify the `finwise_db` database. It belongs to another project.

---

# 5. Backend Environment Variables

Create:

```text
backend/.env
```

Use this structure:

```env
DB_NAME=sasta_olx
DB_USER=postgres
DB_PASSWORD=YOUR_LOCAL_POSTGRES_PASSWORD
DB_HOST=localhost
DB_PORT=5432

FIREBASE_SERVICE_ACCOUNT_PATH=firebase-adminsdk.json
```

Replace:

```text
YOUR_LOCAL_POSTGRES_PASSWORD
```

with the PostgreSQL password configured on your own computer.

### Important

Do **not** commit `.env` to GitHub.

The repository already ignores environment files.

---

# 6. Firebase Admin Credentials

Google authentication requires Firebase Admin SDK credentials on the Django backend.

You need the Firebase service-account JSON file from the project owner.

Place it here:

```text
backend/firebase-adminsdk.json
```

The structure should be:

```text
backend/
├── firebase-adminsdk.json
├── manage.py
├── accounts/
└── config/
```

The `.env` file should contain:

```env
FIREBASE_SERVICE_ACCOUNT_PATH=firebase-adminsdk.json
```

### ⚠️ Security

**Never commit or publicly share ****`firebase-adminsdk.json`****.**

It contains a private service-account credential and is intentionally ignored by Git.

---

# 7. Run Django Migrations

From the `backend` directory:

```powershell
python manage.py migrate
```

Then check the Django project:

```powershell
python manage.py check
```

You should see:

```text
System check identified no issues
```

---

# 8. Start the Django Backend

From:

```text
backend/
```

run:

```powershell
python manage.py runserver
```

The backend normally runs at:

```text
http://127.0.0.1:8000/
```

Keep this terminal running.

---

# 9. Frontend Setup

Open a **new terminal**.

From the project root:

```powershell
cd frontend
```

Install dependencies:

```powershell
npm install
```

---

# 10. Frontend Environment Variables

Create:

```text
frontend/.env
```

The Firebase web configuration should be provided by the project owner.

Use the following structure:

```env
VITE_FIREBASE_API_KEY=YOUR_VALUE
VITE_FIREBASE_AUTH_DOMAIN=YOUR_VALUE
VITE_FIREBASE_PROJECT_ID=YOUR_VALUE
VITE_FIREBASE_STORAGE_BUCKET=YOUR_VALUE
VITE_FIREBASE_MESSAGING_SENDER_ID=YOUR_VALUE
VITE_FIREBASE_APP_ID=YOUR_VALUE
VITE_FIREBASE_MEASUREMENT_ID=YOUR_VALUE
```

Do not commit `frontend/.env` to GitHub.

---

# 11. Start the React Frontend

From:

```text
frontend/
```

run:

```powershell
npm run dev
```

Vite will display the local URL, normally:

```text
http://localhost:5173/
```

---

# 12. Running the Full Project

You need two terminals.

### Terminal 1 — Django

```powershell
cd "path\to\idk\backend"
.\venv\Scripts\Activate.ps1
python manage.py runserver
```

### Terminal 2 — React

```powershell
cd "path\to\idk\frontend"
npm run dev
```

Then open the URL provided by Vite.

---

# 13. Authentication

Sasta OLX supports:

* Email/password signup
* Email/password login
* Google login
* Firebase Authentication
* Django server-side Firebase token verification
* Django JWT authentication
* Logout
* Protected API requests

The authentication flow is:

```text
Google
   ↓
Firebase Authentication
   ↓
React receives Firebase ID token
   ↓
Django verifies Firebase ID token
   ↓
Django finds/creates User
   ↓
Django issues JWT
   ↓
React is authenticated
```

Firebase is used for Google identity verification, while Django remains the application's main authentication/API system.

---

# 14. Testing Google Login

Before testing Google authentication, make sure:

* Firebase Google Sign-In is enabled.
* `frontend/.env` contains the Firebase configuration.
* `backend/firebase-adminsdk.json` exists.
* `backend/.env` contains the Firebase service-account path.
* Django is running.
* React is running.
* Your Google account is allowed by the Firebase project configuration.

Test Google login from both:

* Login page
* Signup page

---

# 15. Important Files Not Stored in Git

The following files are intentionally excluded from GitHub:

```text
backend/.env
frontend/.env
backend/firebase-adminsdk.json
backend/db.sqlite3
```

If these files are missing after cloning, that is expected.

Create/configure them locally.

**Do not add them manually with ****`git add -f`****.**

---

# 16. Check Git Before Committing

Run:

```powershell
git status
```

Review your changes:

```powershell
git diff
```

You can verify that sensitive files are ignored:

```powershell
git check-ignore -v backend/.env
git check-ignore -v frontend/.env
git check-ignore -v backend/firebase-adminsdk.json
git check-ignore -v backend/db.sqlite3
```

These files should be reported as ignored.

---

# 17. Team Git Workflow

Both developers should avoid making changes directly on `main`.

Create a feature branch:

```powershell
git checkout -b your-feature-name
```

For example:

```powershell
git checkout -b marketplace-listings
```

Make your changes, then:

```powershell
git status
git add .
git commit -m "Add marketplace listings"
git push -u origin marketplace-listings
```

Then create a Pull Request on GitHub.

After review, merge the Pull Request into `main`.

---

# 18. Starting New Work

Before starting a new feature:

```powershell
git checkout main
git pull origin main
```

Then create a new branch:

```powershell
git checkout -b new-feature-name
```

Example:

```powershell
git checkout -b product-details
```

---

# 19. Useful Git Commands

Check current branch:

```powershell
git branch
```

Check repository status:

```powershell
git status
```

Get the latest changes:

```powershell
git pull origin main
```

Create a new branch:

```powershell
git checkout -b feature-name
```

Switch branches:

```powershell
git checkout branch-name
```

Stage changes:

```powershell
git add .
```

Commit:

```powershell
git commit -m "Your commit message"
```

Push:

```powershell
git push
```

---

# 20. Troubleshooting

## PostgreSQL password error

If you see:

```text
password authentication failed for user "postgres"
```

check:

```text
backend/.env
```

Make sure:

```env
DB_NAME=sasta_olx
DB_USER=postgres
DB_PASSWORD=YOUR_LOCAL_POSTGRES_PASSWORD
DB_HOST=localhost
DB_PORT=5432
```

Also make sure PostgreSQL is running.

---

## Database does not exist

If Django says that `sasta_olx` does not exist:

```sql
CREATE DATABASE sasta_olx;
```

Then run:

```powershell
python manage.py migrate
```

---

## Firebase Admin error

Make sure this file exists:

```text
backend/firebase-adminsdk.json
```

And this is present in `backend/.env`:

```env
FIREBASE_SERVICE_ACCOUNT_PATH=firebase-adminsdk.json
```

Do not rename or edit the service-account JSON.

---

## Frontend cannot connect to backend

Make sure Django is running:

```powershell
python manage.py runserver
```

And React is running:

```powershell
npm run dev
```

Check the API configuration in:

```text
frontend/src/services/api.js
frontend/src/api/auth.js
```

---

# 21. New Developer Checklist

After cloning the repository:

* [ ] Get GitHub collaborator access
* [ ] Clone the repository
* [ ] Install Python
* [ ] Install Node.js
* [ ] Install PostgreSQL
* [ ] Create `sasta_olx` database
* [ ] Create Python virtual environment
* [ ] Install backend dependencies
* [ ] Create `backend/.env`
* [ ] Get `firebase-adminsdk.json` securely
* [ ] Run Django migrations
* [ ] Run Django system check
* [ ] Create `frontend/.env`
* [ ] Run `npm install`
* [ ] Start Django (`python manage.py runserver`)
* [ ] Start React (`npm run dev`)
* [ ] Test email/password authentication
* [ ] Test Google authentication
* [ ] Test real-time private messaging between two accounts

---

# 22. Security Rules

Never commit or publicly share:

* PostgreSQL passwords
* Firebase Admin service-account JSON/private keys
* `.env` files containing secrets
* Server-side API secrets

If a secret is accidentally committed to GitHub, treat it as compromised and rotate/revoke it immediately.

---

# 23. Real-Time Private Messaging & Django Channels Setup

Sasta OLX includes a fully functional, secure, real-time one-to-one private messaging system between registered students using Django Channels and WebSockets.

### 23.1 Real-Time Architecture Overview

* **Protocols**: REST API for conversations and message history; WebSockets (`/ws/chat/{conversation_id}/`) for real-time messaging.
* **Authentication**: Short-lived, single-use WebSocket tickets generated via authenticated REST endpoint (`POST /api/chat/ws-ticket/`). Avoids exposing raw JWT tokens in WebSocket URLs or access logs.
* **Persistence**: Every message is permanently recorded in PostgreSQL with foreign keys and database indexes.
* **Authorization**: Both REST endpoints and WebSocket connections strictly enforce conversation participation (`buyer_id == user.id or seller_id == user.id`). Unauthorized connections are rejected before acceptance.

### 23.2 Running the Application

Because Django Channels uses Daphne as the ASGI server (configured in `INSTALLED_APPS`), `python manage.py runserver` automatically starts Daphne and serves both HTTP and WebSocket traffic:

```powershell
cd backend
.\venv\Scripts\python.exe manage.py runserver
```

Frontend:
```powershell
cd frontend
npm run dev
```

### 23.3 Channel Layer Configuration (InMemory vs Redis)

By default for local development, Sasta OLX uses Django Channels `InMemoryChannelLayer`, which requires **no external dependencies or Redis service**:

```env
# backend/.env (Default for local development)
CHANNEL_LAYER_BACKEND=memory
```

> **Important**: The in-memory channel layer runs inside a single process and is not suitable for multi-worker production deployments.

#### Optional: Production Redis Configuration

When deploying to a multi-worker production cluster:

1. Install and start Redis (e.g. via Docker or host service):
   ```bash
   docker run -d -p 6379:6379 redis:alpine
   ```
2. Configure `backend/.env`:
   ```env
   CHANNEL_LAYER_BACKEND=redis
   REDIS_URL=redis://localhost:6379/0
   ```
   Sasta OLX will automatically connect via `channels_redis`.

### 23.4 Frontend Environment Variables

Configure `frontend/.env` (optional, defaults to localhost):

```env
VITE_API_BASE_URL=http://localhost:8000
VITE_WS_BASE_URL=ws://localhost:8000
```

### 23.5 How to Test Real-Time Messaging with Two Accounts

1. Open your browser and navigate to `http://localhost:5173`.
2. Register Account 1:
   - Email: `student1@college.edu`
   - Username: `StudentOne`
   - Mobile: `9876543210`
   - Password: `Password123!`
3. Note Student 1's ID (visible in `/profile` or database, e.g., ID `1`).
4. Open an **Incognito / Private Window** (or a different browser like Edge/Firefox) and navigate to `http://localhost:5173`.
5. Register Account 2:
   - Email: `student2@college.edu`
   - Username: `StudentTwo`
   - Mobile: `9876543211`
   - Password: `Password123!`
6. Navigate to **Chat** (`/chat`):
   - In Account 2's chat window, click **New Chat** (+ icon in the sidebar).
   - Enter Student 1's user ID (`1`) and click **Start Chat**.
7. The conversation appears immediately for both students!
8. Type a message in Student 2's window and press `Enter`.
9. The message arrives in real-time in Student 1's window over the WebSocket connection without refreshing the page!

---

# 24. Gmail SMTP Email Configuration

Sasta OLX uses Django's `MAILERS` configuration (`django.core.mail.backends.smtp.EmailBackend`) to deliver transactional emails over Gmail SMTP as the foundation for Chandigarh University student email verification.

### 24.1 Creating a Dedicated Gmail Account & Enabling 2-Step Verification

1. Create or choose a dedicated Gmail account for the project (do not use a personal inbox).
2. Open your Google Account **Security** settings (`https://myaccount.google.com/security`).
3. Turn on **2-Step Verification** (Google App Passwords cannot be created without 2-Step Verification enabled).

### 24.2 Generating a Google App Password

1. In your Google Account **Security** settings, open **App passwords** (under *How you sign in to Google* -> *2-Step Verification*).
2. Enter an application name such as `Sasta OLX Django` and click **Create**.
3. Copy the generated 16-character App Password (spaces are optional; store it without spaces in `.env`).
4. **Never** commit the App Password or paste it into source files, logs, or screenshots.

### 24.3 Required Environment Variables (`backend/.env`)

Add your project Gmail address and 16-character App Password to `backend/.env`:

```env
EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USE_TLS=True
EMAIL_HOST_USER=your_project_gmail@gmail.com
EMAIL_HOST_PASSWORD=your_16_char_app_password
EMAIL_TIMEOUT=10
```

> **Local Console Mode (Optional):** To log emails to the Django console instead of sending real emails during offline local development, set `EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend`. Automated Django tests automatically use Django's in-memory `locmem` outbox and never send real emails.

### 24.4 Testing SMTP Delivery with `sendtestemail`

From the `backend/` directory, run:

```powershell
.\venv\Scripts\python.exe manage.py sendtestemail YOUR_STUDENT_EMAIL@cuchd.in
```

Replace `YOUR_STUDENT_EMAIL@cuchd.in` with your actual Chandigarh University email address, then check your inbox (and Junk/Spam folder) to confirm:
- Successful SMTP authentication and TLS handshake with `smtp.gmail.com:587`.
- Successful email submission with sender display name `Sasta OLX`.
- Acceptance by the `@cuchd.in` mail server.

### 24.5 Common SMTP Errors & Troubleshooting

* **`535 5.7.8 Username and Password not accepted`**: Confirm `EMAIL_HOST_USER` is the full Gmail address, 2-Step Verification is enabled, and `EMAIL_HOST_PASSWORD` is the 16-character App Password (not your normal Gmail login password).
* **`530 5.7.0 Authentication Required`**: `EMAIL_HOST_USER` or `EMAIL_HOST_PASSWORD` is empty in `backend/.env`.
* **`TimeoutError` / Connection timed out**: Port `587` outbound traffic may be blocked by a campus/corporate firewall or VPN; check network connectivity or firewall rules.
* **Email lands in Spam or is rejected by `@cuchd.in`**: Verify `DEFAULT_FROM_EMAIL` matches the authenticated `EMAIL_HOST_USER`, check the Spam/Junk folder, and avoid sending repeated test bursts.

### 24.6 Gmail Sending Limitations & Security Precautions

* Standard Gmail accounts have strict daily sending quotas (typically ~500 emails/day for standard `@gmail.com` accounts) and temporary lockouts on burst traffic or repeated failed logins.
* Do not configure automatic retry loops on failed deliveries.
* Never commit `backend/.env` or `backend/firebase-adminsdk.json` to Git; verify with `git status` before committing.

---

# 25. University Student Email Verification System

Sasta OLX enforces verified student status before allowing users to create/edit marketplace listings, create/edit Campus Requests, or participate in real-time chat. Public browsing remains accessible without forcing authentication or exposing any user's university email.

### 25.1 Architecture & Database Models

* **`University`** (`accounts.University`): Stores `name`, `slug`, `city`, `state`, `is_active`, and timestamps. Seeded idempotently with **Chandigarh University** (`slug='chandigarh-university'`, `Mohali`, `Punjab`).
* **`UniversityEmailDomain`** (`accounts.UniversityEmailDomain`): Links normalized lowercase email domains (e.g., `cuchd.in`) to a `University` with a case-insensitive unique constraint on `Lower('domain')`.
* **`User` extensions** (`accounts.User`): Adds `university` (nullable FK), `university_email` (nullable, case-insensitively unique), `is_student_verified` (boolean, default `False`), and `student_verified_at` (nullable timestamp), guarded by a PostgreSQL check constraint ensuring verified users always have a linked `university`, `university_email`, and timestamp.
* **`StudentVerificationChallenge`** (`accounts.StudentVerificationChallenge`): Stores PBKDF2-hashed 6-digit OTPs bound to `user.pk:email:otp`, expiration (`expires_at`), attempt counter (`attempts <= max_attempts`), consumption/invalidation timestamps, delivery status (`PENDING`/`SENT`/`FAILED`), and `request_ip`.
* **`VerificationQuotaLock` & `VerificationAttemptLog`**: PostgreSQL row-level locking and rolling-window attempt logs ensuring multi-process rate-limit consistency without holding DB locks during Gmail SMTP network I/O.

### 25.2 OTP Security Lifecycle & Rate Limits

1. Only active universities and active exact email domains are accepted (no subdomain bypasses).
2. Signup, password login, and Firebase Google login **never** auto-verify a user—even when signing up with an `@cuchd.in` address.
3. Resending issues a fresh OTP and invalidates any previous active challenge for that user.
4. Verification increments and commits failed attempt counts atomically (`max 5` attempts per challenge) and enforces single-use consumption + cross-user isolation.
5. **Default PostgreSQL Rolling-Window Limits** (configurable in `backend/.env`):
   * `STUDENT_OTP_EXPIRY_SECONDS=300` (5 minutes)
   * `STUDENT_OTP_RESEND_COOLDOWN_SECONDS=60` (60 seconds between sends; returns HTTP `429` + `Retry-After`)
   * `STUDENT_OTP_MAX_ATTEMPTS=5`
   * `STUDENT_OTP_MAX_PER_EMAIL_24H=5`
   * `STUDENT_OTP_MAX_PER_USER_24H=5`
   * `STUDENT_OTP_MAX_PER_IP_24H=20`
   * `STUDENT_OTP_MAX_GLOBAL_24H=350` (protects Gmail SMTP daily sender quota)
   * `STUDENT_OTP_VERIFY_THROTTLE_WINDOW_SECONDS=900` (15-minute window: max `15`/user, `30`/IP)
   * `TRUST_X_FORWARDED_FOR=False` (set `True` only behind a trusted reverse proxy)

### 25.3 Student Verification API Endpoints

* `GET /api/accounts/universities/` — List active universities and their allowed email domains.
* `POST /api/accounts/student/send-otp/` — Authenticated endpoint taking `{university_id, university_email}` to validate domain/uniqueness, enforce cooldown & rate limits, and dispatch the branded email via Gmail SMTP.
* `POST /api/accounts/student/verify-otp/` — Authenticated endpoint taking `{university_email, otp}` to verify the 6-digit code and mark the user verified.
* `GET /api/accounts/student/status/` — Authenticated endpoint returning verification state and non-sensitive active challenge countdown metadata (never exposes `otp` or `otp_hash`).

### 25.4 Feature Access & WebSocket Enforcement

* **`IsVerifiedStudent` DRF Permission**: Re-checks `is_active=True` and `is_student_verified=True` directly from PostgreSQL and returns HTTP `403` with `code="student_verification_required"`.
* **Protected Backend Actions**: Creating or editing Listings (`POST`/`PATCH`/`PUT`), creating or editing Campus Requests (`POST`/`PATCH`/`PUT`), all Chat REST endpoints (including `POST /api/chat/ws-ticket/`), and initiating conversations with unverified counterparties.
* **Owner Safety Preserved**: Unverified owners retain read access to `my-listings` / `my-requests` and `DELETE` access on items they already own.
* **WebSocket Enforcement**: `TicketAuthMiddleware`, `ChatConsumer.connect`, and `ChatConsumer.receive_json` verify active student status from PostgreSQL; revoking verification immediately blocks new connections and closes active chat sockets with WebSocket close code `4003`.

### 25.5 Admin Management & Expanding to Additional Universities

* Open Django Admin (`/admin/`) to manage `Universities`, inline `UniversityEmailDomains`, and read-only `StudentVerificationChallenges` (`otp_hash` is excluded and hidden).
* To revoke a student's verified status safely, select the user(s) in **Users** and run the **`Revoke student university verification for selected users`** admin action.
* To onboard a new Indian university without code changes or redeployment, create a new `University` record (`is_active=True`) and add its official domain(s) under `UniversityEmailDomain` (`is_active=True`).

### 25.6 Manual End-to-End Verification Guide

1. Sign up or log in with a regular `@gmail.com` or Google account; confirm `/profile` shows **Verification Required**.
2. Click **Create Listing** (`/sell`), **Chat** (`/chat`), or **Post Request** on `/requests` and verify automatic redirection to `/verify-student?next=...`.
3. Select **Chandigarh University**, test an invalid domain (e.g., `@gmail.com`) to confirm rejection, then enter your `@cuchd.in` email and send the OTP.
4. Check your `@cuchd.in` Outlook inbox (or Junk/Spam), enter the 6-digit code in the verification form, and confirm verification + automatic return to your requested feature.

---

# 26. Secure Seller Phone Number Visibility

Sasta OLX supports voluntary, listing-specific direct phone contact alongside the existing in-app chat system, strictly restricted to eligible verified students from the same university.

### 26.1 Architecture & Listing Consent Model

* **Consent Field (`listings.Listing.show_phone_number`)**: `BooleanField(default=False)` — phone sharing is private by default on all existing and new (`SELL` and `RENT`) listings. Mobile numbers are never duplicated on `Listing`; they are always read dynamically from the seller's `accounts.User` record.
* **Serializer Indicator**: Public and authenticated listing responses expose `phone_contact_available` (`boolean`) and `seller_university` (`string | null`), while `show_phone_number` is visible only to the listing owner. Actual mobile numbers are **never** exposed in marketplace listings, Product Details GET responses, Campus Requests, or chat payloads.
* **Automatic Consent Revocation**: Changing or removing `User.mobile_number` atomically disables `show_phone_number=False` on all of that seller's listings inside a database transaction (`select_for_update`), requiring fresh seller consent before sharing the new number. Unrelated profile updates preserve consent, and ordinary phone changes do not invalidate `is_student_verified`.

### 26.2 Dedicated Contact Reveal Endpoint

* **`POST /api/listings/<listing_id>/contact/`** (`ListingContactView` + `listings/contact_service.py`):
  * Returns `{"mobile_number": "<10-digit mobile>"}` with HTTP `Cache-Control: private, no-store` and `Pragma: no-cache` headers so neither browsers nor proxies cache personal contact data.
  * **14 Mandatory Server-Side Checks**: Enforces authentication (`401`), active buyer, buyer university verification (`403 student_verification_required`), active buyer university, listing existence (`404`), `ACTIVE` listing status, active seller, seller university verification, active seller university, **same-university match** (using `University` IDs rather than hardcoded university assumptions), explicit `show_phone_number=True` consent, valid normalized seller mobile number, non-owner check, and rate-limit quotas (`403 contact_not_available` or `429 contact_rate_limit_exceeded`).
  * **Owner Privacy Preservation**: Unverified owners retain `PATCH` access strictly limited to disabling `show_phone_number: false` (plus `DELETE`), without allowing re-enabling or unrelated listing edits.

### 26.3 PostgreSQL Multi-Process Rate Limiting & Audit Logging

* **Independent Rate Limits** (configurable in `backend/.env`):
  * `CONTACT_REVEAL_MAX_PER_MINUTE=5` (per authenticated user per 60s)
  * `CONTACT_REVEAL_MAX_PER_DAY=20` (per user per rolling 24h)
  * `CONTACT_REVEAL_MAX_DISTINCT_SELLERS_DAY=10` (distinct sellers revealed per user per rolling 24h; repeated views of the same seller do not consume extra distinct-seller quota)
  * `CONTACT_REVEAL_MAX_PER_IP_DAY=60` (generous per-IP abuse protection accounting for shared campus Wi-Fi/NAT; does not trust spoofed `X-Forwarded-For` unless `TRUST_X_FORWARDED_FOR=True`)
* **Concurrency & Accounting**: Uses row-level PostgreSQL `SELECT ... FOR UPDATE` locking on buyer/seller `User` and `Listing` rows across all worker processes. Unsuccessful and repeated requests are counted toward abuse limits via `ContactAttemptLog`.
* **Minimal Audit Trail & Retention (`ContactRevealLog`)**: Records `(viewer, seller, listing, created_at)` for authorized disclosures—never storing the mobile number or university emails, never exposing audit records via public APIs, and restricting Django Admin to read-only inspection. Use `listings.contact_service.cleanup_old_contact_logs()` (default `CONTACT_REVEAL_RETENTION_DAYS=90`) to purge expired logs.

### 26.4 Multi-University & Future Campus Requests Expansion

* `reveal_listing_phone` enforces same-university checks dynamically through `user.university_id == seller.university_id`. Adding new Indian universities works without code changes via Django Admin, though future nationwide multi-campus rollouts should also add campus-level isolation to listings, Campus Requests, and conversations.
* **Campus Requests Scope**: Campus Requests intentionally continue using **Contact Student** + in-app chat; the `contact_service` pattern can be extended to `campus_requests.Request` later if requester phone sharing is desired.

### 26.5 Manual End-to-End Test Guide

1. Sign in with verified Student A (`@cuchd.in`) and verify a 10-digit mobile number exists in `/profile`.
2. Create a listing on `/sell` leaving **Allow direct phone contact** disabled.
3. Sign in as verified Student B (distinct `@cuchd.in` account), open the listing, and confirm only **Chat with Seller** appears and `POST /api/listings/<id>/contact/` returns `403 contact_not_available`.
4. As Student A, enable phone contact in the owner Contact Preferences card on the Product Details page.
5. As Student B, refresh Product Details, click **Show Phone Number**, verify the revealed number, **Copy Number**, **Call Seller** (`tel:+91...`), **Hide Number**, and confirm **Chat with Seller** still works.
6. As Student A, disable phone contact (and test changing the mobile number in `/profile`), confirming existing consent is revoked and subsequent reveal attempts return `403 contact_not_available`.

---

# 27. Product Image Upload (Single Photo per Listing)

Sasta OLX supports **one optional photograph per listing** (both `SELL` and `RENT`) with zero external infrastructure cost during development, strict server-side Pillow processing, WebP compression, and clean storage-abstraction lifecycle management.

### 27.1 Dependencies & Local Media Storage

* **Pillow**: Added `Pillow>=11.0.0` to `backend/requirements.txt` and installed in `backend/venv`.
* **Local Media Settings (`backend/config/settings.py`)**:
  * `MEDIA_URL = "/media/"`, `MEDIA_ROOT = BASE_DIR / "media"` (explicitly configured via Django `STORAGES["default"] = FileSystemStorage` — never uses raw OS file paths so future cloud storage backends drop in seamlessly).
  * Development media serving (`static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)`) is enabled **only** when `DEBUG=True` in `backend/config/urls.py`.
  * `backend/media/` is ignored in `.gitignore` and never committed to Git.

### 27.2 Single-Image Rules, Validation & Compression (`backend/listings/image_service.py`)

* **Maximum Count**: Strictly **0 or 1** `ImageField` (`Listing.image`) using backend-generated UUID WebP paths (`listings/<uuid>.webp`)—never multiple images or `ListingImage` tables.
* **Supported Formats**: `JPG`, `JPEG`, `PNG`, and `WebP` (validated on decoded pixels via Pillow—never by extension or MIME header alone). SVG, GIF, animated WebP/APNG, PDFs, executables, empty files, corrupted bytes, disguised extensions, and multi-file requests are rejected with HTTP `400`.
* **Size & Bomb Limits**: Max original upload `5 MB` (`LISTING_IMAGE_MAX_BYTES`), max decoded pixel count `25,000,000` (`LISTING_IMAGE_MAX_PIXELS`), and server request caps (`DATA_UPLOAD_MAX_MEMORY_SIZE`, `FILE_UPLOAD_MAX_MEMORY_SIZE`).
* **Processing & Compression**: Corrects EXIF orientation (`ImageOps.exif_transpose`), strips all EXIF/GPS/ICC/XMP metadata, converts cleanly to `RGB`/`RGBA`, scales proportionally up to `1200x1200` without upscaling smaller images, and encodes to WebP starting at quality `80` under a configurable compressed ceiling (`LISTING_IMAGE_MAX_OUTPUT_BYTES = 500 KB`).

### 27.3 API Contracts, Permissions & Lifecycle Cleanup

* **Create (`POST /api/listings/`)**: Accepts `multipart/form-data` (when attaching `image`) or JSON (when omitting `image`), returning `image_url` (`string | null`) built from the active request & storage backend.
* **Replace / Remove (`PATCH /api/listings/<id>/` & `DELETE /api/listings/<id>/image/`)**:
  * Omitting `image` on an ordinary `PATCH` (e.g. price or consent update) preserves the existing photograph.
  * Uploading a new `image` replaces the existing file inside `transaction.atomic()` + row-level `Listing` lock and deletes the old file **after commit** (`transaction.on_commit`). Failed uploads or DB errors clean up any temporary write and keep the prior image intact.
  * Passing `remove_image=true` (`image=null`) or calling `DELETE /api/listings/<id>/image/` removes the image cleanly. Unverified owners retain permission to remove their own photograph for safety without unlocking unrelated edits.
  * Deleting a listing deletes its stored image after commit.
* **Rate Limiting**: Upload/replacement attempts are limited independently via `ImageUploadAttemptLog` (`10/hour`, `30/24h`), never touching OTP or contact reveal quotas, and never throttling image-free listing updates.
* **Orphan Reconciliation**: Storage deletion checks `Listing.objects.filter(image=...)` before deleting files; any stray orphaned files in `MEDIA_ROOT/listings/` left by sudden process crashes can be reconciled periodically against active `Listing.objects.values_list('image', flat=True)` paths.

### 27.4 Production Hosting & Future Cloud Storage Migration

* Django's `DEBUG` static/media serving is for local development only and **must not** be used in production. Ephemeral cloud containers (Render/Heroku free dynos, serverless platforms) lose local `media/` files on restarts or redeploys.
* When deploying to production, configure a persistent volume or swap `STORAGES["default"]` to an S3/R2/Supabase/Cloudinary `django-storages` backend, migrate existing files from `MEDIA_ROOT/listings/` preserving relative `listings/<uuid>.webp` keys, and no `Listing` model or frontend API contract changes are required.
* *Note*: Local media URLs are direct public development URLs; publicly fetched images may remain cached by a viewer's browser even after seller removal.

### 27.5 Manual End-to-End Test Guide

1. Sign in as a verified student, open `/sell`, complete Steps 1–2, test selecting multiple photos via drag-and-drop to confirm rejection, then select one JPG/PNG/WebP photo (`1/1`), test Replace/Remove, and publish.
2. Verify the listing photo renders cleanly on Marketplace cards and Product Details (including click-to-enlarge), preserves aspect ratio, and falls back gracefully on no-photo listings.
3. Verify another student cannot replace/delete the photo, test owner **Replace Photo** and **Remove Photo** on Product Details, delete a test listing to confirm `backend/media/listings/` cleanup, and verify phone contact, real-time chat, and mobile layout.

---

# 28. My Listings Dashboard & Complete Edit Listing Functionality

Sasta OLX provides a dedicated **Seller Workspace** at `/my-listings` and a full editing page at `/my-listings/:id/edit`, reusing existing `listings` REST endpoints without additional database tables or migrations.

### 28.1 Frontend Routes & Reused Endpoints

* **`/my-listings`** (`ProtectedRoute`): Displays live summary metrics (**Total**, **Active**, **Sold**, **Rented**, **Inactive** across all personal listings), search by title/description/category, status/type filters, sorting (newest, oldest, recently updated, price low/high), owner status controls, edit navigation, and accessible delete confirmation modal.
* **`/my-listings/:id/edit`** (`ProtectedRoute`): Prepopulates title, category, description, selling price (`SELL`) or daily rental rate + security deposit (`RENT`), single photograph, and phone-sharing preference (`show_phone_number`). Listing type remains read-only after creation.
* **Reused Backend APIs**:
  * `GET /api/listings/my-listings/`
  * `GET /api/listings/<id>/`
  * `PATCH /api/listings/<id>/` (JSON or `multipart/form-data` with optional replacement image or `remove_image=true`)
  * `DELETE /api/listings/<id>/`
  * `DELETE /api/listings/<id>/image/`

### 28.2 Supported Status Transitions & Compatibility

* **`SELL` Listings**: `ACTIVE` <-> `SOLD`, `ACTIVE` <-> `INACTIVE`, `SOLD` -> `INACTIVE`.
* **`RENT` Listings**: `ACTIVE` <-> `RENTED`, `ACTIVE` <-> `INACTIVE`, `RENTED` -> `INACTIVE`.
* Enforced cleanly in both `Listing.clean()` and `ListingSerializer.validate()` (`SELL` cannot be `RENTED`; `RENT` cannot be `SOLD`). Status updates control marketplace visibility only (not verified sales or payments) and preserve all existing chat conversations.

### 28.3 Authorization, Photo & Privacy Controls

* Only verified owners can edit listing details, prices, availability statuses, or replace/upload photos.
* Unverified owners can view `/my-listings`, disable `show_phone_number` (`false`), remove existing photos, and delete listings they own without unlocking unrelated edits.
* Omitting `image` on ordinary edits leaves the existing product photograph intact; replacing or removing deletes the old stored file cleanly after transaction commit.
* Phone sharing remains voluntary, shows a clear notice that mobile numbers are not independently verified, and preserves automatic consent revocation if the profile mobile number is updated.

### 28.4 Known Limitations & Manual Verification

* Personal dashboard filtering and sorting are currently client-side over `GET /api/listings/my-listings/` (compatible with future server-side pagination).
* `ListingSerializer` keeps backend `listing_type` update compatibility for legacy API callers while keeping the edit UI read-only.
* **Manual Check**: Log in as a verified student, open **My Listings** from the Navbar or Profile, inspect the 5 live stats, filter/sort, edit a `SELL` and `RENT` listing (title, price/deposit, replacement/removal of photo, phone-sharing toggle), test `SOLD`/`RENTED`/`INACTIVE` transitions and Marketplace visibility, verify chat history preservation, delete a test listing via the modal, confirm non-owner API rejection, and test responsive mobile layout (`360px`–`1920px`).

---

# 29. Wishlist and Saved Listings System

Sasta OLX supports persistent, PostgreSQL-backed **Wishlist & Saved Listings** across Marketplace, Rentals (`/marketplace?cat=RENT`), Product Details, Desktop/Mobile Navbar, Profile, and a dedicated `/wishlist` collection page.

### 29.1 Database Model & Migration

* **`listings.Wishlist`** (`listings/migrations/0004_wishlist.py`): Links `user` (`CASCADE`) and `listing` (`CASCADE`) with `created_at`, unique constraint `unique_user_wishlist_listing` on `(user, listing)`, and index `(user, -created_at)`.
* **No Duplicated Data**: Does not duplicate titles, prices, images, or seller details; reflects live `Listing` changes dynamically and deletes automatically when the user or listing is deleted (removing from Wishlist never deletes the listing).

### 29.2 Wishlist API Endpoints & Configuration

* `GET /api/listings/wishlist/` — Returns `{"count": N, "results": [...]}` ordered by `(-created_at, -id)` using `select_related('listing', 'listing__seller')` (no N+1 queries).
* `GET /api/listings/wishlist/ids/` — Lightweight IDs/count endpoint (`{"count": N, "listing_ids": [...]}`) used by `WishlistContext` to synchronize heart icons across pages.
* `POST /api/listings/wishlist/<listing_id>/` — Idempotently saves an `ACTIVE`, non-owned listing (`201` created, `200` already saved even when at the configured limit). Locked at PostgreSQL `User` row level (`transaction.atomic` + `select_for_update`) to enforce `WISHLIST_MAX_ITEMS=200` cleanly under concurrent requests.
* `DELETE /api/listings/wishlist/<listing_id>/` — Idempotently removes a Wishlist entry (`204 No Content`), even if the listing is sold, rented, inactive, or over limit.
* **Environment Configuration** (`backend/.env` / `backend/.env.example`):
  * `WISHLIST_MAX_ITEMS=200`
  * `WISHLIST_THROTTLE_RATE=60/min` (scoped `UserRateThrottle`, independent of OTP email, image upload, and phone contact quotas)

### 29.3 Authorization, Availability & Privacy Rules

* **Authentication**: Requires an authenticated, active user account (`IsAuthenticated` + `IsActiveAuthenticatedUser`). **Does not** require university email verification (`IsVerifiedStudent`), allowing both verified and unverified signed-in students to save items while blocking guests (`401`) and inactive accounts (`403`).
* **Ownership & Privacy**: Always derived from `request.user`. Users cannot view/modify another user's Wishlist or save their own listings (`400 cannot_save_own_listing`). Never exposes seller phone numbers, university emails, or private descriptions.
* **Unavailable Items**: `SOLD` and `RENTED` items stay in the Wishlist with their status badge while hiding prices and photos (`is_available=False`); `INACTIVE` or suspended-seller listings hide title, category, price, and photo (`"Unavailable Listing"`) so Wishlist cannot bypass listing visibility restrictions.

### 29.4 Shared Frontend State, Integration & Manual Testing

* **`WishlistContext` (`frontend/src/context/WishlistContext.jsx`)**: Loads saved IDs after login, clears immediately on logout/account switch, guards against stale out-of-order responses, and prevents duplicate per-item mutations.
* **Manual Test**: Browse Marketplace as guest (heart click redirects to `/login` cleanly), log in, save a `SELL` and `RENT` listing, check Navbar count badge & `/wishlist`, test persistence across refresh & re-login, isolate across accounts, verify seller self-save blocked, test seller price/status (`SOLD`/`RENTED`/`INACTIVE`/reactivate/delete) live updates, and verify responsive layout (`360px`–`1920px`).

---

# 30. Marketplace Pagination & Performance Optimization

Sasta OLX uses bounded server-side page-number pagination on the public Marketplace and Rentals feed (`GET /api/listings/`) so browsing retrieves only the requested slice instead of dumping all active listings at once.

### 30.1 Pagination Class & Configuration

* **`ListingPagination` (`listings/views.py`)**: Subclasses DRF `PageNumberPagination` (reusing the pattern established by `RequestPagination`), scoped exclusively to `ListingListCreateView`. Global DRF pagination remains disabled so `MyListingsView`, `WishlistListView`, `WishlistIdsView`, and Chat formats remain unchanged.
* **Page Size Bounds**:
  * **Default `page_size`**: `12`
  * **Minimum accepted `page_size`**: `1` (values `< 1` or non-integer values return HTTP `400 Bad Request`)
  * **Maximum `page_size`**: `50` (values `> 50` are clamped cleanly to `50`; cannot be bypassed)
  * **Invalid / Out-of-Range `page`**: Returns HTTP `404` (`{"detail": "Invalid page."}`); never produces HTTP `500`.

### 30.2 Paginated API Response & Query Parameters

* **Endpoint**: `GET /api/listings/` (`AllowAny`; `POST /api/listings/` creation behavior unchanged)
* **Supported Parameters**: `page`, `page_size`, `category` (`ALL` omitted), `listing_type` / `type` (`SELL`, `RENT`, `ALL`), `search` / `q`, `min_price`, `max_price`, `sort` (`newest`, `lowest_price`, `highest_price`).
* **Price Validation**: Rejects negative prices, malformed strings, non-finite Decimals (`NaN`, `Infinity`, `-Infinity`), and `min_price > max_price` with HTTP `400`.
* **Execution Order**: Active & active-seller eligibility (`status=ACTIVE`, `seller__is_active=True`) -> search -> category & type -> price filters -> deterministic sort (`-created_at, -id`, `effective_price, -created_at, -id`, or `-effective_price, -created_at, -id`) -> pagination -> serialization.
* **Response Structure**:
  ```json
  {
    "count": 240,
    "next": "https://api.example.com/api/listings/?page=2",
    "previous": null,
    "results": []
  }
  ```
* **Database Optimization**: Uses existing indexes (`(status, -created_at)`, `(category, status)`, `(listing_type, status)`, `(seller, -created_at)`) and `select_related('seller', 'seller__university')`, keeping SQL work at `2` bounded queries (`COUNT` + sliced `SELECT`) regardless of `page_size`.

### 30.3 Frontend Pagination, URL Sync & Performance

* **API Client & Service (`frontend/src/api/listings.js`, `frontend/src/services/api.js`)**: `listingsAPI.getListings(params, { signal })` and `api.getProducts(params, { signal })` preserve pagination metadata `{ count, next, previous, results }` and propagate `AbortSignal` cancellations cleanly without masking intentional aborts as network errors.
* **URL State & Debounce (`frontend/src/pages/Marketplace/index.jsx`)**: Synchronizes `page`, `cat`, `type`, `search`, `min_price`, `max_price`, and `sort` with React Router `useSearchParams`. Typed filters (`search`, `min_price`, `max_price`) debounce `300ms` with `{ replace: true }` (no history spam), and every filter/sort/reset change resets `page` to `1`. Page transitions push browser history and smoothly scroll back to the results header (respecting `prefers-reduced-motion`).
* **Pagination UI (`frontend/src/components/Pagination.jsx`)**: Reusable accessible component (`aria-current="page"`, bounded sliding window with ellipsis, mobile compact mode, hidden when `totalPages <= 1`, styled with the Forest Green & Champagne palette).
* **Race Condition, Error & Out-of-Range Recovery**: Cancels superseded requests via `AbortController` and request-sequence checks; distinguishes API failures (shows `Try Again` retry button) from empty results; automatically recovers from stale out-of-range page URLs (`404`) once without infinite retry loops.
* **Wishlist, Rentals & Images**: `WishlistContext` keeps hearts synchronized across all pages without per-card API calls; `/marketplace?cat=RENT` and `?type=RENT` share rental-only pagination; images use `loading="lazy"` and `decoding="async"` only for rendered cards.

### 30.4 Known Limitations & Manual E2E Checklist

* **Limitations**: Uses offset `PageNumberPagination`; concurrent inserts/deletes between page requests can shift boundary items slightly (cursor pagination was not introduced). `LIMIT/OFFSET` latency grows linearly only on very deep pages in large future datasets.
* **Manual Checks**: Open `/marketplace`, confirm `X listings found · Showing 1–12 of X`, navigate `Next`/`Previous`/numbered pages, refresh and test browser Back/Forward, search from Page 2 (resets to Page 1), test category/sort/price filters, open Rentals (`/marketplace?cat=RENT`), toggle Wishlist hearts across pages, inspect `ProductDetails` and return, test empty filter results (`Reset Filters`), test invalid URLs like `?page=999`, test network failure `Try Again`, check Home page and responsive widths (`360px`–`1920px`).

---

# 31. Public Seller Profiles

Sasta OLX provides public seller storefronts at `/seller/:id` backed by the existing `accounts.User`, `accounts.University`, and `listings.Listing` models without extra database tables or migrations.

### 31.1 Public Seller Profile API & Eligibility Policy

* **Endpoint**: `GET /api/accounts/sellers/<int:seller_id>/` (`AllowAny`, works for guests, unverified users, and verified students).
* **Serializer (`PublicSellerSerializer` in `accounts/serializers.py`)**: Uses an explicit field allowlist (`id`, `username`, `is_student_verified`, `university`, `member_since`, `listing_stats`).
* **Approved Public Fields**: `id`, `username`, `is_student_verified` (strictly `user.is_active and user.is_student_verified and university.is_active`), `university: {"name": ...}` (present only when verified with an active university), `member_since` (`YYYY-MM` month & year only), and `listing_stats` (`active`, `for_sale`, `for_rent`).
* **Excluded Private Fields**: Never returns `email`, `university_email`, `mobile_number`, `firebase_uid`, passwords, OTP challenges, `student_verified_at`, `last_login`, full `date_joined`, IP addresses, `is_staff`, `is_superuser`, `is_active`, Wishlist data, conversations, or phone-sharing settings.
* **Eligibility Rule**: An account is publicly accessible only when `is_active=True` AND either (a) currently verified with an active university (accessible even with `0` active listings), or (b) owns at least one `ACTIVE` listing. Nonexistent, suspended/inactive, and unverified non-seller accounts all return uniform HTTP `404` without disclosing suspension reasons.
* **Statistics & Optimization**: Uses 2 bounded SQL queries (`select_related('university')` + conditional `Count` aggregation on active listings), excluding `SOLD`, `RENTED`, and `INACTIVE` items.

### 31.2 `seller_id` Filter & Listing Query Reuse

* `GET /api/listings/?seller_id=<id>` reuses `ListingPagination` (`page_size=12`, max `50`), `ListingSerializer`, `select_related('seller', 'seller__university')`, deterministic sorting (`-id` tie-breaker), search, `listing_type`, and price filters.
* Positive integers only (`1..9223372036854775807`); malformed, zero, negative, or ORM-lookup strings raise HTTP `400`; suspended/nonexistent sellers return empty paginated results.

### 31.3 Frontend Integration, Privacy & Contact Controls

* **Public Route (`/seller/:id`)**: Built in `frontend/src/pages/SellerProfile/index.jsx`, displaying username initials, verified badge (only when eligible), university, formatted member-since date, three live stat cards, `All / For Sale / For Rent` filters, debounced search, sort selector, shared `ListingCard` (`showSellerLink={false}`), `Pagination`, `AbortController` race protection, and `WishlistContext` synchronization.
* **Entry Points & Profile Separation**:
  * **Marketplace Cards (`ListingCard.jsx`)**: Stretched title link (`::after`) + sibling seller link cleanly navigate to `/product/:id` vs `/seller/:id` without invalid nested links.
  * **Product Details (`ProductDetails/index.jsx`)**: Links seller username and **View Seller Profile** button to `/seller/:id`.
  * **Private Profile (`Profile.jsx`)**: Shows **View Public Profile** on `/profile` only when eligible (`has_public_seller_profile`), keeping `/profile` private and separated from `/seller/:id`.
* **Contact Restrictions Preserved**: No phone reveal endpoint or generic contact button exists on `/seller/:id`; buyers click into individual listings where listing consent and same-university verification remain enforced.

### 31.4 Known Limitations & Manual E2E Checklist

* **Limitations**: Does not include seller ratings, reviews, followers, avatar uploads, online presence tracking, or transaction metrics (`SOLD` badges are user-set availability statuses, not verified transactions).
* **Manual Checks**: Browse Marketplace as guest, click a seller username, verify header/university/member-since/stats, filter `SELL`/`RENT` and search, paginate seller listings, click a listing to Product Details and use Contact/Chat/Wishlist restrictions, check **View Public Profile** on `/profile`, test `SOLD` -> `ACTIVE` -> delete live stats updates, verify `/seller/999999` shows `"This seller profile is unavailable."`, and check responsive widths (`360px`–`1920px`).

---

# 32. Complete In-App Notification System

Sasta OLX includes a dedicated, persistent PostgreSQL-backed **In-App Notification System** (`notifications` Django app + React Notification Bell, Dropdown, and `/notifications` Center) covering chat messages, Campus Request replies, and Wishlist price/availability updates without extra paid infrastructure.

### 32.1 Notification Application, Model & Constraints

* **Django Application**: Registered `'notifications'` in `INSTALLED_APPS` and mounted at `/api/notifications/` (`config/urls.py`).
* **`notifications.Notification`** (`notifications/migrations/0001_initial.py`):
  * Links `recipient` (`CASCADE`), optional `actor` (`SET_NULL`), and optional `listing` / `conversation` / `campus_request` (`SET_NULL` so deleting a linked object preserves notification history gracefully).
  * Indexes: `(recipient, -updated_at, -id)`, `(recipient, is_read, -updated_at)`, `(recipient, notification_type, -updated_at)`, and `(updated_at)`.
  * Constraints: `group_count >= 1`, partial `UniqueConstraint(recipient, conversation)` where `is_read=False` and `notification_type IN ('NEW_MESSAGE', 'CAMPUS_REQUEST_RESPONSE')`, and partial `UniqueConstraint(recipient, dedup_key)` where `dedup_key IS NOT NULL`.
* **Supported Types**: `NEW_MESSAGE`, `CAMPUS_REQUEST_RESPONSE`, `WISHLIST_PRICE_DROP`, `WISHLIST_LISTING_UNAVAILABLE`, `WISHLIST_LISTING_AVAILABLE`.

### 32.2 Event Integrations & Transaction / Locking Strategy

* **Chat & Campus Requests (`chat/consumers.py`, `chat/views.py`)**:
  * After `Message.objects.create` + `Conversation.updated_at` commit atomically inside `ChatConsumer._save_message`, `notify_chat_message_persisted` runs in its own exception-isolated atomic transaction (before `channel_layer.group_send`) so DB locks are never held over network I/O and notification failures cannot corrupt chat delivery.
  * Locks only the active recipient `User` row (`select_for_update`) and groups repeated unread messages in the same conversation into one unread card (`group_count += 1`) without copying private message text.
  * Conversations linked to a `CampusRequest` emit a single `CAMPUS_REQUEST_RESPONSE` (never duplicate `NEW_MESSAGE`).
  * Opening a conversation in `MessageListView` marks unread chat notifications for that conversation read up to `read_cutoff` without clearing other conversations or concurrent newer arrivals, while notification read/delete actions never alter `chat.Message.is_read`.
* **Wishlist Price & Availability (`listings/serializers.py`)**:
  * `ListingSerializer.update` captures actual persisted previous state under `Listing.select_for_update()` and schedules `dispatch_wishlist_listing_update_notifications` via `transaction.on_commit`, ensuring failed updates emit zero notifications and deposit changes never masquerade as price drops.
  * Fan-out fetches eligible Wishlist recipient IDs in 1 query and inserts via `bulk_create(..., ignore_conflicts=True)` (note: synchronous `on_commit` fan-out suits campus scale; larger future follower counts should move to an async queue).

### 32.3 API Endpoints, Authentication & Privacy

* `GET /api/notifications/?page=1&unread=true&category=messages|marketplace` (`NotificationPagination`, default `20`, max `50`)
* `GET /api/notifications/unread-count/` -> `{"unread_count": N}`
* `PATCH /api/notifications/<id>/read/` — Idempotent recipient-only mark read
* `POST /api/notifications/mark-all-read/` — Bulk update scoped to `request.user` up to timestamp cutoff
* `DELETE /api/notifications/<id>/` — Deletes only the user's notification without touching linked objects
* **Security & Privacy**: Requires `IsActiveAuthenticatedUser` (`is_active=True`; university verification not required). All endpoints emit `Cache-Control: private, no-store`, restrict ownership to `request.user` (`404` on foreign/missing IDs), and validate `target_url` on read from live visibility (`SOLD`/`RENTED`/`INACTIVE`/deleted listings fall back to `/wishlist`).

### 32.4 Polling, Retention & Admin

* **Frontend State & Polling (`NotificationContext.jsx`)**: Fetches unread count when authenticated, polls every `30s` (`VITE_NOTIFICATION_POLL_INTERVAL_MS` configurable), pauses on hidden tabs, refreshes on tab focus/visibility or `'sasta:chat-activity'` events, backs off exponentially (`30s -> 60s -> 120s -> 180s`) while retaining prior counts on network errors, and clears state on logout/account switch. Polling is lightweight periodic sync (not push/WebSocket delivery).
* **Navbar Bell, Dropdown & `/notifications`**: Replaced the Navbar placeholder with an accessible bell + unread badge (`99+`), desktop 5-item preview dropdown (outside-click & Escape close), mobile quick-bell link, and protected `/notifications` inbox (`All`, `Unread`, `Messages`, `Marketplace`).
* **Retention & Cleanup**: Configured via `NOTIFICATION_RETENTION_DAYS=90` (`.env.example` / `settings.py`). Run `python manage.py cleanup_notifications [--days N] [--dry-run]` via cron/scheduler in production (no background worker added).
* **Admin**: Registered `NotificationAdmin` with read-only generated fields and `has_add_permission = False`.
* **Manual Test**: Log in with Account A and Account B across two sessions, send chat messages (verify grouping, bell count, dropdown click-to-open, read sync, unrelated conversation preserved), test Campus Request responses, save Account A's listing in Account B's Wishlist and trigger price drops (`SELL`/`RENT`) + `SOLD`/`RENTED`/`INACTIVE`/reactivate transitions, verify `/notifications` pagination/filters/mark-all/delete/cleanup command, account isolation, logout reset, and responsive widths (`360px`–`1920px`).

---

# 33. Secure Forgot Password & Session Security

Sasta OLX provides email-based self-service password recovery at `/forgot-password` and `/reset-password`, reusing the configured Gmail SMTP mailer and hardening JWT/WebSocket session revocation across active accounts.

### 33.1 Password Recovery Flow & API Endpoints

* **`POST /api/accounts/password-reset/request/`** (`AllowAny`, `no-store`): Accepts `{"email": "..."}` (normalized case-insensitively), validates syntax, rejects oversized bodies (`> 8192` bytes), enforces rate limits uniformly across existing and nonexistent addresses, and always returns the same generic success message without disclosing account existence, suspension status, or Google-only status.
* **`POST /api/accounts/password-reset/validate/`** (`AllowAny`, `no-store`): Read-only token validation for `{"uid": "...", "token": "..."}` — does not modify state or consume valid tokens (safe against email link scanners).
* **`POST /api/accounts/password-reset/confirm/`** (`AllowAny`, `no-store`): Atomically validates matching passwords, Django password validators (`AUTH_PASSWORD_VALIDATORS`), non-reuse of existing password, and single-use token validity under `User.select_for_update()`. Updates password, increments `User.auth_version`, and sends a post-commit security confirmation email (`"Your Sasta OLX password has been changed"`). Never auto-logs users in.

### 33.2 Token Security, Reset Link Format & Eligible Accounts

* **Tokens (`default_token_generator`)**: Cryptographically bound to user PK, password hash, `last_login`, email, timestamp, and `SECRET_KEY` with `PASSWORD_RESET_TIMEOUT=900` (15 minutes). Any successful reset changes the password hash and invalidates ALL prior reset links immediately.
* **Reset URL Format**: Built strictly from validated `settings.FRONTEND_URL` (HTTPS required when `DEBUG=False`, never trusting HTTP `Host` headers):
  `<FRONTEND_URL>/reset-password#uid=<ENCODED_UID>&token=<SECURE_TOKEN>`
  Using `#uid=...&token=...` fragments avoids HTTP path logging leaks; the frontend enforces `<meta name="referrer" content="no-referrer">`, clears URL fragments via `window.history.replaceState`, keeps credentials strictly in temporary React state, and clears stale local auth state after reset.
* **Account Eligibility & Google Compatibility**: Eligible accounts require `is_active=True`, non-staff/non-superuser, unique email lookup, and usable local password (`has_usable_password()`). Unverified students can recover accounts without granting verification or mutating email/mobile/Google UID. Google Login additionally verifies `email_verified` before linking local accounts and rejects inactive accounts.

### 33.3 Rate Limiting & Shared Gmail SMTP Quota

* **Persistent Rate-Limit Log (`accounts.PasswordResetRequestLog`)**: Stores keyed HMAC-SHA256 email digests (never plaintext emails or tokens) and client IP (`TRUST_X_FORWARDED_FOR=False` by default). Limits: `60s` per-email cooldown, `3/hour` & `5/24h` per email, `10/hour` per IP on `/request/`, and `20/15min` per IP on `/validate/` + `/confirm/`.
* **Shared SMTP Capacity (`SHARED_SMTP_DAILY_BUDGET=450`)**: Both `verification_service.issue_verification_otp` and `password_reset_service` coordinate atomically under `VerificationQuotaLock('global_otp')` (`User -> VerificationQuotaLock` lock order), reserving `STUDENT_OTP_MAX_GLOBAL_24H=350` daily capacity so recovery/confirmation emails never exhaust student verification capacity.
* **Log Retention**: Run `python manage.py cleanup_password_reset_logs [--days 30] [--dry-run]` via scheduled cron/task in production.

### 33.4 JWT, Refresh Token & WebSocket Session Invalidation

* **`User.auth_version` (`accounts/migrations/0005_user_auth_version_passwordresetrequestlog.py`)**: All active users start at `auth_version=1`. Tokens issued pre-upgrade without an `auth_version` claim are treated as version `1` during transition and become immediately invalid once `auth_version` increments (`>= 2`) on password reset.
* **`VersionedJWTAuthentication` & `VersionedTokenRefreshSerializer`**: Rejects pre-reset access tokens (`401`) across all endpoints and locks `User.select_for_update()` during `/api/accounts/token/refresh/` so concurrent refresh requests cannot resurrect a revoked session.
* **WebSockets (`chat/views.py`, `chat/middleware.py`, `chat/consumers.py`)**: Single-use WS tickets bind `auth_version`, middleware rejects stale tickets (`4001`), and connected `ChatConsumer` sockets validate `auth_version` before both saving messages and delivering broadcasts (`4001` close).
* *Note*: Resetting a local Sasta OLX password revokes all Sasta OLX JWT, refresh, and WebSocket sessions; it does not revoke an external Google account session. Synchronous SMTP introduces small natural response-time differences versus non-sending paths.

### 33.5 Manual End-to-End Test Guide

1. Open `/login`, click **Forgot password?**, submit a registered test email, and verify the generic confirmation notice without opening account existence.
2. Open the `#uid=...&token=...` reset link in the email inbox, verify URL fragment removal, test mismatched/weak/current passwords, then submit a valid new password.
3. Verify security confirmation email arrival, confirm old password fails while new password logs in, confirm the reset link cannot be reused, and verify pre-reset access tokens, refresh cookies, and open WebSocket chat sessions are rejected (`401` / `4001`).
4. Confirm Google login, university verification, Wishlist, Notifications, and responsive mobile layouts remain functional.

---

# 34. Privacy Policy, Terms of Service & Versioned User Agreement System

Sasta OLX includes draft-status Privacy Policy (`/privacy-policy`), Terms of Service (`/terms`), shared Footer navigation, and versioned PostgreSQL-backed agreement tracking across Email Signup, Google Sign-In, existing users (`/accept-terms`), REST permissions, and WebSocket chat.

### 34.1 Legal Document Routes, Versioning & Historical Preservation

* **Public Routes (`frontend/src/App.jsx`)**:
  * `/privacy-policy` (`PrivacyPolicy` -> `LegalDocumentView`): Accessible without login or university verification; covers Introduction, Information Collected, Processing Purposes, Public Visibility, Phone Number Privacy, Student Verification, Chat Privacy, Cookies & Storage, Third-Party Services, Data Retention & Cleanup, Security Measures, Privacy Rights, Age Eligibility, Policy Changes, and Contact/Grievance metadata.
  * `/terms` (`TermsOfService` -> `LegalDocumentView`): Accessible without login or university verification; covers Acceptance, Platform Role & Limitations, Eligibility, Seller/Lender Duties, Buyer Duties, Rentals, Prohibited Products, Prohibited Conduct, Content License, Suspension/Removal, Disputes, Availability, IP/Branding, Governing Law & Grievances, Changes, and Contact metadata.
  * `/accept-terms` (`AcceptTerms`): Dedicated agreement screen for authenticated users whose account lacks current `TERMS` acceptance or `PRIVACY_POLICY` acknowledgment, preserving safe internal redirects (`location.state.from`) and offering a **Log out** option.
* **Authoritative Version & Immutable Snapshots (`backend/accounts/legal_documents.py` + `accounts.LegalDocumentVersion`)**:
  * Controlled by `LEGAL_TERMS_VERSION=1.0`, `LEGAL_PRIVACY_POLICY_VERSION=1.0`, and `LEGAL_DOCUMENTS_APPROVED=False` (`settings.py`).
  * `LegalDocumentVersion` persists immutable snapshots (`effective_date`, `publication_status`, `content_hash` SHA-256, `content_snapshot` JSON) keyed by `(document_type, version)` without overwriting historical versions when new versions are published.
  * Draft status banner remains visible until the platform owner approves finalized legal copy (`LEGAL_DOCUMENTS_APPROVED=True`).

### 34.2 UserAgreement Model, Acceptance vs Acknowledgment & Admin

* **`accounts.UserAgreement`** (`accounts/migrations/0006_legaldocumentversion_useragreement.py`):
  * Fields: `user` (`CASCADE`), `document_type` (`TERMS` | `PRIVACY_POLICY`), `document_version`, `action` (`ACCEPTED` | `ACKNOWLEDGED`), `document_snapshot` (`PROTECT`), `document_content_hash`, and server-generated `recorded_at`.
  * Enforces distinct contractual acceptance (`TERMS` -> `ACCEPTED`) vs privacy notice acknowledgment (`PRIVACY_POLICY` -> `ACKNOWLEDGED`) at the database constraint level (`valid_agreement_document_action_pair` + `unique_user_doc_version_action`), without bundling unrelated marketing consent or modifying per-listing `show_phone_number` consent.
* **Django Admin (`accounts/admin.py`)**: Both `LegalDocumentVersionAdmin` and `UserAgreementAdmin` are strictly read-only (`has_add_permission = False`, `has_change_permission = False`).

### 34.3 Agreement APIs, Auth Integrations & Backend Enforcement

* **Endpoints (`backend/accounts/urls.py`)**:
  * `GET /api/accounts/legal/current/` (`AllowAny`): Returns authoritative current versions, effective dates, `is_draft`, `contact` configuration, `content_hash`, and structured sections.
  * `GET /api/accounts/legal/status/` (`IsAuthenticated`, `private, no-store`): Returns current user agreement status (`requires_acceptance`, versions, timestamps).
  * `POST /api/accounts/legal/accept/` (`IsAuthenticated`, `private, no-store`): Idempotently records `TERMS` (`ACCEPTED`) and `PRIVACY_POLICY` (`ACKNOWLEDGED`) for `request.user` without incrementing `auth_version` or overwriting prior versions; rejects inactive accounts (`403`) and stale/unsupported versions (`400`).
* **Email Signup (`SignupSerializer` & `Signup.jsx`)**: Requires two explicit unchecked checkboxes and matching current versions; user creation and agreement persistence run inside one `transaction.atomic()` block.
* **Google Auth (`GoogleLoginView` & `Login.jsx` / `Signup.jsx`)**: Existing Google accounts continue 1-click sign-in (`200`). Brand-new Google users without valid agreements receive HTTP `428 Precondition Required` (`code="legal_agreement_required"`) without creating a Django user; `Login.jsx` presents inline acceptance controls in component memory and completes creation once accepted.
* **Existing User Transition & Backend Gate (`HasAcceptedCurrentLegalAgreements`)**:
  * Existing accounts are never backfilled with false historical acceptance.
  * Public browsing (`/marketplace`, `/requests`, `/seller/:id`, `/privacy-policy`, `/terms`), `/api/accounts/me/`, password recovery, logout, `/legal/status/`, and `/legal/accept/` remain accessible; marketplace mutations, Wishlist, Campus Requests creation/edits, Notifications, Student OTP verification, Chat REST, and Chat WebSockets (`TicketAuthMiddleware` + `ChatConsumer`) enforce acceptance (`403 legal_agreement_required` / WebSocket close `4003` or `4001`).
* **Deployment Guard (`accounts/checks.py`)**: `manage.py check --deploy` emits warnings `accounts.W001` / `accounts.W002` whenever `LEGAL_DOCUMENTS_APPROVED=False` or mandatory contact settings (`PLATFORM_OPERATOR_NAME`, `SUPPORT_EMAIL`, `PRIVACY_CONTACT_EMAIL`, `GRIEVANCE_CONTACT_NAME`, `GRIEVANCE_CONTACT_EMAIL`, `PLATFORM_CONTACT_ADDRESS`) remain empty.

### 34.4 Applicable Indian Legal References & Privacy-Request Process

* Drafted with reference to public resources from MeitY ([meity.gov.in](https://www.meity.gov.in/)), India Code ([indiacode.nic.in](https://www.indiacode.nic.in/)), and Department of Consumer Affairs ([consumeraffairs.gov.in](https://consumeraffairs.gov.in/)), distinguishing enacted statutes from phased commencement dates:
  * **Digital Personal Data Protection Act, 2023 & DPDP Rules, 2025 (G.S.R. 846(E) / G.S.R. 843(E), notified Nov 2025)**: Phased rollout—institutional Board provisions effective immediately (Nov 2025), Consent Manager rule at 1 year (Nov 2026), core Data Fiduciary notice/security/erasure/grievance/children provisions at 18 months (May 2027).
  * **Information Technology Act, 2000 & IT (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021**: Intermediary due-diligence, prominent Policy/Terms publication, and unlawful content takedown framework.
  * **Consumer Protection Act, 2019 & Consumer Protection (E-Commerce) Rules, 2020**: Peer-to-peer classifieds applicability requires owner legal counsel review rather than assuming all e-commerce marketplace mandates apply identically.
* **Manual Privacy Rights Process (MVP)**: Self-service edits cover mobile number, phone-sharing toggles, listings, images, Wishlist, and notifications. Account deletion, full access exports, and grievance requests require verified manual handling once official contact channels are configured. Note: `firebase/analytics` auto-initialization is disabled by default unless `VITE_ENABLE_FIREBASE_ANALYTICS=true` is approved.

### 34.5 Owner Decisions Still Required & Pre-Launch Legal Checklist

* Confirm `PLATFORM_OPERATOR_NAME`, `SUPPORT_EMAIL`, `PRIVACY_CONTACT_EMAIL`, `GRIEVANCE_CONTACT_NAME`, `GRIEVANCE_CONTACT_EMAIL`, and `PLATFORM_CONTACT_ADDRESS` in production `.env`.
* Have qualified Indian legal counsel review and approve draft Privacy Policy & Terms of Service (`LEGAL_DOCUMENTS_APPROVED=True`) and clarify DPDP/IT Rules/E-Commerce Rules applicability, governing law/forum, and anonymized agreement retention on account erasure.
* Approve proposed `18+` pilot eligibility policy (or implement verifiable parental-consent safeguards as a launch blocker if minors are permitted).
* Decide whether Public Seller Profiles (`/seller/:id`) should remain accessible for verified students with `0` active listings (`accounts/views.py`: `PublicSellerProfileView`).
* Conduct trademark & brand clearance for the **Sasta OLX** name (no OLX or Chandigarh University affiliation claimed).
* Configure scheduled execution of retention cleanup jobs (`cleanup_notifications`, `cleanup_password_reset_logs`, `cleanup_old_contact_logs`), verify production TLS/HTTPS and PostgreSQL backup/encryption policies, and update Privacy Policy §9 if cloud hosting or Cloudinary storage is adopted.

### 34.6 Manual End-to-End Test Guide

1. Open `/privacy-policy` and `/terms` as a guest; verify version/effective date/draft banner, TOC links, mobile collapsible TOC, and Footer links (`Privacy Policy`, `Terms of Service`, `Contact`).
2. Open `/signup`; confirm both agreement checkboxes start unchecked, Sign Up & Google buttons remain disabled until checked, test opening policy links in new tabs without clearing form inputs, and test backend `400` rejection if checkboxes/versions are tampered with.
3. Complete signup for a test account and inspect `UserAgreements` & `LegalDocumentVersions` in Django Admin (`/admin/`) to confirm read-only server timestamps.
4. Test brand-new Google login on `/login` (`428` inline agreement card -> account creation) vs existing Google login (1-click login).
5. Test an existing account lacking `UserAgreement` rows: confirm login routes to `/accept-terms`, restricted marketplace endpoints return `403 legal_agreement_required`, and accepting unlocks full access without resetting passwords or sessions.
6. Test incrementing `LEGAL_TERMS_VERSION` in an isolated test environment and verify historical `v1.0` records stay intact alongside new `v2.0` acceptance.
7. Test logout, account switching, password recovery (`/forgot-password`), and responsive layouts (`360px`–`1920px`).

---

## 35. Security Hardening & Production Readiness

This section documents the security hardening architecture, configuration requirements, operational commands, and pre-deployment readiness checklist for Sasta OLX. See [SECURITY_AUDIT.md](file:///c:/Users/Jaydeep/OneDrive/Desktop/Sasta%20OLX/SECURITY_AUDIT.md) for the complete finding inventory and remediation summary.

### 35.1 Authentication, Session & Origin Security

* **JWT Token Blacklist & Rotation**: `rest_framework_simplejwt.token_blacklist` is installed with `BLACKLIST_AFTER_ROTATION=True` in `backend/config/settings.py`. `CustomTokenRefreshView` and `LogoutView` invalidate rotated/logged-out refresh tokens while preserving `User.auth_version` session invalidation on password reset and logout.
* **Cookie CSRF / Origin Defense**: `CustomTokenRefreshView` and `LogoutView` enforce `_is_trusted_browser_origin` against `Origin`/`Referer` headers using `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` when `SameSite=Lax` refresh cookies are sent.
* **Case-Insensitive Account Email Uniqueness**: `User` enforces a PostgreSQL functional unique constraint `unique_lower_account_email` on `Lower('email')` (`backend/accounts/migrations/0007_user_unique_lower_account_email.py`), paired with `email__iexact` and `IntegrityError` handling in `SignupSerializer`.
* **Strict Firebase Google Sign-In**: `GoogleLoginView` requires `firebase.sign_in_provider == 'google.com'` and `email_verified is True`, validates active-account eligibility before mutating `firebase_uid`, rejects mismatched `firebase_uid` bindings (`403 firebase_uid_mismatch`), wraps creation atomically, and relies on sanitized errors in `backend/accounts/firebase_admin.py` (`'Invalid or expired Google authentication token.'`).
* **Frontend Single-Flight Token Refresh**: `frontend/src/api/auth.js` exposes `authAPI.refreshAccessToken()` with shared in-flight deduplication wired across `auth.js`, `listings.js`, `notifications.js`, `requests.js`, and `chat.js`, plus cookie-based session recovery in `AuthContext.initAuth()`.

### 35.2 Authorization, Agreements & Anti-Abuse Protections

* **Rate Limiting (`backend/accounts/throttles.py`)**: Dedicated DRF throttles cover login by IP (`LoginIPThrottle`), login by SHA-256 hashed account identifier (`LoginIdentifierThrottle`), signup (`SignupIPThrottle`), Google sign-in (`GoogleAuthIPThrottle`), token refresh (`TokenRefreshIPThrottle`), legal acceptance (`LegalAcceptRateThrottle`), WS ticket issuance (`WsTicketThrottle`), conversation creation (`ConversationCreateThrottle`), listing creation (`ListingCreateThrottle`), and campus request creation (`RequestCreateThrottle`). `TrustedIPRateThrottle` prevents header spoofing when proxy trust is disabled.
* **Canonical DB Lock Ordering & Contact Quota Integrity**: `ContactRevealLog.listing` uses `on_delete=models.SET_NULL` (`backend/listings/migrations/0005_alter_contactreveallog_listing.py`) so deleting a listing cannot reset contact reveal quotas. Per-IP contact quota enforcement acquires `VerificationQuotaLock('contact_ip:<ip>')`, and `contact_service.py` / `listings/serializers.py` follow canonical `User -> Listing` lock ordering.
* **Active University & Legal Snapshot Checks**: `IsVerifiedStudent` (`backend/accounts/permissions.py`) and WebSocket auth require `university__is_active=True`. `agreement_service.py` verifies both `document_content_hash` and `document_snapshot__publication_status` when checking current legal agreement compliance.

### 35.3 WebSocket, Middleware & Health Checks

* **WebSocket Hardening**: `TrustedWebSocketOriginMiddleware` (`backend/config/asgi.py`) closes untrusted cross-site WebSocket origins (`4003`), single-use WS tickets are redeemed atomically via `cache.add(f'ws_ticket_used_{nonce}', 1, timeout=65)` in `backend/chat/middleware.py`, incoming frames are capped at 16 KB in `backend/chat/consumers.py`, new conversations require `ACTIVE` listings or `OPEN` campus requests, and `listing_image` is derived server-side in `backend/chat/serializers.py`.
* **Request Limits & HTTP Security Headers**: `RequestSizeAndSecurityHeadersMiddleware` (`backend/config/middleware.py`) rejects oversized JSON payloads (`MAX_JSON_BODY_BYTES`, HTTP `413 payload_too_large`) and sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
* **Health Probes (`backend/config/health.py`)**:
  * `GET /health/live/` (`HealthLiveView`): Lightweight process liveness check (`200`).
  * `GET /health/ready/` (`HealthReadyView`): Verifies PostgreSQL (`SELECT 1`) and cache roundtrip (`200` or sanitized `503`).

### 35.4 Production Environment, Deployment Checks & Maintenance

* Configure non-wildcard `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, HTTPS `FRONTEND_URL`, `CACHE_BACKEND=redis` (with Redis URL & `sasta_olx` key prefix), `SESSION_COOKIE_SECURE=True`, `CSRF_COOKIE_SECURE=True`, `SECURE_SSL_REDIRECT=True`, `SECURE_HSTS_SECONDS`, `DB_SSLMODE`, `TRUSTED_PROXY_IPS` / `USE_X_FORWARDED_PROTO`, and non-empty `SECRET_KEY` when `DEBUG=False`.
* Run Django deployment checks (`accounts.checks` rules `accounts.W001`–`W004` and `accounts.E001`–`E002`, plus `validate_production_configuration()`):

```bash
cd backend
python manage.py check --deploy
```

* Run periodic security log retention cleanup (`--days` configurable, `--dry-run` supported):

```bash
cd backend
python manage.py cleanup_security_logs --dry-run
python manage.py cleanup_security_logs --days 90
```

### 35.5 Production Readiness Checklist

* [ ] Production `.env` sets `DEBUG=False`, a strong random `SECRET_KEY`, explicit `ALLOWED_HOSTS`, HTTPS `FRONTEND_URL`, and explicit `CORS_ALLOWED_ORIGINS` / `CSRF_TRUSTED_ORIGINS`.
* [ ] HTTPS TLS termination is active with `SESSION_COOKIE_SECURE=True`, `CSRF_COOKIE_SECURE=True`, `SECURE_SSL_REDIRECT=True`, and HSTS configured.
* [ ] Shared Redis is configured (`CACHE_BACKEND=redis` and `CHANNEL_LAYERS` backed by `channels_redis`) for multi-worker throttling, WS tickets, and WebSockets.
* [ ] PostgreSQL TLS (`DB_SSLMODE=require`), automated backups, and connection pooling (`CONN_MAX_AGE`) are enabled.
* [ ] Media storage is switched to durable object storage (e.g., Cloudinary/S3) or persistent volume before scaling beyond a single host.
* [ ] All migrations are applied (`python manage.py migrate`), `python manage.py check --deploy` passes cleanly, and legal copy (`LEGAL_DOCUMENTS_APPROVED=True`) + official grievance contacts are confirmed.
* [ ] Scheduled cleanup jobs (`cleanup_security_logs`, `cleanup_notifications`, `cleanup_password_reset_logs`, `cleanup_old_contact_logs`, `flushexpiredtokens`) are scheduled.

---

## 36. Global Theme System

Sasta OLX supports **Light Mode**, **Dark Mode**, and **System Default** across every public, authentication, and authenticated page without modifying backend state or resetting active sessions/WebSockets.

### 36.1 Theme Architecture (`ThemeContext`)

* [frontend/src/context/useTheme.js](file:///c:/Users/Jaydeep/OneDrive/Desktop/Sasta%20OLX/frontend/src/context/useTheme.js): Defines `THEME_STORAGE_KEY` (`'sasta-theme'`), `VALID_THEMES` (`['light', 'dark', 'system']`), and the `useTheme()` hook.
* [frontend/src/context/ThemeContext.jsx](file:///c:/Users/Jaydeep/OneDrive/Desktop/Sasta%20OLX/frontend/src/context/ThemeContext.jsx): Provides `ThemeProvider` wrapping the root app independently of authentication (`AuthProvider`, `WishlistProvider`, `NotificationProvider`). Exposes:
  * `theme`: User preference (`'light' | 'dark' | 'system'`, default `'system'`).
  * `resolvedTheme`: Effective UI theme (`'light' | 'dark'`).
  * `systemTheme`: Current OS `prefers-color-scheme` (`'light' | 'dark'`).
  * `setTheme(nextTheme)`: Updates preference and persists to `localStorage`.
  * `toggleTheme()`: Toggles between explicit `'light'` and `'dark'`.

### 36.2 Persistence, System Detection & Anti-Flash Initialization

* **Early Initialization**: [frontend/public/theme-init.js](file:///c:/Users/Jaydeep/OneDrive/Desktop/Sasta%20OLX/frontend/public/theme-init.js) is loaded synchronously in `<head>` of [frontend/index.html](file:///c:/Users/Jaydeep/OneDrive/Desktop/Sasta%20OLX/frontend/index.html) (alongside `<meta name="color-scheme" content="light dark" />`). It resolves `localStorage` + `matchMedia('(prefers-color-scheme: dark)')` before first paint without requiring `'unsafe-inline'` scripts under Content Security Policy.
* **System Synchronization & Cross-Tab Sync**: `ThemeProvider` subscribes to `matchMedia('(prefers-color-scheme: dark)')` `change` events (applied live only when `theme === 'system'`) and `window` `'storage'` events across tabs, cleaning up listeners on unmount and handling blocked/corrupted `localStorage` gracefully.
* **Smooth Transitions Without Initial Flash**: `ThemeProvider` adds `html.theme-ready` via `requestAnimationFrame` after initial render so initial paint never animates, while interactive theme switches transition `background-color`, `color`, `border-color`, and `box-shadow` in `180ms ease` (disabled automatically under `@media (prefers-reduced-motion: reduce)`).

### 36.3 CSS Variable Palettes

All theme tokens live in [frontend/src/index.css](file:///c:/Users/Jaydeep/OneDrive/Desktop/Sasta%20OLX/frontend/src/index.css) under `:root`, `:root[data-theme="light"]`, `:root[data-theme="dark"]`, and `:root:not([data-theme])` (`@media (prefers-color-scheme: dark)` no-JS fallback):

* **Dark Mode — Forest Green & Champagne**: Main background `#0B0F0D`, Navbar `#1F2A1F`, Card `#18231B`, Elevated `#26382B`, Primary Accent `#D9C7A3` (foreground `#0B0F0D`), Secondary `#B08D57`, Primary Text `#F1EFE7`, Secondary Text `#AAB7AA`, Muted `#9CAA9E`, Border `#304034` / `#3E5A3F`.
* **Light Mode — Warm Cream & Forest Green**: Main background `#F7F5EF`, Navbar/Card `#FFFFFF`, Elevated `#E4EBE0`, Primary Accent `#23452F` (foreground `#FFFFFF`), Secondary `#52765A`, Decorative Accent `#B08D57`, Primary Text `#17251B`, Secondary/Muted `#536358` / `#58685C` (adjusted for >= 4.5:1 WCAG AA contrast on Cream, White, and Pale Sage), Border `#E1E4DC` / `#C5D1C4`.

### 36.4 Navbar Switcher & Nimbus UI Liquid Toggle

* [frontend/src/components/ui/liquid-glass-toggle.tsx](file:///c:/Users/Jaydeep/OneDrive/Desktop/Sasta%20OLX/frontend/src/components/ui/liquid-glass-toggle.tsx) & [liquid-glass-toggle.css](file:///c:/Users/Jaydeep/OneDrive/Desktop/Sasta%20OLX/frontend/src/components/ui/liquid-glass-toggle.css): Exact **Nimbus UI Liquid Toggle — "Surface Tension"** (`by guglielmogiannattasio.it`) retaining its WebGL vertex/fragment shaders, blue water palette, droplet neck pinching/snapping, ripples, CSS fallback (`[data-gl="off"]`), off-screen pausing, reduced-motion handling, pointer drag/click/arrow-key controls, and original Sun/Moon SVG icons.
  * **Minimal Integration Changes**: Extracted the original `NT_CSS` block verbatim into external [liquid-glass-toggle.css](file:///c:/Users/Jaydeep/OneDrive/Desktop/Sasta%20OLX/frontend/src/components/ui/liquid-glass-toggle.css) (replacing runtime `<style dangerouslySetInnerHTML>` for strict `style-src 'self'` CSP compatibility), added WebGL shader/program/buffer disposal in `useEffect` cleanup for React StrictMode safety, and added a `prefers-reduced-motion` `change` listener.
  * **Licence Blocker Notice**: The supplied component includes author attribution (`guglielmogiannattasio.it`) without an explicit open-source SPDX licence file or licence terms; verify usage/distribution permission with the author before public deployment.
* [frontend/src/components/layout/ThemeSwitcher.jsx](file:///c:/Users/Jaydeep/OneDrive/Desktop/Sasta%20OLX/frontend/src/components/layout/ThemeSwitcher.jsx) mounts **at most one** active `<LiquidToggle />` instance at a time (`size={38}` in desktop Navbar actions for viewports `> 960px`, and `size={64}` inside the mobile drawer when open at `<= 960px`), switching cleanly between Light Mode and Dark Mode.
* **Authoring Future Components**: Consume semantic variables (`--color-bg-base`, `--color-bg-surface`, `--color-bg-subtle`, `--color-text-main`, `--color-text-subtle`, `--color-text-muted`, `--color-primary`, `--color-primary-foreground`, `--color-border`, `--color-border-strong`, `--color-input-bg`, `--color-input-border`, `--color-focus`, `--color-banner-*`) rather than hardcoding hex colors.

### 36.5 Manual Theme Verification Guide

1. Clear `localStorage['sasta-theme']`, switch OS dark/light mode, and refresh — verify first-time visitor matches OS immediately with zero flash.
2. Tap, drag across midpoint (`> 68%` / `< 32%`), or press `ArrowLeft`/`ArrowRight`/`Space`/`Enter` on the Navbar Nimbus Liquid Toggle; verify droplets, surface-tension neck snap, ripples, and rolling Sun/Moon icon switch seamlessly across Light and Dark modes.
3. Verify `localStorage` persistence across reloads, cross-tab sync, and active WebGL context count (`<= 1`).

---

## Project Status

The project currently uses:

```text
Frontend:
React 19 + Vite + Dual-Theme System (Light / Dark / System Default via ThemeContext + Semantic CSS Variables + CSP-Safe Early Init) + Firebase Authentication + Lucide Icons + Real-Time WebSocket Chat + Student Verification UI + Seller Phone Contact Controls + Single Product Photo Uploader + My Listings Dashboard & Edit Listing + Persistent Wishlist UI + Paginated Marketplace & Public Seller Profiles + In-App Notification Center + Forgot Password & Reset Password Flows + Privacy Policy, Terms of Service, Global Footer & Versioned Agreement Acceptance + Single-Flight JWT Refresh

Backend:
Django 6.1.1 + Django REST Framework (VersionedJWTAuthentication + SimpleJWT Token Blacklist & Rotation + HasAcceptedCurrentLegalAgreements + Specialized Anti-Abuse Throttles + bounded Pagination + Public Seller Profiles + Notifications + Password Recovery + Legal Version Registry + Security Headers & Size Cap Middleware + Health Endpoints) + Django Channels + Daphne ASGI (TrustedWebSocketOriginMiddleware) + Pillow 13.0.0

Database:
PostgreSQL (Users with Lower(email) uniqueness, LegalDocumentVersions & UserAgreements + Listings, Phone Contact & Image Upload Logs + Wishlist, Campus Requests, Chat, Universities, Verified Student Challenges & Quotas + SimpleJWT Outstanding/Blacklisted Tokens)

Media Storage:
Django FileSystemStorage (local dev `MEDIA_ROOT`, replaceable `STORAGES['default']`)

Email:
Django MAILERS (Gmail SMTP over TLS / Console backend for local offline testing)

Real-Time:
WebSockets + InMemoryChannelLayer (local) / channels_redis (production)

Authentication & Access Control:
Email/Password + Strict Google/Firebase + Versioned Legal Agreements + Django JWT (Blacklist + Rotation + auth_version) + University Email OTP Verification + Same-University Contact Reveal Enforcement + Atomic Single-Use Cryptographic WS Ticket Auth
```