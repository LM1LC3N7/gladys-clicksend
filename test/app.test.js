import { test } from 'node:test';
import assert from 'node:assert/strict';
import { App, keyMark } from '../src/app.js';
import { USER_AGENT } from '../src/constants.js';
import { credentialsOf, normalizeConfig } from '../src/config.js';
import { createMemoryStore } from '../src/store.js';
import {
  BASE_CONFIG,
  FR,
  HOUR,
  KEY,
  MINUTE,
  NOW,
  SECOND,
  UK,
  USER,
  accepted,
  answer,
  json,
  leaked,
  setup,
} from './helpers/app.js';

const status = (gladys) => gladys.fake.connectionStatus;
const sendsOf = (store) => store.data?.sends ?? [];
const DAY = 24 * HOUR;
/** One allowed number: one request per scene action. */
const ONE = { ...BASE_CONFIG, recipients: '+33 6 12 34 56 78' };
const VOICE = { ...BASE_CONFIG, voice_calls: true };
const CREDS = credentialsOf(normalizeConfig(BASE_CONFIG));

test('nothing is sent at start, on a reconnection nor on a configuration change', async () => {
  const ctx = await setup();
  await ctx.gladys.fake.configUpdated({ ...BASE_CONFIG, max_sms_per_day: 5 });
  await ctx.gladys.disconnect();
  await ctx.gladys.connect();
  await ctx.wait(2 * DAY);
  assert.equal(ctx.api.requests.length, 0);
  assert.equal(status(ctx.gladys).connected, true);
  assert.match(status(ctx.gladys).message.fr, /5 SMS par 24 heures au plus, appels désactivés/);
  await ctx.app.stop();
});

test('a scene sends to every allowed number, with the documented request', async () => {
  const ctx = await setup();
  const ack = await ctx.scene({ text: 'Alarm: intrusion in the living room' });
  assert.equal(ack.success, true, ack.error);
  assert.equal(ack.data.outputs.sent, 2);
  assert.equal(ack.data.outputs.not_sent, 0);
  assert.equal(ack.data.outputs.truncated, false);
  assert.match(ack.data.outputs.message_ids, /^[0-9A-F-]{36},[0-9A-F-]{36}$/);
  const [r] = ctx.api.requests;
  assert.equal(r.url, 'https://rest.clicksend.com/v3/sms/send');
  assert.equal(r.method, 'POST');
  assert.equal(
    r.headers.Authorization,
    `Basic ${Buffer.from(`${USER}:${KEY}`).toString('base64')}`,
  );
  assert.equal(r.headers.Accept, 'application/json');
  assert.equal(r.headers['Content-Type'], 'application/json');
  assert.equal(r.headers['User-Agent'], USER_AGENT);
  assert.equal(r.init.redirect, 'manual');
  assert.ok(r.init.signal, 'a timeout');
  assert.deepEqual(r.body, {
    messages: [{ source: 'gladys', to: FR, body: 'Alarm: intrusion in the living room' }],
  });
  assert.deepEqual(
    ctx.api.sends().map((s) => s.body.messages[0].to),
    [FR, UK],
  );
  await ctx.app.stop();
});

test('the numbers of the action must be allowed; a subset is sent once each; sender set', async () => {
  const ctx = await setup({ config: { ...BASE_CONFIG, sender: 'MyHouse' } });
  const ack = await ctx.scene({
    text: 'Window open',
    recipients: '0044 7700 900123; +447700900123',
  });
  assert.equal(ack.success, true, ack.error);
  assert.equal(ack.data.outputs.sent, 1, 'duplicates sent once');
  assert.deepEqual(ctx.api.sends()[0].body.messages[0], {
    source: 'gladys',
    to: UK,
    body: 'Window open',
    from: 'MyHouse',
  });
  for (const [recipients, pattern] of [
    ['+33 7 98 76 54 32', /not among the allowed numbers/],
    [`${UK}, +33798765432`, /not among the allowed numbers/],
    ['06 12 34 56 78', /without its country code/],
    ['+12', /does not read/],
  ]) {
    const refused = await ctx.scene({ text: 'x', recipients });
    assert.equal(refused.success, false, recipients);
    assert.match(refused.error, pattern);
    assert.doesNotMatch(refused.error, /798765|612345/, 'a number is never echoed');
  }
  assert.equal(ctx.api.sends().length, 1, 'nothing sent to a number outside the list');
  await ctx.app.stop();
});

test('a number removed from the list while its job waits is not sent', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const ctx = await setup({
    handler: async () => {
      await gate;
      return undefined;
    },
  });
  const pending = ctx.scene({ text: 'x' });
  await ctx.clock.advance(0);
  await ctx.gladys.fake.configUpdated(ONE);
  release();
  const ack = await pending;
  assert.equal(ack.data.outputs.sent, 1);
  assert.equal(ack.data.outputs.not_sent, 1);
  assert.deepEqual(
    ctx.api.sends().map((s) => s.body.messages[0].to),
    [FR],
  );
  await ctx.app.stop();
});

test('accents simplified on demand: the text stays GSM 7-bit', async () => {
  const ctx = await setup({ config: { ...ONE, accents: 'simplify' } });
  await ctx.scene({ text: 'Fenêtre de l’entrée « ouverte » – Noël' });
  assert.equal(ctx.api.sends()[0].body.messages[0].body, 'Fenetre de l\'entrée " ouverte " - Noel');
  await ctx.app.stop();
});

test('a text too long is cut to the maximum number of parts, and said', async () => {
  const ctx = await setup({ config: { ...ONE, max_parts: 2 } });
  const ack = await ctx.scene({ text: 'a'.repeat(1000) });
  assert.equal(ack.data.outputs.truncated, true);
  const text = ctx.api.sends()[0].body.messages[0].body;
  assert.equal(text.length, 306);
  assert.ok(text.endsWith('...'));
  await ctx.app.stop();
});

