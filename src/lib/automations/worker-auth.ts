import crypto from 'crypto';

/**
 * Constant-time token verification for automation cron & webhook endpoints.
 * Compares SHA-256 digests so timing leaks cannot reveal token length or bytes.
 */
export function verifySecretToken(
  providedToken: string | null | undefined,
  expectedToken: string | null | undefined
): boolean {
  if (!expectedToken || !providedToken) return false;
  const providedDigest = crypto.createHash('sha256').update(providedToken).digest();
  const expectedDigest = crypto.createHash('sha256').update(expectedToken).digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

/**
 * Verifies CRON_SECRET Bearer authorization header strictly without falling back
 * to Supabase service role keys.
 */
export function verifyCronAuthorization(
  authHeader: string | null | undefined,
  cronSecret: string | undefined = process.env.CRON_SECRET
): { authorized: boolean; statusCode: 200 | 401 | 503; error?: string } {
  if (!cronSecret || cronSecret.trim().length < 8) {
    return {
      authorized: false,
      statusCode: 503,
      error: 'Worker CRON_SECRET is not configured on this server.',
    };
  }

  const bearerPrefix = 'Bearer ';
  if (!authHeader || !authHeader.startsWith(bearerPrefix)) {
    return {
      authorized: false,
      statusCode: 401,
      error: 'Unauthorized: Missing Bearer token.',
    };
  }

  const token = authHeader.slice(bearerPrefix.length).trim();
  if (!verifySecretToken(token, cronSecret.trim())) {
    return {
      authorized: false,
      statusCode: 401,
      error: 'Unauthorized: Invalid worker cron secret.',
    };
  }

  return { authorized: true, statusCode: 200 };
}
