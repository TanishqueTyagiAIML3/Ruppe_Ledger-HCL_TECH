import crypto from 'crypto';
import fs from 'fs';

const firebaseConfig = JSON.parse(
  fs.readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf-8')
) as { projectId?: string };

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface DecodedFirebaseToken {
  uid: string;
  sub: string;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
  auth_time?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  [key: string]: unknown;
}

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiresAt = 0;

function decodeBase64UrlToBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }

  const res = await fetch(FIREBASE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${res.status}).`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  cachedCerts = certs;
  cachedCertsExpiresAt = now + Math.max(60, maxAgeSec) * 1000;
  return certs;
}

async function verifyIdToken(token: string): Promise<DecodedFirebaseToken> {
  const projectId = firebaseConfig.projectId;
  if (!projectId) {
    throw new Error('Firebase projectId is missing in firebase-applet-config.json.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid Firebase ID token format.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(decodeBase64UrlToBuffer(headerB64).toString('utf-8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(decodeBase64UrlToBuffer(payloadB64).toString('utf-8')) as Record<
    string,
    unknown
  >;

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase token header algorithm or missing kid.');
  }

  let certs = await getGooglePublicCerts(false);
  let cert = certs[header.kid];
  if (!cert) {
    certs = await getGooglePublicCerts(true);
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error('Unknown Firebase signing key ID.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signature = decodeBase64UrlToBuffer(signatureB64);
  if (!verifier.verify(cert, signature)) {
    throw new Error('Invalid Firebase token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const exp = Number(payload.exp);
  const iat = Number(payload.iat);
  const authTime = payload.auth_time !== undefined ? Number(payload.auth_time) : undefined;
  const sub = typeof payload.sub === 'string' ? payload.sub : '';

  if (payload.aud !== projectId) {
    throw new Error('Firebase token audience mismatch.');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Firebase token issuer mismatch.');
  }
  if (!sub || sub.length > 128) {
    throw new Error('Firebase token subject is invalid.');
  }
  if (!Number.isFinite(exp) || exp <= nowSec) {
    throw new Error('Firebase token has expired.');
  }
  if (!Number.isFinite(iat) || iat > nowSec + 300) {
    throw new Error('Firebase token issued-at timestamp is invalid.');
  }
  if (authTime !== undefined && (!Number.isFinite(authTime) || authTime > nowSec + 300)) {
    throw new Error('Firebase token auth_time is invalid.');
  }

  return {
    ...payload,
    uid: sub,
    sub,
    aud: projectId,
    iss: expectedIssuer,
    exp,
    iat,
    auth_time: authTime,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    email_verified:
      typeof payload.email_verified === 'boolean' ? payload.email_verified : undefined,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
  };
}

export const adminAuth = {
  verifyIdToken,
};
