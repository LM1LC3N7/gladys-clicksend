// -----------------------------------------------------------------------------
// The only network code: one HTTPS request to ClickSend, with a timeout, the
// module's User-Agent, `Accept: application/json`, HTTP Basic auth, no
// redirect followed, and an answer read up to a bound.
//
// Every failure says whether the message may have left (`sent`):
//   - 'no'    : nothing was taken (a 400, 401, 403, 404 or 422, a 4xx with
//               an application code ClickSend documents as a refusal, a
//               redirect, a name or connection refused before the request
//               left, a message status that ClickSend documents as refused);
//   - 'maybe' : the request may have reached ClickSend (a timeout, a
//               connection cut, a 5xx, any other 4xx (408, 409, 413, 418,
//               a relay's 499...), a 200 that does not read or carries a
//               status this module does not know). Such a send is never tried
//               again: a second try could be a second paid message.
// The credentials travel in the Authorization header only; no message here
// ever contains them, nor a phone number, nor what ClickSend answered word
// for word.
// -----------------------------------------------------------------------------

import { API_BASE, HTTP_TIMEOUT, MAX_ANSWER_BYTES, USER_AGENT } from './constants.js';

export class SendError extends Error {
  /**
   * `code`: 'refused' (401 or INVALID_CREDENTIALS), 'credit', 'forbidden' (403),
   * 'invalid' (400), 'recipient', 'country', 'throttled', 'sender', 'account',
   * 'rate_limited' (429), 'server' (5xx), 'http' (other status), 'redirect',
   * 'timeout', 'network', 'too_large', 'unreadable', 'unknown_status'.
   */
  constructor(code, { status, sent = 'no', retryAfter, detail } = {}) {
    super(status ? `ClickSend answered ${status} (${code})` : `ClickSend request failed (${code})`);
    this.name = 'SendError';
    this.code = code;
    this.status = status;
    this.sent = sent;
    this.retryAfter = retryAfter;
    this.detail = detail;
  }
}

/**
 * Application codes ClickSend documents for a message it did not take (no
 * charge): `response_code` of the answer or `status` of one message.
 */
export const REFUSED_CODES = {
  INVALID_CREDENTIALS: 'refused',
  MISSING_CREDENTIALS: 'refused',
  INSUFFICIENT_CREDIT: 'credit',
  INVALID_RECIPIENT: 'recipient',
  COUNTRY_NOT_ENABLED: 'country',
  THROTTLED: 'throttled',
  INVALID_SENDER_ID: 'sender',
  ACCOUNT_NOT_ACTIVATED: 'account',
  EMPTY_MESSAGE: 'invalid',
  INVALID_LANG: 'invalid',
  INVALID_VOICE: 'invalid',
  MISSING_REQUIRED_FIELDS: 'invalid',
  TOO_MANY_RECIPIENTS: 'invalid',
};

/** Connection failures that happen before the request is written: nothing left. */
const BEFORE_SENDING =
  /^(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|EADDRNOTAVAIL|UND_ERR_CONNECT_TIMEOUT|ERR_TLS_|CERT_|DEPTH_ZERO|SELF_SIGNED|UNABLE_TO_|ERR_SSL_)/;

/** Retry-After (seconds or an HTTP date) -> milliseconds, undefined when absent or invalid. */
export function retryAfterMs(value, now) {
  if (typeof value !== 'string' || value.length > 64) return undefined;
  if (/^\d+$/.test(value.trim())) return Number(value) * 1000;
  if (!/^[A-Za-z]{3}, /.test(value)) return undefined;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
}

/** The body as text, refused past `limit` bytes (read in chunks, never whole). */
export async function readBounded(response, limit) {
  const tooLarge = () => new SendError('too_large', { status: response.status });
  const declared = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel?.().catch(() => {});
    throw tooLarge();
  }
  if (!response.body?.getReader) {
    const text = await response.text();
    if (Buffer.byteLength(text) > limit) throw tooLarge();
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** An application code ("INVALID_RECIPIENT"), never free text. */
export const appCode = (value) =>
  typeof value === 'string' && /^[A-Z][A-Z0-9_]{2,59}$/.test(value) ? value : undefined;

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function failure(err, sentIfUnknown) {
  if (err instanceof SendError) return err;
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return new SendError('timeout', { sent: sentIfUnknown });
  }
  const code = String(err?.cause?.code ?? err?.code ?? '');
  return new SendError('network', { sent: BEFORE_SENDING.test(code) ? 'no' : sentIfUnknown });
}

