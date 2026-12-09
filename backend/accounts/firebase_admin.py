import logging
import os
import firebase_admin
from firebase_admin import auth, credentials
from django.conf import settings

logger = logging.getLogger(__name__)


def initialize_firebase_admin():
    """
    Initializes the Firebase Admin SDK if it hasn't been initialized yet.
    Safe against multiple calls.
    """
    if not firebase_admin._apps:
        cred_path = os.environ.get('FIREBASE_SERVICE_ACCOUNT_PATH')

        if cred_path and not os.path.isabs(cred_path):
            cred_path = os.path.join(settings.BASE_DIR, cred_path)

        if cred_path and os.path.exists(cred_path):
            cred = credentials.Certificate(cred_path)
            firebase_admin.initialize_app(cred)
        else:
            logger.warning('Firebase Admin SDK credentials file not found. Google login is unavailable.')


# Auto-initialize on import
initialize_firebase_admin()


def verify_firebase_token(id_token):
    """
    Verifies a Firebase ID token and returns the decoded token payload.
    Sanitizes low-level SDK error messages so internal details are never leaked.
    """
    if not firebase_admin._apps:
        initialize_firebase_admin()

    try:
        decoded_token = auth.verify_id_token(id_token, check_revoked=False)
        return decoded_token
    except Exception:
        logger.warning('Firebase ID token verification failed.')
        raise ValueError('Invalid or expired Google authentication token.')