test('refused before any request: credentials, sender, list, empty text', async () => {
  for (const [config, fields, pattern] of [
    [{ ...BASE_CONFIG, username: '' }, { text: 'x' }, /no username/],
    [{ ...BASE_CONFIG, username: 'a:b' }, { text: 'x' }, /username does not read/],
    [{ ...BASE_CONFIG, api_key: undefined }, { text: 'x' }, /no API key/],
    [{ ...BASE_CONFIG, api_key: 'key with space' }, { text: 'x' }, /API key does not read/],
    [{ ...BASE_CONFIG, sender: 'My House!' }, { text: 'x' }, /sender/],
    [{ ...BASE_CONFIG, recipients: '' }, { text: 'x' }, /no allowed number/],
    [{ ...BASE_CONFIG, recipients: '0612345678' }, { text: 'x' }, /allowed numbers .* do not read/],
    [{ ...BASE_CONFIG, recipients: '0612345678' }, { text: 'x', recipients: UK }, /do not read/],
    [BASE_CONFIG, { text: ' \u0007 \n ' }, /text is empty/],
  ]) {
    const ctx = await setup({ config });
    const ack = await ctx.scene(fields);
    assert.equal(ack.success, false, JSON.stringify(fields));
    assert.match(ack.error, pattern);
    assert.match(ack.error, /^Nothing sent: .* \| Rien envoyé : /);
    assert.doesNotMatch(ack.error, /0612|7700/, 'a number is never echoed');
    assert.equal(ctx.api.requests.length, 0);
    assert.equal(status(ctx.gladys).connected, fields.text === 'x' ? false : true);
    await ctx.app.stop();
  }
});

test('the daily cap counts billed parts over 24 hours, then frees them', async () => {
  const ctx = await setup({ config: { ...ONE, max_sms_per_day: 5 } });
  assert.equal((await ctx.scene({ text: 'one' })).success, true);
  await ctx.wait(10 * HOUR);
  // 200 GSM characters: 2 SMS.
  assert.equal((await ctx.scene({ text: 'b'.repeat(200) })).data.outputs.sent, 1);
  assert.equal((await ctx.scene({ text: 'three' })).success, true);
  const refused = await ctx.scene({ text: 'four, but two SMS'.padEnd(170, '.') });
  assert.equal(refused.success, false);
  assert.match(refused.error, /cap of SMS per 24 hours/);
  assert.equal((await ctx.scene({ text: 'four' })).success, true, 'one part still fits');
  assert.equal((await ctx.scene({ text: 'five' })).success, false);
  assert.equal(ctx.api.sends().length, 4);
  // The first SMS leaves the window 24 hours after it was sent.
  await ctx.wait(14 * HOUR - SECOND);
  assert.equal((await ctx.scene({ text: 'five' })).success, false, 'not one second early');
  await ctx.wait(2 * SECOND);
  assert.equal((await ctx.scene({ text: 'five' })).success, true);
  await ctx.app.stop();
});

test('the cap counts what ClickSend billed when it says more parts', async () => {
  const ctx = await setup({ config: { ...ONE, max_sms_per_day: 3 }, handler: () => accepted(3) });
  assert.equal((await ctx.scene({ text: 'short' })).success, true);
  const ack = await ctx.scene({ text: 'again' });
  assert.equal(ack.success, false);
  assert.match(ack.error, /cap/);
  await ctx.app.stop();
});

test('the cap survives a restart through /data; a future date counts as now', async () => {
  const store = createMemoryStore({
    sends: [
      { wall: NOW - 25 * HOUR, parts: 5, kind: 'sms' },
      { wall: NOW - 23 * HOUR, parts: 1, kind: 'sms' },
      { wall: NOW + 10 * HOUR, parts: 1, kind: 'sms' },
      { wall: NOW - HOUR, parts: 1, kind: 'voice' },
    ],
  });
  const ctx = await setup({ store, config: { ...ONE, max_sms_per_day: 3 } });
  assert.equal((await ctx.scene({ text: 'a' })).success, true);
  assert.equal((await ctx.scene({ text: 'b' })).success, false, '2 kept + 1 = 3, the call apart');
  // The SMS of 23 hours ago leaves the window one hour later.
  await ctx.wait(61 * MINUTE);
  assert.equal((await ctx.scene({ text: 'c' })).success, true);
  assert.ok(sendsOf(store).every((s) => s.wall <= ctx.clock.now()));
  await ctx.app.stop();
});

test('an entry of /data of unknown kind counts in both caps', async () => {
  const store = createMemoryStore({ sends: [{ wall: NOW - HOUR, parts: 1 }] });
  const ctx = await setup({
    store,
    config: { ...VOICE, recipients: FR, max_sms_per_day: 1, max_calls_per_day: 1 },
  });
  assert.match((await ctx.scene({ text: 'a' })).error, /cap of SMS/);
  assert.match((await ctx.call({ text: 'a' })).error, /cap of calls/);
  assert.equal(ctx.api.requests.length, 0);
  await ctx.app.stop();
});

test('a send that may have left is never tried again, and stays counted', async () => {
  for (const failure of ['timeout', 'ECONNRESET', 500, 'empty200', 'unknown', 'big200', 'cut200']) {
    const ctx = await setup({
      config: { ...BASE_CONFIG, max_sms_per_day: 2 },
      handler: () => {
        if (typeof failure === 'number') return json({}, failure);
        if (failure === 'empty200') return new Response('', { status: 200 });
        if (failure === 'big200') return new Response('x'.repeat(100_000), { status: 200 });
        if (failure === 'cut200')
          return new Response('{"data":{"messages":[{"sta', { status: 200 });
        if (failure === 'unknown') return answer('SOMETHING_NEW');
        return failure;
      },
    });
    const ack = await ctx.scene({ text: 'x' });
    assert.equal(ack.success, false);
    assert.match(ack.error, /without confirmation/);
    assert.match(ack.error, /not tried again/);
    assert.equal(
      ctx.api.sends().length,
      1,
      `${failure}: one request, the second number left alone`,
    );
    assert.equal(sendsOf(ctx.store).length, 1, `${failure}: counted in the cap`);
    ctx.api.handler = undefined;
    await ctx.wait(7 * HOUR);
    assert.equal(ctx.api.sends().length, 1, `${failure}: never sent again by itself`);
    await ctx.app.stop();
  }
});

test('a send that surely did not leave gives its slot back', async () => {
  for (const failure of ['ENOTFOUND', 'ECONNREFUSED', 'CERT_HAS_EXPIRED', 'INVALID_RECIPIENT']) {
    const ctx = await setup({
      config: { ...ONE, max_sms_per_day: 1 },
      handler: () => (failure === 'INVALID_RECIPIENT' ? answer(failure) : failure),
    });
    const ack = await ctx.scene({ text: 'x' });
    assert.equal(ack.success, false);
    assert.match(ack.error, /not sent/);
    assert.doesNotMatch(ack.error, /without confirmation/);
    ctx.api.handler = undefined;
    assert.equal((await ctx.scene({ text: 'y' })).success, true, `${failure}: the slot is free`);
    await ctx.app.stop();
  }
});

