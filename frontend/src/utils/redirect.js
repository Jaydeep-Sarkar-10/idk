/**
 * Validates that a post-auth / post-verification return path is strictly internal
 * to prevent open redirects or /verify-student redirect loops.
 */
export function sanitizeReturnPath(rawPath, fallback = '/marketplace') {
  if (typeof rawPath !== 'string') return fallback;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return fallback;
  if (trimmed === '/verify-student' || trimmed.startsWith('/verify-student?')) {
    return fallback;
  }
  return trimmed;
}