/** The Authorization header of Basic auth (RFC 7617, UTF-8). */
export const basicAuth = (username, apiKey) =>
  `Basic ${Buffer.from(`${username}:${apiKey}`, 'utf8').toString('base64')}`;

/**
 * One request. Resolves `{ status, json }` (json undefined when a 2xx body does
 * not read); throws a SendError otherwise. `body` marks a send: a failure
 * whose outcome is unknown is then `sent: 'maybe'`.
 */
export async function request(
  path,
  {
    username,
    apiKey,
    body,
    fetchImpl = globalThis.fetch,
    now = Date.now,
    timeout = HTTP_TIMEOUT,
    limit = MAX_ANSWER_BYTES,
  },
) {
  const post = body !== undefined;
  const unknown = post ? 'maybe' : 'no';
  const headers = {
    'User-Agent': USER_AGENT,
    Accept: 'application/json',
    Authorization: basicAuth(username, apiKey),
  };
  if (post) headers['Content-Type'] = 'application/json';
  const signal = AbortSignal.timeout(Math.max(1, timeout));
  let response;
  try {
    response = await fetchImpl(`${API_BASE}${path}`, {
      method: post ? 'POST' : 'GET',
      headers,
      body: post ? JSON.stringify(body) : undefined,
      signal,
      redirect: 'manual',
    });
  } catch (err) {
    throw failure(err, unknown);
  }
  const { status } = response;
  if (status >= 200 && status < 300) {
    // Taken: an answer that does not read never turns it into "not sent".
    let json;
    try {
      json = parse(await readBounded(response, limit));
    } catch (err) {
      if (!(err instanceof SendError)) throw failure(err, unknown);
      json = undefined;
    }
    return { status, json };
  }
  let text = '';
  try {
    if (status >= 400 && status < 500) text = await readBounded(response, 4096);
    else await response.body?.cancel?.().catch(() => {});
  } catch {
    text = '';
  }
  const code = appCode(parse(text)?.response_code);
  if (status >= 300 && status < 400) throw new SendError('redirect', { status });
  if (status === 401) throw new SendError('refused', { status, detail: code });
  if (status === 429) {
    const served = Date.parse(response.headers?.get?.('date') ?? '');
    throw new SendError('rate_limited', {
      status,
      retryAfter: retryAfterMs(
        response.headers?.get?.('retry-after'),
        Number.isFinite(served) ? served : now(),
      ),
    });
  }
  // A 5xx to a send: ClickSend may have taken it before failing.
  if (status >= 500) throw new SendError('server', { status, sent: unknown });
  // A 4xx with a refusal code of ClickSend: refused before sending.
  if (code && REFUSED_CODES[code]) {
    throw new SendError(REFUSED_CODES[code], { status, detail: code });
  }
  if (status === 403) throw new SendError('forbidden', { status, detail: code });
  if (status === 400) throw new SendError('invalid', { status, detail: code });
  if (status === 404 || status === 422) throw new SendError('http', { status, detail: code });
  // Any other 4xx (408, 409, 413, 418, a relay's 499...) is not documented as a
  // refusal: the message may have left.
  throw new SendError('http', { status, detail: code, sent: unknown });
}

/**
 * The outcome of a 2xx answer to a send of ONE message: `{ id, parts, price }`
 * when ClickSend took it, else a SendError (`sent: 'no'` only for a status it
 * documents as refused; anything unknown or unreadable is `sent: 'maybe'`).
 */
export function readSendAnswer(json, status) {
  const message = Array.isArray(json?.data?.messages) ? json.data.messages[0] : undefined;
  const messageStatus = appCode(message?.status);
  const responseCode = appCode(json?.response_code);
  if (messageStatus === 'SUCCESS') {
    const id =
      typeof message.message_id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(message.message_id)
        ? message.message_id
        : undefined;
    const parts = Number(message.message_parts);
    return { id, parts: Number.isInteger(parts) && parts >= 1 && parts <= 20 ? parts : undefined };
  }
  const code = messageStatus ?? responseCode;
  if (code && REFUSED_CODES[code]) {
    throw new SendError(REFUSED_CODES[code], { status, detail: code });
  }
  throw new SendError(json === undefined ? 'unreadable' : 'unknown_status', {
    status,
    sent: 'maybe',
    detail: code,
  });
}