test('a refused number does not stop the next one; a redirect sends nothing', async () => {
  for (const code of ['INVALID_RECIPIENT', 'COUNTRY_NOT_ENABLED', 'THROTTLED']) {
    const ctx = await setup({
      handler: (r) => (r.body.messages[0].to === FR ? answer(code) : undefined),
    });
    const ack = await ctx.scene({ text: 'x' });
    assert.equal(ack.success, true);
    assert.equal(ack.data.outputs.sent, 1);
    assert.equal(ack.data.outputs.not_sent, 1);
    assert.equal(ctx.api.sends().length, 2, code);
    assert.doesNotMatch(leaked(ctx), /33612345678/);
    await ctx.app.stop();
  }
  const ctx = await setup({
    handler: () => new Response(null, { status: 302, headers: { location: 'https://x' } }),
  });
  const redirected = await ctx.scene({ text: 'x' });
  assert.equal(redirected.success, false);
  assert.match(redirected.error, /redirect/);
  assert.equal(ctx.api.sends().length, 1);
  await ctx.app.stop();
});

test('a 400 with an application code is read; without one it is "refused by ClickSend"', async () => {
  const ctx = await setup({
    config: ONE,
    handler: () => json({ http_code: 400, response_code: 'INVALID_RECIPIENT' }, 400),
  });
  assert.match((await ctx.scene({ text: 'x' })).error, /INVALID_RECIPIENT/);
  ctx.api.handler = () => json({ response_code: 'bad thing <script>' }, 400);
  const plain = await ctx.scene({ text: 'x' });
  assert.match(plain.error, /refused by ClickSend \(400\)/);
  assert.doesNotMatch(leaked(ctx), /script/);
  await ctx.app.stop();
});

test('5xx: a pause of 60 s, doubled on repeat, kept in /data across a restart', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: ONE, handler: () => json({}, 503) });
  await ctx.scene({ text: 'x' });
  assert.equal(status(ctx.gladys).connected, false);
  assert.match(status(ctx.gladys).message.en, /failing \(5xx\).*before 09:01 UTC/);
  const paused = await ctx.scene({ text: 'x' });
  assert.match(paused.error, /pause/);
  assert.equal(ctx.api.sends().length, 1);
  await ctx.wait(61 * SECOND);
  assert.equal(status(ctx.gladys).connected, true, 'the status says when the pause ends');
  await ctx.scene({ text: 'x' });
  assert.equal(ctx.api.sends().length, 2);
  assert.equal(store.data.pause.streak, 2);
  // A restart 70 s later: still paused (120 s), without a request.
  await ctx.app.stop();
  const again = await setup({ store, config: ONE, now: ctx.clock.now() + 70 * SECOND });
  assert.match((await again.scene({ text: 'x' })).error, /pause/, 'the second pause is 120 s');
  assert.equal(again.api.requests.length, 0);
  await again.wait(51 * SECOND);
  assert.equal((await again.scene({ text: 'x' })).success, true);
  assert.equal(again.store.data.pause.streak, 0, 'a success resets the growth');
  await again.app.stop();
});

test('429: Retry-After followed within 60 s .. 6 h', async () => {
  for (const [header, expected] of [
    ['120', 120 * SECOND],
    ['1', 60 * SECOND],
    ['999999', 6 * HOUR],
    [undefined, 60 * SECOND],
  ]) {
    const ctx = await setup({
      config: ONE,
      handler: () => json({}, 429, header ? { 'retry-after': header } : {}),
    });
    await ctx.scene({ text: 'x' });
    ctx.api.handler = undefined;
    await ctx.wait(expected - SECOND);
    assert.match((await ctx.scene({ text: 'x' })).error, /pause/, `${header}: still paused`);
    await ctx.wait(2 * SECOND);
    assert.equal((await ctx.scene({ text: 'x' })).success, true, `${header}: resumed`);
    await ctx.app.stop();
  }
});

test('401 on a send: never sent again by a scene; a button success lifts it', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, handler: () => json({ http_code: 401 }, 401) });
  const ack = await ctx.scene({ text: 'x' });
  assert.match(ack.error, /refused \(401\)/);
  assert.equal(ctx.api.sends().length, 1, 'the second recipient is not tried');
  assert.equal(status(ctx.gladys).connected, false);
  assert.match(status(ctx.gladys).message.en, /refused the username or the API key/);
  assert.equal(store.data.refused.length, 2);
  for (const mark of store.data.refused) assert.match(mark, /^[0-9a-f]{2}$/);
  ctx.api.handler = undefined;
  assert.match((await ctx.scene({ text: 'x' })).error, /refused/);
  assert.equal(ctx.api.sends().length, 1);
  // A restart remembers it.
  await ctx.app.stop();
  const again = await setup({ store });
  assert.match((await again.scene({ text: 'x' })).error, /refused/);
  assert.equal(again.api.requests.length, 0);
  // The check button's success lifts it.
  const check = await again.gladys.fake.action('check_account', {});
  assert.match(check.data.message.en, /accepted the username and the key\. Balance: 12\.50 EUR/);
  assert.equal(store.data.refused, null);
  assert.equal((await again.scene({ text: 'x' })).success, true);
  await again.app.stop();
});

test('INVALID_CREDENTIALS in a 200 answer is a refusal too', async () => {
  const ctx = await setup({
    handler: () => json({ http_code: 200, response_code: 'INVALID_CREDENTIALS' }),
  });
  assert.match((await ctx.scene({ text: 'x' })).error, /refused/);
  assert.equal(ctx.api.sends().length, 1);
  assert.ok(ctx.store.data.refused);
  await ctx.app.stop();
});

test('new credentials during the run are always tried, even if both marks match', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, handler: () => json({}, 401) });
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  // Find a new key whose two 8-bit marks collide with the refused ones.
  const { salt, refused } = store.data;
  let other;
  for (let i = 0; !other; i += 1) {
    const creds = credentialsOf(normalizeConfig({ ...BASE_CONFIG, api_key: `${KEY}-${i}` }));
    if (keyMark(salt, creds, 'a') === refused[0] && keyMark(salt, creds, 'b') === refused[1]) {
      other = `${KEY}-${i}`;
    }
  }
  await ctx.gladys.fake.configUpdated({ ...BASE_CONFIG, api_key: other });
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  assert.equal(store.data.refused, null);
  assert.equal(status(ctx.gladys).connected, true);
  // A new username alone is new credentials too.
  ctx.api.handler = () => json({}, 401);
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  await ctx.gladys.fake.configUpdated({ ...BASE_CONFIG, api_key: other, username: 'other' });
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  // The same credentials saved again (no change) keep a refusal.
  ctx.api.handler = () => json({}, 401);
  await ctx.scene({ text: 'x' });
  await ctx.gladys.fake.configUpdated({ ...BASE_CONFIG, api_key: other, username: 'other' });
  ctx.api.handler = undefined;
  assert.match((await ctx.scene({ text: 'x' })).error, /refused/);
  await ctx.app.stop();
});

