from django.conf import settings
from django.http import JsonResponse


class RequestSizeAndSecurityHeadersMiddleware:
    """
    1. Rejects oversized non-multipart HTTP bodies early with controlled HTTP 413 JSON.
    2. Applies baseline defensive HTTP security headers on all Django responses.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        content_type = (request.META.get('CONTENT_TYPE') or '').lower()
        if not content_type.startswith('multipart/form-data'):
            max_bytes = getattr(settings, 'MAX_JSON_BODY_BYTES', 1024 * 1024)
            content_length_raw = request.META.get('CONTENT_LENGTH')
            if content_length_raw:
                try:
                    if int(content_length_raw) > max_bytes:
                        return JsonResponse(
                            {'code': 'payload_too_large', 'detail': 'Request body exceeds maximum allowed size.'},
                            status=413,
                        )
                except (TypeError, ValueError):
                    return JsonResponse(
                        {'code': 'invalid_content_length', 'detail': 'Invalid Content-Length header.'},
                        status=400,
                    )
            body = getattr(request, 'body', b'') or b''
            if len(body) > max_bytes:
                return JsonResponse(
                    {'code': 'payload_too_large', 'detail': 'Request body exceeds maximum allowed size.'},
                    status=413,
                )

        response = self.get_response(request)
        response.setdefault('X-Content-Type-Options', 'nosniff')
        response.setdefault('Referrer-Policy', 'strict-origin-when-cross-origin')
        response.setdefault('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
        return response
