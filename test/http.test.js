import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SendError,
  basicAuth,
  readBounded,
  readSendAnswer,
  request,
  retryAfterMs,
} from '../src/http.js';
import { USER_AGENT } from '../src/constants.js';
import { fetchError, json } from './helpers/app.js';

const call = (out, { get = false, seen } = {}) =>
  request('/v3/sms/send', {
    username: 'user@example.com',
    apiKey: 'k'.repeat(20),
    body: get ? undefined : { x: 1 },
    fetchImpl: async (url, init) => {
      seen?.push({ url, init });
      if (typeof out === 'string') throw fetchError(out);
      return out;
    },
    now: () => Date.parse('2026-11-14T09:00:00Z'),
  });

test('Retry-After: seconds or an HTTP date, nothing else', () => {
  const now = Date.parse('2026-11-14T09:00:00Z');
  assert.equal(retryAfterMs('120', now), 120_000);
  assert.equal(retryAfterMs('Sat, 14 Nov 2026 09:05:00 GMT', now), 300_000);
  assert.equal(retryAfterMs('Sat, 14 Nov 2026 08:00:00 GMT', now), 0);
  for (const bad of [undefined, '', '-5', '1.5', '2026-11-14', 'x'.repeat(100)]) {
    assert.equal(retryAfterMs(bad, now), undefined, String(bad));
  }
});

test('a body larger than the bound is cut before being read whole', async () => {
  const declared = new Response('x', { headers: { 'content-length': '999999' } });
  await assert.rejects(readBounded(declared, 100), { code: 'too_large' });
  let pulled = 0;
  const stream = new ReadableStream({
    pull(controller) {
      pulled += 1;
      controller.enqueue(new Uint8Array(1000));
      if (pulled > 1000) controller.close();
    },
  });
  await assert.rejects(readBounded(new Response(stream), 5000), { code: 'too_large' });
  assert.ok(pulled < 20, `stopped early (${pulled} chunks)`);
  assert.equal(await readBounded(new Response('{"a":1}'), 100), '{"a":1}');
});

test('each status says whether the message may have left', async () => {
  for (const [out, code, sent] of [
    ['timeout', 'timeout', 'maybe'],
    ['ECONNRESET', 'network', 'maybe'],
    ['ENOTFOUND', 'network', 'no'],
    ['ECONNREFUSED', 'network', 'no'],
    ['CERT_HAS_EXPIRED', 'network', 'no'],
    [json({}, 500), 'server', 'maybe'],
    [json({}, 503), 'server', 'maybe'],
    [json({}, 401), 'refused', 'no'],
    [json({}, 403), 'forbidden', 'no'],
    [json({}, 400), 'invalid', 'no'],
    [json({}, 404), 'http', 'no'],
    [json({}, 429), 'rate_limited', 'no'],
    [json({ response_code: 'INSUFFICIENT_CREDIT' }, 400), 'credit', 'no'],
    [json({ response_code: 'INVALID_SENDER_ID' }, 403), 'sender', 'no'],
    [new Response(null, { status: 301, headers: { location: 'https://x' } }), 'redirect', 'no'],
  ]) {
    await assert.rejects(call(out), (err) => {
      assert.ok(err instanceof SendError);
      assert.equal(err.code, code, String(out?.status ?? out));
      assert.equal(err.sent, sent, String(out?.status ?? out));
      return true;
    });
  }
  // A GET never "may have left".
  await assert.rejects(call('timeout', { get: true }), { code: 'timeout', sent: 'no' });
  await assert.rejects(call(json({}, 502), { get: true }), { code: 'server', sent: 'no' });
});

test('a 2xx resolves even when its body does not read', async () => {
  assert.deepEqual(await call(json({ a: 1 })), { status: 200, json: { a: 1 } });
  assert.deepEqual(await call(new Response('{', { status: 200 })), {
    status: 200,
    json: undefined,
  });
  const big = new Response('x'.repeat(100_000), { status: 200 });
  assert.deepEqual(await call(big), { status: 200, json: undefined });
});