test('after a restart, a key matching one mark only is tried', async () => {
  const salt = 'd'.repeat(32);
  const refused = [keyMark(salt, CREDS, 'a'), keyMark(salt, CREDS, 'b')];
  let other;
  for (let i = 0; !other; i += 1) {
    const creds = credentialsOf(normalizeConfig({ ...BASE_CONFIG, api_key: `${KEY}-${i}` }));
    if (keyMark(salt, creds, 'a') === refused[0] && keyMark(salt, creds, 'b') !== refused[1]) {
      other = `${KEY}-${i}`;
    }
  }
  const store = createMemoryStore({ salt, refused, sends: [] });
  const blocked = await setup({ store });
  assert.match((await blocked.scene({ text: 'x' })).error, /refused/);
  await blocked.app.stop();
  const ctx = await setup({ store, config: { ...BASE_CONFIG, api_key: other } });
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  await ctx.app.stop();
});

test('the test button tries refused credentials again, only to an allowed number', async () => {
  const ctx = await setup({ handler: () => json({}, 401) });
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  const ack = await ctx.gladys.fake.action('send_test', { phone: '+44 7700 900123' });
  assert.match(ack.data.message.en, /1 SMS accepted/);
  assert.equal(ctx.api.sends().at(-1).body.messages[0].to, UK);
  assert.equal(
    ctx.api.sends().at(-1).body.messages[0].body,
    'Gladys: test SMS from the ClickSend integration.',
  );
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  const first = await ctx.gladys.fake.action('send_test', {});
  assert.match(first.data.message.en, /1 SMS accepted/);
  assert.equal(ctx.api.sends().at(-1).body.messages[0].to, FR, 'empty: the first allowed');
  const count = ctx.api.sends().length;
  const outside = await ctx.gladys.fake.action('send_test', { phone: '+33 7 11 22 33 44' });
  assert.match(outside.data.message.en, /not among the allowed/);
  const national = await ctx.gladys.fake.action('send_test', { phone: '07 11 22 33 44' });
  assert.match(national.data.message.en, /country code/);
  assert.doesNotMatch(JSON.stringify([outside, national]), /112233/);
  assert.equal(ctx.api.sends().length, count);
  await ctx.app.stop();
});

test('check button: neither 403 nor 401 is a refusal for sending, a 5xx pauses; no message', async () => {
  const ctx = await setup({ config: ONE, handler: () => json({ http_code: 403 }, 403) });
  const ok = await ctx.gladys.fake.action('check_account', {});
  assert.match(ok.data.message.en, /accepted the username and the key; the account does not/);
  assert.equal(status(ctx.gladys).connected, true);
  ctx.api.handler = () => json({}, 401);
  const refused = await ctx.gladys.fake.action('check_account', {});
  assert.match(refused.data.message.en, /account API refused the username or the key \(401\)/);
  assert.equal(status(ctx.gladys).connected, true, 'the account route is secondary');
  assert.equal(ctx.store.data?.refused ?? null, null);
  ctx.api.handler = (r) => (r.method === 'POST' ? undefined : json({}, 401));
  assert.equal((await ctx.scene({ text: 'x' })).success, true, 'scenes still send');
  // Already refused for sending: the button does not say sending is free.
  ctx.api.handler = () => json({}, 401);
  await ctx.scene({ text: 'x' });
  const blocked = await ctx.gladys.fake.action('check_account', {});
  assert.match(blocked.data.message.en, /already refused them for sending/);
  assert.doesNotMatch(blocked.data.message.en, /does not block/);
  ctx.api.handler = (r) => (r.method === 'POST' ? undefined : json({}, 401));
  await ctx.gladys.fake.action('send_test', {});
  ctx.api.handler = () => json({}, 502);
  await ctx.gladys.fake.action('check_account', {});
  const paused = await ctx.gladys.fake.action('check_account', {});
  assert.match(paused.data.message.en, /pause/);
  const gets = ctx.api.requests.filter((r) => r.method === 'GET');
  assert.ok(gets.every((r) => r.path === '/v3/account'));
  assert.equal(gets.length, 4, 'nothing during the pause');
  assert.equal(ctx.api.sends().length, 3, 'only the scenes and the test button sent an SMS');
  await ctx.app.stop();
});

test('check button: a balance that does not read is left out', async () => {
  const ctx = await setup({
    handler: () =>
      json({ data: { balance: '1e9; drop', _currency: { currency_name_short: 'eu' } } }),
  });
  const ack = await ctx.gladys.fake.action('check_account', {});
  assert.equal(ack.data.message.en, 'ClickSend accepted the username and the key.');
  await ctx.app.stop();
});

test('credit, sender, account: the next numbers are not tried, the status says why', async () => {
  for (const [handler, pattern] of [
    [() => answer('INSUFFICIENT_CREDIT'), /INSUFFICIENT_CREDIT/],
    [() => json({ response_code: 'INSUFFICIENT_CREDIT' }, 400), /INSUFFICIENT_CREDIT/],
    [() => answer('INVALID_SENDER_ID'), /INVALID_SENDER_ID/],
    [() => answer('ACCOUNT_NOT_ACTIVATED'), /ACCOUNT_NOT_ACTIVATED/],
    [() => json({}, 403), /rights of the account/],
  ]) {
    const ctx = await setup({ handler });
    const ack = await ctx.scene({ text: 'x' });
    assert.equal(ack.success, false);
    assert.equal(ctx.api.sends().length, 1);
    assert.match(status(ctx.gladys).message.en, pattern);
    assert.equal(status(ctx.gladys).connected, false);
    assert.equal(sendsOf(ctx.store).length, 0, 'not billed: the slot is given back');
    ctx.api.handler = undefined;
    assert.equal((await ctx.scene({ text: 'x' })).success, true, 'not blocking: ClickSend decides');
    assert.equal(status(ctx.gladys).connected, true);
    await ctx.app.stop();
  }
});

