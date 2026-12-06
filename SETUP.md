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

## Project Status

The project currently uses:

```text
Frontend:
React 19 + Vite + Firebase Authentication + Lucide Icons + Real-Time WebSocket Chat + Student Verification UI

Backend:
Django 6.1.1 + Django REST Framework + Django Channels + Daphne ASGI

Database:
PostgreSQL (Listings, Campus Requests, Chat, Universities, Verified Student Challenges & Quotas)

Email:
Django MAILERS (Gmail SMTP over TLS / Console backend for local offline testing)

Real-Time:
WebSockets + InMemoryChannelLayer (local) / channels_redis (production)

Authentication & Access Control:
Email/Password + Google/Firebase + Django JWT + University Email OTP Verification + Cryptographic WS Ticket Auth
```