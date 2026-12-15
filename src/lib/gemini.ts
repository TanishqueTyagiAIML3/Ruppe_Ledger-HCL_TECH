import { GoogleGenAI } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export interface ParsedGeminiError {
  status: number;
  code: string;
  message: string;
  isTransient: boolean;
  isQuota: boolean;
}

export function extractGeminiError(error: unknown): ParsedGeminiError {
  const err = error as Record<string, any> | null;
  let status = Number(err?.status) || 500;
  let code = String(err?.code || '');
  let rawMessage =
    typeof err?.message === 'string' && err.message.trim()
      ? err.message.trim()
      : 'Gemini AI request failed.';

  // Unwrap JSON error envelopes returned inside SDK Error.message
  if (rawMessage.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage);
      const inner = parsed?.error || parsed;
      if (inner?.code && Number.isFinite(Number(inner.code))) {
        status = Number(inner.code);
      }
      if (inner?.status) {
        code = String(inner.status);
      }
      if (typeof inner?.message === 'string' && inner.message.trim()) {
        rawMessage = inner.message.trim();
      }
    } catch {
      // Keep original string if not valid JSON
    }
  }

  const upper = `${code} ${rawMessage}`.toUpperCase();
  const isQuota =
    status === 429 ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('QUOTA');
  const isTransient =
    status === 503 ||
    status === 504 ||
    status === 502 ||
    status === 500 ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('OVERLOADED') ||
    upper.includes('TIMED OUT') ||
    upper.includes('TIMEOUT');

  let friendlyMessage = rawMessage;
  if (
    status === 403 ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API_KEY_INVALID')
  ) {
    friendlyMessage =
      'Gemini API key permission error. Please check your key in Settings > Secrets.';
  } else if (isQuota) {
    friendlyMessage =
      'Gemini API quota limit reached for this model or tool. Try again shortly or configure a billing-enabled API key in Settings > Secrets.';
  } else if (isTransient) {
    friendlyMessage =
      'The Gemini model is temporarily experiencing high demand. Please retry in a few seconds.';
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    code,
    message: friendlyMessage,
    isTransient,
    isQuota,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label = 'Gemini request'
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          const timeoutErr = new Error(`${label} timed out after ${timeoutMs}ms`);
          (timeoutErr as any).status = 504;
          (timeoutErr as any).code = 'TIMEOUT';
          reject(timeoutErr);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runWithGeminiRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 2,
  baseDelayMs = 450,
  timeoutMs = 25000
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await withTimeout(operation(), timeoutMs);
    } catch (error) {
      lastError = error;
      const parsed = extractGeminiError(error);
      if (!parsed.isTransient || attempt === maxAttempts) {
        throw error;
      }
      await sleep(baseDelayMs * attempt);
    }
  }
  throw lastError;
}

export async function runWithModelFallback<T>(
  primaryOp: () => Promise<T>,
  fallbackOp: () => Promise<T>,
  primaryTimeoutMs = 15000,
  fallbackTimeoutMs = 25000
): Promise<{ result: T; usedFallback: boolean }> {
  try {
    const result = await withTimeout(primaryOp(), primaryTimeoutMs, 'Primary Gemini model');
    return { result, usedFallback: false };
  } catch (primaryError) {
    const parsed = extractGeminiError(primaryError);
    // Fall back cleanly to secondary real Gemini model on 503/504 overload, timeout, or 429 quota
    if (parsed.isTransient || parsed.isQuota) {
      const result = await runWithGeminiRetry(fallbackOp, 2, 500, fallbackTimeoutMs);
      return { result, usedFallback: true };
    }
    throw primaryError;
  }
}