test('calls: off by default, refused before any request', async () => {
  const ctx = await setup();
  const ack = await ctx.call({ text: 'Smoke in the kitchen' });
  assert.equal(ack.success, false);
  assert.match(
    ack.error,
    /^Nothing sent: calls are turned off in the configuration\./,
    'refused before the queue',
  );
  assert.equal(ctx.api.requests.length, 0);
  assert.equal(ctx.store.saves, 0, 'nothing counted');
  await ctx.app.stop();
});

test('calls: the documented request, language and voice, and their own cap', async () => {
  const ctx = await setup({
    config: { ...VOICE, voice_lang: 'fr-fr', voice_gender: 'male', max_calls_per_day: 3 },
  });
  const ack = await ctx.call({ text: 'Fumée\ndans la cuisine' });
  assert.equal(ack.success, true, ack.error);
  assert.equal(ack.data.outputs.sent, 2);
  const [r] = ctx.api.sends();
  assert.equal(r.url, 'https://rest.clicksend.com/v3/voice/send');
  assert.deepEqual(r.body, {
    messages: [
      { source: 'gladys', to: FR, body: 'Fumée, dans la cuisine', voice: 'male', lang: 'fr-fr' },
    ],
  });
  const second = await ctx.call({ text: 'x' });
  assert.equal(second.data.outputs.sent, 1);
  assert.equal(second.data.outputs.not_sent, 1);
  assert.match((await ctx.call({ text: 'x' })).error, /cap of calls per 24 hours/);
  assert.equal(ctx.api.sends().length, 3);
  assert.equal((await ctx.scene({ text: 'sms' })).success, true, 'the SMS cap is apart');
  await ctx.wait(DAY);
  assert.equal((await ctx.call({ text: 'x', recipients: UK })).success, true);
  await ctx.app.stop();
});

test('calls: a language with one voice uses it; a long text is cut to the credits', async () => {
  const ctx = await setup({
    config: { ...VOICE, recipients: FR, voice_lang: 'pt-pt', voice_gender: 'female', max_parts: 1 },
  });
  const ack = await ctx.call({ text: 'a'.repeat(400) });
  assert.equal(ack.data.outputs.truncated, true);
  const message = ctx.api.sends()[0].body.messages[0];
  assert.equal(message.voice, 'male', 'pt-pt has a male voice only');
  assert.equal(message.body.length, 300);
  await ctx.app.stop();
});

test('calls: the option turned off while the call waits sends nothing', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const ctx = await setup({
    config: VOICE,
    handler: async () => {
      await gate;
      return undefined;
    },
  });
  const first = ctx.call({ text: 'a' });
  await ctx.clock.advance(0);
  await ctx.gladys.fake.configUpdated(BASE_CONFIG);
  release();
  const ack = await first;
  assert.equal(ack.data.outputs.sent, 1, 'the call in flight finishes');
  assert.equal(ack.data.outputs.not_sent, 1);
  assert.equal(ctx.api.sends().length, 1);
  await ctx.app.stop();
});

test('one request in flight; a full queue refuses', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const ctx = await setup({
    config: { ...ONE, max_sms_per_day: 200 },
    handler: async () => {
      await gate;
      return undefined;
    },
  });
  const acks = [];
  for (let i = 0; i < 21; i += 1) acks.push(ctx.scene({ text: `n${i}` }));
  await ctx.clock.advance(0);
  release();
  const results = await Promise.all(acks);
  assert.equal(ctx.api.peak, 1);
  assert.equal(results.filter((a) => a.success).length, 20);
  assert.match(results.find((a) => !a.success).error, /waiting for their turn/);
  await ctx.app.stop();
});

test('a job whose time is over sends nothing', async () => {
  const ctx = await setup({
    handler: async () => {
      // ClickSend takes 26 s (the virtual clock moves; the real timeout is not reached):
      // 14 s are left, less than a request and its two saves need.
      await ctx.clock.advance(26 * SECOND);
      return undefined;
    },
  });
  const ack = await ctx.scene({ text: 'x' });
  assert.equal(ack.data.outputs.sent, 1);
  assert.equal(ack.data.outputs.not_sent, 1, 'the second has 14 s left: not enough');
  assert.equal(ctx.api.sends().length, 1);
  await ctx.app.stop();
});

test('getConfig failing in connected: retried, spaced, the status says it, then it works', async () => {
  let fail = 2;
  let calls = 0;
  const ctx = await setup({
    start: false,
    config: ONE,
    getConfig: async () => {
      calls += 1;
      // The first read is the SDK's own, inside connect().
      if (calls > 1 && fail > 0) {
        fail -= 1;
        throw new Error('503');
      }
      return ONE;
    },
  });
  await ctx.gladys.connect();
  await ctx.wait(0);
  assert.equal(status(ctx.gladys).connected, false);
  assert.match(status(ctx.gladys).message.en, /new try in 5 s/);
  const early = await ctx.scene({ text: 'x' });
  assert.match(early.error, /configuration is not read yet/);
  assert.equal(ctx.api.requests.length, 0);
  await ctx.wait(5 * SECOND);
  assert.match(status(ctx.gladys).message.en, /new try in 10 s/);
  await ctx.wait(10 * SECOND);
  assert.equal(calls, 4, 'SDK, app, retry at 5 s, retry at 10 s');
  assert.equal(status(ctx.gladys).connected, true);
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  await ctx.app.stop();
});

test('/data unreadable: sends go, nothing overwritten, read again every 10 s', async () => {
  const store = createMemoryStore({
    sends: [{ wall: NOW - MINUTE, parts: 1, kind: 'sms' }],
    salt: 'a'.repeat(32),
  });
  store.unreadable = true;
  const ctx = await setup({ store, config: { ...ONE, max_sms_per_day: 2 } });
  assert.match(status(ctx.gladys).message.en, /\/data is unreadable/);
  assert.equal((await ctx.scene({ text: 'a' })).success, true);
  assert.equal(store.saves, 0, 'never written over');
  store.unreadable = false;
  await ctx.wait(10 * SECOND);
  // Read back: the SMS of before plus this run's one fill the cap.
  assert.match((await ctx.scene({ text: 'b' })).error, /cap/);
  assert.equal(store.data.sends.length, 2);
  assert.equal(store.data.salt, 'a'.repeat(32));
  await ctx.app.stop();
});

