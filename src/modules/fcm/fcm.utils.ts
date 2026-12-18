import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { AppError } from '../../honoHelpers';
import type {
  FcmErrorResponse,
  GoogleOAuthResponse,
  ServiceAccount,
} from './fcm.interfaces';

const GOOGLE_OAUTH_URL = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

export const FETCH_TIMEOUT_MS = 5_000;
const TOKEN_REFRESH_BUFFER_MS = 60_000;

let cachedServiceAccount: ServiceAccount | null = null;

export function isValidServiceAccount(data: unknown): data is ServiceAccount {
  if (typeof data !== 'object' || data === null) return false;
  const record = data as Record<string, unknown>;
  return (
    typeof record.project_id === 'string' &&
    record.project_id.length > 0 &&
    typeof record.client_email === 'string' &&
    record.client_email.length > 0 &&
    typeof record.private_key === 'string' &&
    record.private_key.length > 0
  );
}

export function isTokenUnregisteredError(errorText: string): boolean {
  try {
    const parsed = JSON.parse(errorText) as FcmErrorResponse;
    if (parsed.error?.status === 'UNREGISTERED') return true;
    return (
      parsed.error?.details?.some(
        (detail) => detail.errorCode === 'UNREGISTERED',
      ) ?? false
    );
  } catch {
    return false;
  }
}

export async function getServiceAccount(): Promise<ServiceAccount> {
  if (cachedServiceAccount) return cachedServiceAccount;

  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!credPath) {
    console.error(
      '[FCM] GOOGLE_APPLICATION_CREDENTIALS env variable is not set',
    );
    throw new AppError(500, 'FCM service configuration error');
  }

  let parsed: unknown;
  try {
    const raw = await readFile(credPath, 'utf-8');
    parsed = JSON.parse(raw);
  } catch (err) {
    console.error('[FCM] Failed to read or parse service account file:', err);
    throw new AppError(500, 'FCM service configuration error');
  }

  if (!isValidServiceAccount(parsed)) {
    console.error('[FCM] Service account JSON is missing required fields');
    throw new AppError(500, 'FCM service configuration error');
  }

  cachedServiceAccount = parsed;
  return cachedServiceAccount;
}

export function createSignedJwt(sa: ServiceAccount): string {
  const now = Math.floor(Date.now() / 1000);

  const header = Buffer.from(
    JSON.stringify({ alg: 'RS256', typ: 'JWT' }),
  ).toString('base64url');

  const payload = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: FCM_SCOPE,
      aud: GOOGLE_OAUTH_URL,
      iat: now,
      exp: now + 3600,
    }),
  ).toString('base64url');

  const sign = createSign('RSA-SHA256');
  sign.update(`${header}.${payload}`);
  const signature = sign.sign(sa.private_key, 'base64url');

  return `${header}.${payload}.${signature}`;
}

let cachedOAuthToken: { token: string; expiresAt: number } | null = null;
let inflightTokenPromise: Promise<string> | null = null;

export async function getGoogleAccessToken(): Promise<string> {
  if (
    cachedOAuthToken &&
    Date.now() < cachedOAuthToken.expiresAt - TOKEN_REFRESH_BUFFER_MS
  ) {
    return cachedOAuthToken.token;
  }

  if (inflightTokenPromise) {
    return inflightTokenPromise;
  }

  inflightTokenPromise = (async () => {
    try {
      const sa = await getServiceAccount();
      const jwt = createSignedJwt(sa);

      let res: Response;
      try {
        res = await fetch(GOOGLE_OAUTH_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: jwt,
          }),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
      } catch (err) {
        console.error('[FCM OAuth] Network or timeout error:', err);
        throw new AppError(502, 'Failed to connect to Google OAuth service');
      }

      if (!res.ok) {
        const details = await res.text();
        console.error(`[FCM OAuth] HTTP ${res.status}:`, details);
        throw new AppError(502, 'Failed to authenticate with Google OAuth');
      }

      const data = (await res.json()) as GoogleOAuthResponse;
      cachedOAuthToken = {
        token: data.access_token,
        expiresAt: Date.now() + data.expires_in * 1000,
      };

      return cachedOAuthToken.token;
    } finally {
      inflightTokenPromise = null;
    }
  })();

  return inflightTokenPromise;
}
