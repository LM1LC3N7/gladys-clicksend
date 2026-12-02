// -----------------------------------------------------------------------------
// The configuration typed in Gladys, read strictly. An option out of its
// bounds is brought back inside them; an empty or unreadable one takes its
// default. The credentials, the sender and the numbers are checked here; what
// is wrong is said by a code (`issues`), never by echoing the value.
// -----------------------------------------------------------------------------

import { ACCENT_MODES, BOUNDS, CONFIG, DEFAULTS, VOICE_GENDERS, VOICE_LANGS } from './constants.js';
import { PhoneError, parseRecipients } from './phone.js';

/** A strict integer option: '' or text = the default; a decimal refused; bounded. */
export function integerOption(raw, key) {
  const [min, max] = BOUNDS[key];
  let n;
  if (typeof raw === 'number') n = raw;
  else if (typeof raw === 'string' && /^\s*-?\d+\s*$/.test(raw)) n = Number(raw);
  if (!Number.isInteger(n)) return DEFAULTS[key];
  return Math.min(max, Math.max(min, n));
}

/** Printable ASCII only, 8 to 200 characters: never CR, LF, a control or a space. */
export const validKey = (key) => typeof key === 'string' && /^[\x21-\x7e]{8,200}$/.test(key);

/**
 * The ClickSend username (often an e-mail address): printable, no colon (it
 * would end the user part of Basic auth), 1 to 200 characters.
 */
export const validUsername = (name) =>
  typeof name === 'string' && /^[\x21-\x39\x3b-\x7e¡-￿]{1,200}$/.test(name);

/**
 * A sender: an alpha tag (3 to 11 letters or digits, at least one letter) or a
 * number in the international format (a dedicated or own number).
 */
export const validSender = (sender) =>
  typeof sender === 'string' &&
  ((/^[A-Za-z0-9]{3,11}$/.test(sender) && /[A-Za-z]/.test(sender)) ||
    /^\+[1-9]\d{7,14}$/.test(sender));

/** `true` only for an explicit true: anything else leaves the option off. */
const isTrue = (raw) => raw === true || raw === 'true';

export function normalizeConfig(raw = {}) {
  const issues = [];
  const username = typeof raw[CONFIG.USERNAME] === 'string' ? raw[CONFIG.USERNAME].trim() : '';
  if (!username) issues.push('no_username');
  else if (!validUsername(username)) issues.push('bad_username');
  const apiKey = typeof raw[CONFIG.API_KEY] === 'string' ? raw[CONFIG.API_KEY].trim() : '';
  if (!apiKey) issues.push('no_key');
  else if (!validKey(apiKey)) issues.push('bad_key');

  const sender = typeof raw[CONFIG.SENDER] === 'string' ? raw[CONFIG.SENDER].trim() : '';
  if (sender && !validSender(sender)) issues.push('bad_sender');

  let recipients = [];
  try {
    recipients = parseRecipients(raw[CONFIG.RECIPIENTS]);
  } catch (err) {
    if (!(err instanceof PhoneError)) throw err;
    issues.push('bad_recipients');
  }
  if (!recipients.length && !issues.includes('bad_recipients')) issues.push('no_recipients');

  const accents = ACCENT_MODES.includes(raw[CONFIG.ACCENTS])
    ? raw[CONFIG.ACCENTS]
    : DEFAULTS[CONFIG.ACCENTS];
  const voiceLang = Object.hasOwn(VOICE_LANGS, raw[CONFIG.VOICE_LANG] ?? '')
    ? raw[CONFIG.VOICE_LANG]
    : DEFAULTS[CONFIG.VOICE_LANG];
  let voiceGender = VOICE_GENDERS.includes(raw[CONFIG.VOICE_GENDER])
    ? raw[CONFIG.VOICE_GENDER]
    : DEFAULTS[CONFIG.VOICE_GENDER];
  // A language with one voice only: that one (ClickSend refuses the other).
  if (VOICE_LANGS[voiceLang] !== 'both') voiceGender = VOICE_LANGS[voiceLang];
  const bad = (code) => issues.includes(code);
  return {
    username: bad('bad_username') ? '' : username,
    apiKey: bad('bad_key') ? '' : apiKey,
    sender: bad('bad_sender') ? '' : sender,
    recipients,
    maxPerDay: integerOption(raw[CONFIG.MAX_PER_DAY], CONFIG.MAX_PER_DAY),
    maxParts: integerOption(raw[CONFIG.MAX_PARTS], CONFIG.MAX_PARTS),
    accents,
    voice: isTrue(raw[CONFIG.VOICE]),
    maxCalls: integerOption(raw[CONFIG.MAX_CALLS], CONFIG.MAX_CALLS),
    voiceLang,
    voiceGender,
    issues,
  };
}

/** The credentials as one value (for the refusal mark and change detection). */
export const credentialsOf = (config) => `${config.username}\n${config.apiKey}`;