test('a /data save that fails does not stop the send; the cap still holds in memory', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: { ...ONE, max_sms_per_day: 1 } });
  store.failSave = true;
  assert.equal((await ctx.scene({ text: 'a' })).success, true);
  assert.match((await ctx.scene({ text: 'b' })).error, /cap/);
  await ctx.app.stop();
});

test('stop: a queued job sends nothing, and nothing leaves afterwards', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const ctx = await setup({
    config: ONE,
    handler: async () => {
      await gate;
      return undefined;
    },
  });
  const first = ctx.scene({ text: 'a' });
  const second = ctx.scene({ text: 'b' });
  await ctx.clock.advance(0);
  const stopping = ctx.app.stop();
  release();
  await stopping;
  assert.equal((await first).success, true, 'the one in flight finishes');
  assert.match((await second).error, /integration stopped/);
  assert.equal(ctx.api.sends().length, 1);
  assert.equal(ctx.store.data.sends.length, 1, 'nothing counted nor written for the queued job');
  await ctx.wait(HOUR);
  assert.equal(ctx.api.sends().length, 1);
  assert.equal(ctx.clock.pending, 0, 'no timer left');
});

test('the credentials and whole numbers never reach the logs, the statuses nor /data', async () => {
  const ctx = await setup({
    config: VOICE,
    handler: (r) => (r.body?.messages[0].to === UK ? 'timeout' : undefined),
  });
  await ctx.scene({ text: 'secret text' });
  await ctx.call({ text: 'secret call' });
  ctx.api.handler = () => json({}, 401);
  await ctx.scene({ text: 'x' });
  await ctx.gladys.fake.action('check_account', {});
  const all = leaked(ctx);
  const auth = Buffer.from(`${USER}:${KEY}`).toString('base64');
  for (const secret of [
    KEY,
    USER,
    auth,
    '33612345678',
    '447700900123',
    '7700900123',
    'secret text',
    'secret call',
  ]) {
    assert.ok(!all.includes(secret), secret);
  }
  assert.match(all, /\+336\*+78/, 'masked numbers are logged');
  await ctx.app.stop();
});

test('the key fingerprint has 8 bits: every value is shared by many keys', () => {
  const salt = 'b'.repeat(32);
  const seen = new Map();
  for (let i = 0; i < 4096; i += 1) {
    const mark = keyMark(salt, `key-${i}`);
    assert.match(mark, /^[0-9a-f]{2}$/);
    seen.set(mark, (seen.get(mark) ?? 0) + 1);
  }
  assert.equal(seen.size, 256);
  assert.ok(Math.min(...seen.values()) >= 2, 'no mark points to one key');
  assert.notEqual(
    keyMark(salt, 'k', 'a') + keyMark(salt, 'k', 'b'),
    keyMark(salt, 'k', 'a').repeat(2),
  );
});

test('App: a send before start is refused', async () => {
  const app = new App({ gladys: {}, store: createMemoryStore(), logger: { warn() {} } });
  await assert.rejects(app.send({ text: 'x', budget: 1000 }), /config_unread/);
});

/** A memory store whose load waits for `release()` (a slow or hung /data). */
function slowStore(initial) {
  const store = createMemoryStore(initial);
  const load = store.load;
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  store.release = release;
  store.load = async () => {
    await gate;
    return load();
  };
  return store;
}

test('a send waits for the first /data read: a slow read does not bypass the cap', async () => {
  const store = slowStore({
    sends: [1, 2, 3].map((i) => ({ wall: NOW - i * MINUTE, parts: 1, kind: 'sms' })),
  });
  const ctx = await setup({ store, config: { ...ONE, max_sms_per_day: 3 } });
  const pending = ctx.scene({ text: 'x' });
  await ctx.clock.advance(2 * SECOND);
  store.release();
  const ack = await pending;
  assert.match(ack.error, /cap/);
  assert.equal(ctx.api.requests.length, 0);
  await ctx.app.stop();
});

test('a /data read that hangs: unreadable after 3 s (status), sends go, written when it ends', async () => {
  const store = slowStore({ sends: [{ wall: NOW - MINUTE, parts: 1, kind: 'sms' }] });
  const ctx = await setup({ store, config: { ...ONE, max_sms_per_day: 5 } });
  const pending = ctx.scene({ text: 'x' });
  await ctx.clock.advance(3200);
  const ack = await pending;
  assert.equal(ack.success, true, ack.error);
  assert.match(status(ctx.gladys).message.en, /\/data is unreadable/);
  assert.equal(store.saves, 0, 'nothing written over a /data not read');
  await ctx.wait(30 * SECOND);
  assert.equal(ctx.api.sends().length, 1);
  store.release();
  await ctx.wait(0);
  await ctx.wait(0);
  assert.equal(store.data.sends.length, 2, 'the send of this run is written with the old one');
  assert.doesNotMatch(status(ctx.gladys).message.en, /unreadable/);
  await ctx.app.stop();
});

test('the send is written to /data before its request leaves (a crash keeps it counted)', async () => {
  const store = createMemoryStore();
  let seen;
  const first = await setup({
    store,
    config: { ...ONE, max_sms_per_day: 1 },
    handler: () => {
      seen = store.data?.sends?.length;
      return new Promise(() => {}); // the process dies during the request
    },
  });
  first.scene({ text: 'x' });
  await first.clock.advance(0);
  await first.clock.advance(0);
  assert.equal(seen, 1, 'counted in /data when the request left');
  const again = await setup({ store, config: { ...ONE, max_sms_per_day: 1 } });
  assert.match((await again.scene({ text: 'y' })).error, /cap/);
  assert.equal(again.api.requests.length, 0);
  await again.app.stop();
});

test('stop during the save before a send: the request never leaves', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: ONE });
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const save = store.save;
  store.save = async (data) => {
    await gate;
    return save(data);
  };
  const pending = ctx.scene({ text: 'x' });
  await ctx.clock.advance(0);
  const stopping = ctx.app.stop();
  release();
  await stopping;
  assert.match((await pending).error, /integration stopped/);
  assert.equal(ctx.api.requests.length, 0);
});

