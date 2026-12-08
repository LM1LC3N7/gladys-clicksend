# ClickSend for Gladys Assistant

**Unofficial**, not affiliated with ClickSend. Never tested with a real ClickSend
account yet: the API format comes from the public ClickSend REST v3
documentation and the models of its official MIT SDK (read on 2026-12-02); the
tests run against a fake server built from them.

A Gladys Assistant external integration that sends SMS, and optionally
text-to-speech calls, from your scenes through your own
[ClickSend](https://www.clicksend.com/) account, paid from your ClickSend
credit. Send only: nothing is received.

- Two scene actions, "Send an SMS (ClickSend)" and "Call (ClickSend)" (calls
  off by default): a text, some of the allowed numbers (or all), and the
  outputs `sent`, `not_sent`, `message_ids`, `truncated`.
- Two buttons: "Check the account" (no message) and "Send a test SMS".
- Messages only to the numbers listed in the configuration (international
  format, 10 at most), read again before each request.
- No message at any other time. Caps per rolling 24 hours of billed SMS (1 to 200) and of calls (1 to 50), kept across a restart while `/data` reads and
  writes (otherwise 2 SMS per 24 hours at most, and no call); never a second try of a message that may have left; one request at a
  time; a pause after a 429 or a 5xx; credentials refused for sending never
  used again by a scene.
- Numbers masked in the logs; GSM 7-bit or Unicode chosen per text, with an
  optional "simplify accents" mode and a maximum number of parts per message.

API: `https://rest.clicksend.com/v3/sms/send`, `/v3/voice/send` and
`/v3/account` (HTTP Basic auth: username and API key), documented on
[developers.clicksend.com](https://developers.clicksend.com/docs/).

Guides: [English](docs/en.md) · [Français](docs/fr.md).

## Development

```bash
npm install
npm test                 # node --test, virtual clock and a scripted API
npm run lint && npm run format:check
node scripts/mutants.mjs # mutation check of the guards (use memcap)
```

Requires Gladys 5.1.0 or later. Licence: Apache-2.0 (`LICENSE`); notices in
`THIRD_PARTY_NOTICES.md`.

ClickSend and its logo are trademarks of ClickSend Pty Ltd. This integration is unofficial and is not affiliated with, endorsed or sponsored by ClickSend Pty Ltd.
