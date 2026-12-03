// -----------------------------------------------------------------------------
// Keys of the manifest, bounds and delays. The manifest keys are forever: a
// renamed key is a removed key for every scene and configuration using it.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

/** The version of this integration, from package.json (copied in the image). */
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export const VERSION = pkg.version;
export const USER_AGENT = `gladys-clicksend/${VERSION} (+https://github.com/LM1LC3N7/gladys-clicksend)`;

/**
 * The ClickSend REST API v3 (https://developers.clicksend.com/docs/, and the
 * models of the official MIT SDK ClickSend/clicksend-nodejs-v2 7.0.0, read on
 * 2026-12-02). HTTP Basic auth: the account username and an API key.
 */
export const API_BASE = 'https://rest.clicksend.com';
export const SMS_PATH = '/v3/sms/send';
export const VOICE_PATH = '/v3/voice/send';
export const ACCOUNT_PATH = '/v3/account';
/** `source` of every message: shown in the ClickSend history. */
export const SOURCE = 'gladys';

export const CONFIG = {
  USERNAME: 'username',
  API_KEY: 'api_key',
  RECIPIENTS: 'recipients',
  SENDER: 'sender',
  MAX_PER_DAY: 'max_sms_per_day',
  MAX_PARTS: 'max_parts',
  ACCENTS: 'accents',
  VOICE: 'voice_calls',
  MAX_CALLS: 'max_calls_per_day',
  VOICE_LANG: 'voice_lang',
  VOICE_GENDER: 'voice_gender',
};

export const ACTIONS = { CHECK: 'check_account', TEST: 'send_test' };
export const SCENE_ACTION = 'send_sms';
export const VOICE_ACTION = 'voice_call';

/** Defaults, mirrored by the manifest (test/manifest.test.js ties them). */
export const DEFAULTS = {
  [CONFIG.MAX_PER_DAY]: 20,
  [CONFIG.MAX_PARTS]: 3,
  [CONFIG.ACCENTS]: 'keep',
  [CONFIG.VOICE]: false,
  [CONFIG.MAX_CALLS]: 3,
  [CONFIG.VOICE_LANG]: 'en-us',
  [CONFIG.VOICE_GENDER]: 'female',
};
/** Integer bounds [min, max] of the numeric options. */
export const BOUNDS = {
  [CONFIG.MAX_PER_DAY]: [1, 200],
  [CONFIG.MAX_PARTS]: [1, 10],
  [CONFIG.MAX_CALLS]: [1, 50],
};
export const ACCENT_MODES = ['keep', 'simplify'];

/**
 * Text-to-speech languages of ClickSend (POST /v3/voice/send, "Allowed
 * Languages") and the voices each one has: `both` = female and male.
 */
export const VOICE_LANGS = {
  'en-us': 'both',
  'en-au': 'both',
  'en-gb': 'both',
  'en-in': 'female',
  'de-de': 'both',
  'es-es': 'both',
  'es-us': 'both',
  'fr-ca': 'female',
  'fr-fr': 'both',
  'it-it': 'both',
  'da-dk': 'both',
  'nl-nl': 'both',
  'nb-no': 'female',
  'pl-pl': 'both',
  'pt-pt': 'male',
  'pt-br': 'both',
  'ro-ro': 'female',
  'ru-ru': 'both',
  'sv-se': 'female',
  'tr-tr': 'female',
};
export const VOICE_GENDERS = ['female', 'male'];

/** At most this many numbers in the configured list. */
export const MAX_RECIPIENTS = 10;
/** The window of the daily caps (rolling), in ms. */
export const CAP_WINDOW = 24 * 60 * 60_000;

/** One request, from the first byte to the last byte of the answer. */
export const HTTP_TIMEOUT = 10_000;
/** The answers read are small: anything larger is cut. */
export const MAX_ANSWER_BYTES = 64 * 1024;
/**
 * Scene action budget: the manifest's timeout_seconds (60 s) counts from the
 * moment the scene reaches the action, Gladys' own wait for the connection
 * (up to 15 s) included: 40 s here leave that room.
 */
export const SCENE_BUDGET = 40_000;
/** Test button budget: under the manifest's timeout_seconds (30 s). */
export const BUTTON_BUDGET = 25_000;
/** Jobs waiting for their turn (one request in flight at a time). */
export const MAX_QUEUE = 20;

/** Pause after a 429 or a 5xx: Retry-After when given, bounded, growing on repeat. */
export const PAUSE_MIN = 60_000;
export const PAUSE_MAX = 6 * 60 * 60_000;

/** /data: a read taking longer counts as unreadable (read again every 10 s). */
export const LOAD_TIMEOUT = 3_000;
/** /data: read again every 10 s while unreadable; a save never waits longer than this. */
export const STORE_RETRY = 10_000;
export const SAVE_TIMEOUT = 3_000;
export const STATUS_TIMEOUT = 4_000;
export const MAX_STATE_BYTES = 64 * 1024;
/**
 * Spare budget while /data is unreadable or a save fails: a send past it is
 * refused, since its count could not survive a restart. Counted in memory over
 * the same rolling 24 hours (SMS parts; no call at all).
 */
export const SPARE_SMS = 2;
export const SPARE_CALLS = 0;
/** Sends remembered for the caps (at most 200 SMS and 50 calls per 24 h). */
export const MAX_SENDS_KEPT = 400;

/**
 * What a request needs before the deadline: the save before it, the request,
 * the save after it, and a margin.
 */
export const SEND_MARGIN = HTTP_TIMEOUT + 2 * SAVE_TIMEOUT + 500;
