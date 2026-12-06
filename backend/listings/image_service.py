import io
import uuid
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.db import transaction
from django.utils import timezone
from PIL import Image, ImageOps, UnidentifiedImageError

from .models import ImageUploadAttemptLog, Listing

User = get_user_model()

ALLOWED_IMAGE_FORMATS = {'JPEG', 'PNG', 'WEBP'}


class ImageValidationError(Exception):
    def __init__(self, message, code='invalid_image'):
        super().__init__(message)
        self.message = message
        self.code = code


class ImageRateLimitError(Exception):
    def __init__(
        self,
        message='You have reached the image upload limit. Please try again later.',
        code='upload_rate_limit_exceeded',
        retry_after=60,
    ):
        super().__init__(message)
        self.message = message
        self.code = code
        self.retry_after = retry_after


def validate_single_image_request(request):
    """
    Reject requests that attach multiple image files under one or multiple keys.
    """
    if request is None or not hasattr(request, 'FILES') or not request.FILES:
        return

    total_files = sum(len(request.FILES.getlist(key)) for key in request.FILES)
    if total_files > 1:
        raise ImageValidationError(
            'Only one image may be uploaded per listing.',
            code='multiple_images_not_allowed',
        )

    keys = list(request.FILES.keys())
    if keys and keys[0] != 'image':
        raise ImageValidationError(
            'Image must be uploaded under the "image" field.',
            code='invalid_image_field',
        )


def _strip_metadata_and_convert_mode(img):
    """
    Convert the image cleanly to RGB or RGBA pixel buffers with zero EXIF,
    GPS, XMP, ICC profiles, or comment chunks.
    """
    has_alpha = (
        img.mode in ('RGBA', 'LA', 'PA')
        or (img.mode == 'P' and 'transparency' in img.info)
    )
    target_mode = 'RGBA' if has_alpha else 'RGB'
    converted = img.convert(target_mode)
    return Image.frombytes(target_mode, converted.size, converted.tobytes())


def validate_and_process_listing_image(uploaded_file):
    """
    Strictly validate decoded image content using Pillow, protect against decompression
    bombs and animated/non-image payloads, fix EXIF orientation, strip all metadata,
    proportionally resize up to 1200x1200 (never upscaling), and encode as WebP.
    Returns a Django ContentFile ready for ImageField storage.
    """
    if uploaded_file is None or not hasattr(uploaded_file, 'read'):
        raise ImageValidationError('Invalid image upload.')

    max_upload_bytes = getattr(settings, 'LISTING_IMAGE_MAX_BYTES', 5 * 1024 * 1024)
    max_pixels = getattr(settings, 'LISTING_IMAGE_MAX_PIXELS', 25_000_000)
    max_dimension = getattr(settings, 'LISTING_IMAGE_MAX_DIMENSION', 1200)
    initial_quality = getattr(settings, 'LISTING_IMAGE_WEBP_QUALITY', 80)
    max_output_bytes = getattr(settings, 'LISTING_IMAGE_MAX_OUTPUT_BYTES', 500 * 1024)

    declared_size = getattr(uploaded_file, 'size', None)
    if declared_size is not None and declared_size <= 0:
        raise ImageValidationError('Uploaded image file is empty.')
    if declared_size is not None and declared_size > max_upload_bytes:
        raise ImageValidationError('Image file size must not exceed 5 MB.')

    try:
        if hasattr(uploaded_file, 'seek'):
            uploaded_file.seek(0)
        raw_bytes = uploaded_file.read(max_upload_bytes + 1)
    except Exception:
        raise ImageValidationError('Unable to read the uploaded image file.')

    if not raw_bytes:
        raise ImageValidationError('Uploaded image file is empty.')
    if len(raw_bytes) > max_upload_bytes:
        raise ImageValidationError('Image file size must not exceed 5 MB.')

    prev_max_pixels = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = max_pixels
    try:
        try:
            with Image.open(io.BytesIO(raw_bytes)) as img:
                img_format = (img.format or '').upper()
                if img_format not in ALLOWED_IMAGE_FORMATS:
                    raise ImageValidationError(
                        'Unsupported image format. Please upload a JPG, PNG, or WebP image.'
                    )

                if getattr(img, 'is_animated', False) or getattr(img, 'n_frames', 1) > 1:
                    raise ImageValidationError(
                        'Animated images are not supported. Please upload a static photo.'
                    )

                width, height = img.size
                if width <= 0 or height <= 0 or (width * height) > max_pixels:
                    raise ImageValidationError(
                        'Image dimensions exceed the maximum allowed pixel limit.'
                    )

                img.load()
                oriented = ImageOps.exif_transpose(img)
                o_width, o_height = oriented.size
                if o_width <= 0 or o_height <= 0 or (o_width * o_height) > max_pixels:
                    raise ImageValidationError(
                        'Image dimensions exceed the maximum allowed pixel limit.'
                    )

                clean_img = _strip_metadata_and_convert_mode(oriented)
        except ImageValidationError:
            raise
        except Image.DecompressionBombError:
            raise ImageValidationError(
                'Image dimensions exceed the maximum allowed pixel limit.'
            )
        except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
            raise ImageValidationError(
                'Invalid or corrupted image file. Please upload a valid JPG, PNG, or WebP photo.'
            )
    finally:
        Image.MAX_IMAGE_PIXELS = prev_max_pixels

    if clean_img.width > max_dimension or clean_img.height > max_dimension:
        clean_img.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

    encoded_bytes = None
    quality_candidates = []
    for q in (initial_quality, 72, 62, 50, 40):
        if q <= initial_quality and q not in quality_candidates:
            quality_candidates.append(q)

    for quality in quality_candidates:
        buf = io.BytesIO()
        clean_img.save(buf, format='WEBP', quality=quality, method=4)
        candidate = buf.getvalue()
        if len(candidate) <= max_output_bytes:
            encoded_bytes = candidate
            break

    if encoded_bytes is None:
        for fallback_dim in (960, 800):
            working = clean_img.copy()
            if working.width > fallback_dim or working.height > fallback_dim:
                working.thumbnail((fallback_dim, fallback_dim), Image.Resampling.LANCZOS)
            for quality in (72, 58, 45):
                buf = io.BytesIO()
                working.save(buf, format='WEBP', quality=quality, method=4)
                candidate = buf.getvalue()
                if len(candidate) <= max_output_bytes:
                    encoded_bytes = candidate
                    break
            if encoded_bytes is not None:
                break

    if encoded_bytes is None:
        raise ImageValidationError(
            'Unable to compress image under the maximum 500 KB size ceiling. Please choose another photo.'
        )

    safe_name = f"{uuid.uuid4().hex}.webp"
    return ContentFile(encoded_bytes, name=safe_name)


