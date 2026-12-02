import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  credentialsOf,
  integerOption,
  normalizeConfig,
  validKey,
  validSender,
  validUsername,
} from '../src/config.js';

test('integer options: strict, bounded, defaults on anything else', () => {
  assert.equal(integerOption(50, 'max_sms_per_day'), 50);
  assert.equal(integerOption('50', 'max_sms_per_day'), 50);
  assert.equal(integerOption(0, 'max_sms_per_day'), 1);
  assert.equal(integerOption(-5, 'max_sms_per_day'), 1);
  assert.equal(integerOption(1e9, 'max_sms_per_day'), 200);
  assert.equal(integerOption('', 'max_sms_per_day'), 20, "'' is not 0");
  assert.equal(integerOption(null, 'max_sms_per_day'), 20);
  assert.equal(integerOption(2.5, 'max_sms_per_day'), 20, 'a decimal is refused');
  assert.equal(integerOption('2.5', 'max_parts'), 3);
  assert.equal(integerOption(NaN, 'max_parts'), 3);
  assert.equal(integerOption(11, 'max_parts'), 10);
  assert.equal(integerOption(99, 'max_calls_per_day'), 50);
  assert.equal(integerOption('', 'max_calls_per_day'), 3);
});

test('username, key and sender checks', () => {
  assert.ok(validKey('HCfnKCEcZygB-mDS76IhOOhxh'));
  for (const bad of ['short', 'with space key', 'line\nbreak-key', 'clé-accentuée-xx']) {
    assert.ok(!validKey(bad), bad);
  }
  assert.ok(validUsername('name@example.com'));
  assert.ok(validUsername('José'));
  for (const bad of ['a:b', 'a b', 'a\nb', '', 'x'.repeat(201), 'a\u0085b']) {
    assert.ok(!validUsername(bad), JSON.stringify(bad));
  }
  for (const good of ['MyHouse', 'Home2', 'abc', '+61411111111'])
    assert.ok(validSender(good), good);
  for (const bad of ['ab', '123', 'My House', 'TwelveLetter', '+0612345678', '+12', 'é-maison']) {
    assert.ok(!validSender(bad), bad);
  }
});

test('normalizeConfig: issues by code, never the value; calls off unless true', () => {
  const c = normalizeConfig({
    username: ' user@example.com ',
    api_key: ' HCfnKCEcZygBmDS76 ',
    recipients: '+33612345678',
  });
  assert.deepEqual(c.issues, []);
  assert.equal(c.username, 'user@example.com');
  assert.equal(c.apiKey, 'HCfnKCEcZygBmDS76');
  assert.deepEqual(c.recipients, ['+33612345678']);
  assert.equal(c.voice, false);
  assert.equal(c.voiceLang, 'en-us');
  assert.equal(c.voiceGender, 'female');
  assert.equal(credentialsOf(c), 'user@example.com\nHCfnKCEcZygBmDS76');
  for (const v of ['1', 1, 'yes', {}, null]) {
    assert.equal(normalizeConfig({ voice_calls: v }).voice, false, String(v));
  }
  assert.equal(normalizeConfig({ voice_calls: 'true' }).voice, true);
  const bad = normalizeConfig({
    username: 'a:b',
    api_key: 'bad key',
    sender: 'x y',
    recipients: '0612345678',
    voice_lang: '__proto__',
    voice_gender: 'robot',
  });
  assert.deepEqual(bad.issues.sort(), ['bad_key', 'bad_recipients', 'bad_sender', 'bad_username']);
  assert.equal(bad.apiKey, '');
  assert.equal(bad.username, '');
  assert.equal(bad.voiceLang, 'en-us');
  assert.equal(bad.voiceGender, 'female');
  assert.deepEqual(normalizeConfig({}).issues.sort(), ['no_key', 'no_recipients', 'no_username']);
  assert.equal(
    normalizeConfig({ voice_lang: 'sv-se', voice_gender: 'male' }).voiceGender,
    'female',
  );
});