test('the check button waits in the same queue: one request in flight, queue bounded', async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const ctx = await setup({
    config: { ...ONE, max_sms_per_day: 200 },
    handler: async () => {
      await gate;
      return undefined;
    },
  });
  const acks = [];
  for (let i = 0; i < 20; i += 1) acks.push(ctx.scene({ text: `n${i}` }));
  await ctx.clock.advance(0);
  const full = await ctx.gladys.fake.action('check_account', {});
  assert.match(full.data.message.en, /waiting for their turn/);
  release();
  await Promise.all(acks);
  let releaseLast;
  const last = new Promise((resolve) => (releaseLast = resolve));
  ctx.api.handler = async (r) => {
    if (r.method === 'POST') await last;
    return undefined;
  };
  const slow = ctx.scene({ text: 'last' });
  await ctx.clock.advance(0);
  const check = ctx.gladys.fake.action('check_account', {});
  await ctx.clock.advance(0);
  assert.equal(ctx.api.requests.filter((r) => r.method === 'GET').length, 0, 'waits its turn');
  releaseLast();
  await Promise.all([slow, check]);
  assert.equal(ctx.api.peak, 1);
  assert.equal(ctx.api.requests.filter((r) => r.method === 'GET').length, 1);
  await ctx.app.stop();
});

test('a refusal seen before /data is read is kept under the salt of /data', async () => {
  const store = createMemoryStore({ salt: 'c'.repeat(32), refused: null, sends: [] });
  store.unreadable = true;
  const ctx = await setup({ store, handler: () => json({}, 401) });
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  store.unreadable = false;
  await ctx.wait(10 * SECOND);
  assert.equal(store.data.salt, 'c'.repeat(32));
  assert.deepEqual(store.data.refused, [
    keyMark('c'.repeat(32), CREDS, 'a'),
    keyMark('c'.repeat(32), CREDS, 'b'),
  ]);
  assert.match((await ctx.scene({ text: 'x' })).error, /refused/);
  await ctx.app.stop();
});

test('a /data write that fails is said in the status, and cleared by the next success', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: ONE });
  store.failSave = true;
  await ctx.scene({ text: 'x' });
  await ctx.wait(0);
  assert.match(status(ctx.gladys).message.en, /could not be written/);
  assert.equal(status(ctx.gladys).connected, true);
  store.failSave = false;
  await ctx.scene({ text: 'y' });
  await ctx.wait(0);
  assert.doesNotMatch(status(ctx.gladys).message.en, /written/);
  await ctx.app.stop();
});

test('calls: the option turned off during the save before the request: no call', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: { ...VOICE, recipients: FR } });
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const save = store.save;
  store.save = async (data) => {
    await gate;
    return save(data);
  };
  const pending = ctx.call({ text: 'x' });
  await ctx.clock.advance(0);
  await ctx.gladys.fake.configUpdated({ ...BASE_CONFIG, recipients: FR });
  release();
  const ack = await pending;
  assert.equal(ack.success, false);
  assert.match(ack.error, /calls are turned off/);
  assert.equal(ctx.api.requests.length, 0);
  await ctx.app.stop();
});

test('a send with /data neither read nor being read is refused (no request)', async () => {
  const api = [];
  const app = new App({
    gladys: { setConnectionStatus: async () => {} },
    store: createMemoryStore(),
    logger: { info() {}, warn() {} },
    fetchImpl: async (...args) => {
      api.push(args);
      return accepted();
    },
  });
  app.running = true;
  app.config = normalizeConfig(BASE_CONFIG);
  await assert.rejects(app.send({ text: 'x', budget: 30_000 }), /data_pending/);
  assert.equal(api.length, 0);
  app.running = false;
});

test('/data unreadable: 2 SMS per 24 h at most, no call, the status says it; a restart keeps it', async () => {
  const store = createMemoryStore({ sends: [], salt: 'a'.repeat(32) });
  store.unreadable = true;
  const config = { ...VOICE, recipients: FR, max_sms_per_day: 20 };
  for (let run = 0; run < 2; run += 1) {
    const ctx = await setup({ store, config });
    assert.match(status(ctx.gladys).message.en, /2 SMS per 24 hours at most leave, and no call/);
    assert.match(status(ctx.gladys).message.fr, /2 SMS par 24 heures au plus/);
    assert.equal((await ctx.scene({ text: 'a' })).success, true);
    assert.equal((await ctx.scene({ text: 'b' })).success, true);
    const third = await ctx.scene({ text: 'c' });
    assert.equal(third.success, false);
    assert.match(third.error, /\/data is unreadable or could not be written/);
    assert.match((await ctx.call({ text: 'x' })).error, /no call/);
    assert.equal(ctx.api.sends().length, 2, `run ${run}: the spare budget, never the cap`);
    // A 2-part text does not fit in what is left either; 24 hours later, the budget is back.
    await ctx.wait(24 * HOUR);
    assert.equal((await ctx.scene({ text: 'd' })).success, true);
    assert.equal(store.saves, 0, 'never written over');
    await ctx.app.stop();
  }
});

test('cap 2, /data unreadable, restart: the spare budget never adds to sends already kept', async () => {
  const store = createMemoryStore();
  const config = { ...ONE, max_sms_per_day: 2 };
  const first = await setup({ store, config });
  assert.equal((await first.scene({ text: 'a' })).success, true);
  assert.equal((await first.scene({ text: 'b' })).success, true);
  await first.app.stop();
  // Restart with /data unreadable, then read again: the 2 SMS kept fill the cap.
  store.unreadable = true;
  const ctx = await setup({ store, config, now: NOW + MINUTE });
  store.unreadable = false;
  await ctx.wait(10 * SECOND);
  assert.match((await ctx.scene({ text: 'c' })).error, /cap/);
  assert.equal(ctx.api.sends().length, 0);
  await ctx.app.stop();
});

test('a /data save that fails: 2 SMS at most, no call, until a save works again', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: { ...VOICE, recipients: FR, max_sms_per_day: 20 } });
  // A send saved before counts in the cap, never in the spare budget.
  assert.equal((await ctx.scene({ text: 'saved' })).success, true);
  store.failSave = true;
  assert.equal((await ctx.call({ text: 'x' })).success, false);
  assert.equal(ctx.api.requests.length, 1, 'no call when its count cannot be kept');
  assert.equal((await ctx.scene({ text: 'a' })).success, true);
  assert.equal((await ctx.scene({ text: 'b' })).success, true);
  const third = await ctx.scene({ text: 'c' });
  assert.match(third.error, /could not be written: 2 SMS per 24 hours at most, no call/);
  assert.equal(ctx.api.sends().length, 3);
  await ctx.wait(0);
  assert.match(status(ctx.gladys).message.en, /could not be written: until it is, 2 SMS/);
  store.failSave = false;
  assert.equal((await ctx.scene({ text: 'd' })).success, true, 'saved again: normal caps');
  assert.equal((await ctx.call({ text: 'e' })).success, true);
  assert.equal(store.data.sends.length, 5, 'the sends of the failed saves are written now');
  await ctx.app.stop();
});

