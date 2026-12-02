// -----------------------------------------------------------------------------
// The app against the SDK's fake Gladys, a scripted ClickSend API and a virtual
// clock (each read moves it 1 µs).
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { App } from '../../src/app.js';
import { ACTIONS, API_BASE, SCENE_ACTION, VOICE_ACTION } from '../../src/constants.js';
import { createMemoryStore } from '../../src/store.js';
import { testClock } from './clock.js';

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const NOW = Date.parse('2026-11-14T09:00:00Z');
export const KEY = 'TestKey-0123456789abcdefSECRET';
export const USER = 'tester@example.com';

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

let seq = 0;
/** A ClickSend answer to a send of one message, with its `status`. */
export const answer = (status = 'SUCCESS', { parts = 1, to = '+61411111111' } = {}) =>
  json({
    http_code: 200,
    response_code: 'SUCCESS',
    response_msg: 'Messages queued for delivery.',
    data: {
      total_price: 0.07,
      total_count: 1,
      queued_count: status === 'SUCCESS' ? 1 : 0,
      messages: [
        {
          direction: 'out',
          to,
          body: 'x',
          message_id: `BF7AD270-0DE2-418B-B606-${String((seq += 1)).padStart(12, '0')}`,
          message_parts: parts,
          message_price: '0.0700',
          status,
        },
      ],
      _currency: { currency_name_short: 'EUR' },
    },
  });
export const accepted = (parts = 1) => answer('SUCCESS', { parts });

/** A fetch failure like undici's: `code` on the cause, or a timeout. */
export function fetchError(kind) {
  if (kind === 'timeout') {
    const err = new Error('The operation was aborted due to timeout');
    err.name = 'TimeoutError';
    return err;
  }
  const err = new TypeError('fetch failed');
  err.cause = Object.assign(new Error(kind), { code: kind });
  return err;
}

/**
 * ClickSend: `api.handler(request)` returns a Response, or a string naming a
 * failure ('timeout', 'ECONNRESET', 'ENOTFOUND'…); none = accepted.
 */
export function createApi() {
  const api = { requests: [], handler: undefined, inFlight: 0, peak: 0 };
  api.sends = () => api.requests.filter((r) => r.method === 'POST');
  api.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const request = {
      url: String(url),
      path: `${u.pathname}${u.search}`,
      method: init.method,
      headers: init.headers ?? {},
      body: init.body ? JSON.parse(init.body) : undefined,
      init,
    };
    api.requests.push(request);
    api.inFlight += 1;
    api.peak = Math.max(api.peak, api.inFlight);
    try {
      if (u.origin !== API_BASE) return new Response('nope', { status: 404 });
      const out = api.handler ? await api.handler(request) : undefined;
      if (typeof out === 'string') throw fetchError(out);
      if (out instanceof Response) return out;
      if (request.method === 'POST') return accepted();
      return json({
        http_code: 200,
        response_code: 'SUCCESS',
        data: { balance: '12.5000', _currency: { currency_name_short: 'EUR' } },
      });
    } finally {
      api.inFlight -= 1;
    }
  };
  return api;
}

export const BASE_CONFIG = {
  username: USER,
  api_key: KEY,
  recipients: '+33 6 12 34 56 78, +44 7700 900123',
};
/** The numbers of BASE_CONFIG, as ClickSend receives them. */
export const FR = '+33612345678';
export const UK = '+447700900123';

export async function setup({
  config = BASE_CONFIG,
  store = createMemoryStore(),
  now = NOW,
  start = true,
  handler,
  getConfig,
} = {}) {
  const gladys = createFakeGladys({ selector: 'clicksend', config });
  if (getConfig) gladys.getConfig = getConfig;
  const clock = testClock({ start: now });
  const api = createApi();
  api.handler = handler;
  const lines = [];
  const log = (...args) => lines.push(args.map(String).join(' '));
  let random = 0;
  const app = new App({
    gladys,
    logger: { info: log, warn: log, error: log, debug: log },
    now: clock.now,
    monotonic: clock.monotonic,
    timers: clock.timers,
    store,
    fetchImpl: api.fetch,
    random: (n) => String((random += 1)).padStart(n * 2, 'a'),
  });
  gladys.onSceneAction(SCENE_ACTION, (fields) => app.sceneSend(fields));
  gladys.onSceneAction(VOICE_ACTION, (fields) => app.voiceCall(fields));
  gladys.onAction(ACTIONS.TEST, (fields) => app.testSend(fields));
  gladys.onAction(ACTIONS.CHECK, () => app.checkAccount());
  gladys.onConfigUpdated((c) => app.configUpdated(c));
  gladys.on('connected', () => app.connected());
  const wait = async (ms) => {
    await clock.advance(ms);
    await app.idle();
  };
  if (start) {
    await gladys.connect();
    await wait(0);
  }
  /** The scene action, as Gladys runs it: resolves the ack. */
  const scene = (fields) => gladys.fake.sceneAction(SCENE_ACTION, fields);
  const call = (fields) => gladys.fake.sceneAction(VOICE_ACTION, fields);
  return { app, gladys, clock, store, api, wait, lines, scene, call };
}

/** Everything the module wrote outside the API: logs, statuses, /data. */
export function leaked({ lines, gladys, store }) {
  return [
    ...lines,
    JSON.stringify(gladys.fake.connectionStatuses),
    JSON.stringify(store.data ?? {}),
  ].join('\n');
}