def reserve_image_upload_attempt(user, listing=None, client_ip=None):
    """
    Enforce multi-process PostgreSQL rolling-window upload limits (10/hour, 30/24h)
    under row-level locking on User. Returns the ImageUploadAttemptLog primary key.
    """
    max_per_hour = getattr(settings, 'LISTING_IMAGE_UPLOAD_MAX_PER_HOUR', 10)
    max_per_day = getattr(settings, 'LISTING_IMAGE_UPLOAD_MAX_PER_DAY', 30)

    now = timezone.now()
    hour_ago = now - timedelta(hours=1)
    day_ago = now - timedelta(hours=24)

    with transaction.atomic():
        locked_user = User.objects.select_for_update().get(pk=user.pk)

        hour_attempts = ImageUploadAttemptLog.objects.filter(
            user=locked_user,
            created_at__gte=hour_ago,
        ).order_by('created_at')
        if hour_attempts.count() >= max_per_hour:
            oldest = hour_attempts.first()
            retry_after = max(1, int(3600 - (now - oldest.created_at).total_seconds()) + 1)
            raise ImageRateLimitError(
                'You have reached the hourly image upload limit. Please try again later.',
                retry_after=retry_after,
            )

        if ImageUploadAttemptLog.objects.filter(
            user=locked_user,
            created_at__gte=day_ago,
        ).count() >= max_per_day:
            raise ImageRateLimitError(
                'You have reached the daily image upload limit. Please try again tomorrow.',
                retry_after=3600,
            )

        attempt = ImageUploadAttemptLog.objects.create(
            user=locked_user,
            listing=listing,
            request_ip=client_ip,
            was_accepted=False,
        )
        return attempt.pk


def mark_image_upload_accepted(attempt_id, listing=None):
    if not attempt_id:
        return
    updates = {'was_accepted': True}
    if listing is not None:
        updates['listing'] = listing
    ImageUploadAttemptLog.objects.filter(pk=attempt_id).update(**updates)


def delete_stored_image(storage, file_name):
    """
    Delete a stored media file via Django's configured storage abstraction only if
    it is no longer referenced by any Listing record. Never uses local OS paths.
    """
    if not storage or not file_name:
        return
    try:
        if Listing.objects.filter(image=file_name).exists():
            return
        if storage.exists(file_name):
            storage.delete(file_name)
    except Exception:
        # Storage errors during post-commit cleanup should not crash requests
        pass


def schedule_image_cleanup_after_commit(storage, file_name):
    if not storage or not file_name:
        return
    transaction.on_commit(lambda: delete_stored_image(storage, file_name))