test('/data really missing at the first start: the normal caps', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: { ...ONE, max_sms_per_day: 20 } });
  for (const text of ['a', 'b', 'c', 'd']) assert.equal((await ctx.scene({ text })).success, true);
  assert.equal(store.data.sends.length, 4);
  await ctx.app.stop();
});

test('/data entries that do not read count as sends of now; a list of sends that does not read: unreadable', async () => {
  const store = createMemoryStore({
    sends: [{ wall: 'x', parts: 1, kind: 'sms' }, { wall: NOW - MINUTE, parts: 0 }, null],
  });
  const ctx = await setup({
    store,
    config: { ...VOICE, recipients: FR, max_sms_per_day: 3, max_calls_per_day: 3 },
  });
  assert.match((await ctx.scene({ text: 'a' })).error, /cap of SMS/);
  assert.match((await ctx.call({ text: 'a' })).error, /cap of calls/);
  await ctx.wait(24 * HOUR);
  assert.equal((await ctx.scene({ text: 'b' })).success, true, 'counted as of the start');
  await ctx.app.stop();
  const big = createMemoryStore({ sends: [{ wall: NOW - MINUTE, parts: 99, kind: 'sms' }] });
  const capped = await setup({ store: big, config: { ...ONE, max_sms_per_day: 20 } });
  assert.match((await capped.scene({ text: 'a' })).error, /cap/, '99 parts count 20');
  await capped.app.stop();
  for (const sends of ['x', undefined]) {
    const odd = createMemoryStore({ sends, salt: 'b'.repeat(32) });
    const run = await setup({ store: odd, config: { ...ONE, max_sms_per_day: 20 } });
    assert.match(status(run.gladys).message.en, /\/data is unreadable/);
    await run.scene({ text: 'a' });
    assert.equal(odd.saves, 0, 'never written over');
    await run.app.stop();
  }
});

test('a 4xx that is not a documented refusal may have left: counted, never sent again', async () => {
  for (const code of [418, 408, 413, 409]) {
    const ctx = await setup({
      config: { ...BASE_CONFIG, max_sms_per_day: 3 },
      handler: () => json({}, code),
    });
    const ack = await ctx.scene({ text: 'x' });
    assert.equal(ack.success, false);
    assert.match(ack.error, /without confirmation/, `${code}`);
    assert.equal(ctx.api.sends().length, 1, `${code}: the second number left alone`);
    assert.equal(sendsOf(ctx.store).length, 1, `${code}: counted`);
    ctx.api.handler = undefined;
    await ctx.wait(7 * HOUR);
    assert.equal(ctx.api.sends().length, 1, `${code}: never sent again`);
    await ctx.app.stop();
  }
  for (const code of [404, 422]) {
    const ctx = await setup({
      config: { ...ONE, max_sms_per_day: 1 },
      handler: () => json({}, code),
    });
    assert.doesNotMatch((await ctx.scene({ text: 'x' })).error, /without confirmation/);
    ctx.api.handler = undefined;
    assert.equal((await ctx.scene({ text: 'y' })).success, true, `${code}: the slot is free`);
    await ctx.app.stop();
  }
});

test('recipients of another type than text are refused, never "every number"', async () => {
  const ctx = await setup();
  for (const recipients of [[FR], 12, { to: FR }, true]) {
    const ack = await ctx.scene({ recipients, text: 'x' });
    assert.equal(ack.success, false);
    assert.match(ack.error, /a number does not read/);
  }
  assert.equal(ctx.api.requests.length, 0);
  for (const recipients of [undefined, null, '  ']) {
    assert.equal((await ctx.scene({ recipients, text: 'x' })).data.outputs.sent, 2);
  }
  await ctx.app.stop();
});

test('the key turned invalid during the save before the request: no request', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: ONE });
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const save = store.save;
  store.save = async (data) => {
    await gate;
    return save(data);
  };
  const pending = ctx.scene({ text: 'x' });
  await ctx.clock.advance(0);
  await ctx.gladys.fake.configUpdated({ ...ONE, api_key: '' });
  release();
  const ack = await pending;
  assert.equal(ack.success, false);
  assert.match(ack.error, /no API key/);
  assert.equal(ctx.api.requests.length, 0);
  assert.equal(ctx.app.sends.length, 0, 'the slot is given back');
  await ctx.app.stop();
});

test('the cap or a pause reached during the save before the request: no request', async () => {
  const store = createMemoryStore();
  const ctx = await setup({ store, config: { ...BASE_CONFIG, max_sms_per_day: 2 } });
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const save = store.save;
  store.save = async (data) => {
    await gate;
    return save(data);
  };
  const pending = ctx.scene({ recipients: FR, text: 'x' });
  await ctx.clock.advance(0);
  await ctx.gladys.fake.configUpdated({ ...BASE_CONFIG, max_sms_per_day: 1 });
  ctx.app.sends.push({ mono: ctx.clock.monotonic(), wall: NOW, parts: 1, kind: 'sms' });
  release();
  assert.match((await pending).error, /cap of SMS/);
  assert.equal(ctx.api.requests.length, 0);
  await ctx.app.stop();
});

test('credentials changed at a reconnection lift the refusal, even if both marks match', async () => {
  let config = BASE_CONFIG;
  const store = createMemoryStore();
  const ctx = await setup({ store, handler: () => json({}, 401), getConfig: async () => config });
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  const { salt, refused } = store.data;
  let other;
  for (let i = 0; !other; i += 1) {
    const creds = credentialsOf(normalizeConfig({ ...BASE_CONFIG, api_key: `${KEY}-${i}` }));
    if (keyMark(salt, creds, 'a') === refused[0] && keyMark(salt, creds, 'b') === refused[1]) {
      other = `${KEY}-${i}`;
    }
  }
  config = { ...BASE_CONFIG, api_key: other };
  await ctx.app.connected();
  await ctx.wait(0);
  assert.equal((await ctx.scene({ text: 'x' })).success, true);
  // The same credentials read again keep a refusal.
  ctx.api.handler = () => json({}, 401);
  await ctx.scene({ text: 'x' });
  ctx.api.handler = undefined;
  await ctx.app.connected();
  assert.match((await ctx.scene({ text: 'x' })).error, /refused/);
  await ctx.app.stop();
});