test('readSendAnswer: SUCCESS, documented refusals, anything else may have left', () => {
  const one = (status, extra = {}) => ({
    response_code: 'SUCCESS',
    data: { messages: [{ status, message_id: 'BF7AD270-0DE2-418B', message_parts: 2, ...extra }] },
  });
  assert.deepEqual(readSendAnswer(one('SUCCESS'), 200), { id: 'BF7AD270-0DE2-418B', parts: 2 });
  assert.deepEqual(
    readSendAnswer(one('SUCCESS', { message_id: 'a b<', message_parts: '99' }), 200),
    { id: undefined, parts: undefined },
  );
  for (const [status, code] of [
    ['INVALID_RECIPIENT', 'recipient'],
    ['COUNTRY_NOT_ENABLED', 'country'],
    ['THROTTLED', 'throttled'],
    ['INSUFFICIENT_CREDIT', 'credit'],
    ['INVALID_SENDER_ID', 'sender'],
    ['ACCOUNT_NOT_ACTIVATED', 'account'],
  ]) {
    assert.throws(() => readSendAnswer(one(status), 200), { code, sent: 'no', detail: status });
  }
  assert.throws(() => readSendAnswer({ response_code: 'INVALID_CREDENTIALS' }, 200), {
    code: 'refused',
    sent: 'no',
  });
  for (const body of [
    one('QUEUED'),
    one('lowercase'),
    { response_code: 'SUCCESS', data: {} },
    { response_code: 'SUCCESS', data: { messages: [] } },
    {},
  ]) {
    assert.throws(() => readSendAnswer(body, 200), { code: 'unknown_status', sent: 'maybe' });
  }
  assert.throws(() => readSendAnswer(undefined, 200), { code: 'unreadable', sent: 'maybe' });
});

test('a 4xx gives its application code only, never its free text', async () => {
  await assert.rejects(
    call(json({ response_code: 'INVALID_RECIPIENT', response_msg: 'bad +33612345678' }, 400)),
    (err) => {
      assert.equal(err.code, 'recipient');
      assert.equal(err.detail, 'INVALID_RECIPIENT');
      assert.doesNotMatch(`${err.message} ${err.detail}`, /3361/);
      return true;
    },
  );
  await assert.rejects(call(json({ response_code: 'free text here' }, 400)), (err) => {
    assert.equal(err.detail, undefined);
    return true;
  });
});

test('a 429 carries Retry-After, read against the server date', async () => {
  await assert.rejects(call(json({}, 429, { 'retry-after': '90' })), { retryAfter: 90_000 });
  await assert.rejects(
    call(
      json({}, 429, {
        'retry-after': 'Sat, 14 Nov 2026 10:02:00 GMT',
        date: 'Sat, 14 Nov 2026 10:00:00 GMT',
      }),
    ),
    { retryAfter: 120_000 },
  );
});

test('headers: Basic auth, JSON both ways, User-Agent; GET without a body', async () => {
  const seen = [];
  await call(json({}), { seen });
  await call(json({}), { seen, get: true });
  const [post, get] = seen;
  assert.equal(post.url, 'https://rest.clicksend.com/v3/sms/send');
  assert.equal(post.init.method, 'POST');
  assert.equal(post.init.headers.Authorization, basicAuth('user@example.com', 'k'.repeat(20)));
  assert.equal(
    basicAuth('user@example.com', 'k'.repeat(20)),
    `Basic ${Buffer.from(`user@example.com:${'k'.repeat(20)}`).toString('base64')}`,
  );
  assert.equal(post.init.headers['User-Agent'], USER_AGENT);
  assert.equal(post.init.headers.Accept, 'application/json');
  assert.equal(post.init.headers['Content-Type'], 'application/json');
  assert.equal(post.init.body, '{"x":1}');
  assert.equal(post.init.redirect, 'manual');
  assert.equal(get.init.method, 'GET');
  assert.equal(get.init.body, undefined);
  assert.equal(get.init.headers['Content-Type'], undefined);
});

test('a 4xx body is read up to 4 KB only', async () => {
  let pulled = 0;
  const stream = new ReadableStream({
    pull(controller) {
      pulled += 1;
      controller.enqueue(new TextEncoder().encode('{"response_code":"X",' + ' '.repeat(1000)));
      if (pulled > 10_000) controller.close();
    },
  });
  await assert.rejects(call(new Response(stream, { status: 400 })), { code: 'invalid' });
  assert.ok(pulled < 20, `stopped early (${pulled} chunks)`);
});
