# TODO

## Before announcing

- [ ] Test with a real ClickSend account: "Check the account" (balance and
      currency), a test SMS, a scene with two allowed numbers, an alpha tag
      sender, a call in French, a 401 with a revoked key, an empty credit.
- [ ] Test on a real Gladys 5.1+: install, status, both scene actions and
      their outputs read by the next action, the two buttons.
- [ ] Turn on "Private vulnerability reporting" (SECURITY.md points there).
- [ ] Add the `gladys-assistant-integration` topic to publish in the store
      (after the first release: the store validator needs the GHCR image).
- [ ] Store field left out of the manifest: `keywords` (SMS, ClickSend, text,
      voice call, notification, alert).

## Decisions

- Version 0.1.0 set by hand (package.json, lock, manifest, `docker_image`)
  when leaving the template.
- Built on gladys-smsmode (approved, same author): queue, /data, caps, pause,
  refusal, "may have left". Differences below.
- Recipients fixed in the configuration (`recipients`, required, 10 at most):
  a scene may pick some of them, never another number; the list is read again
  just before each request. International format only (+ or 00): the module
  serves every country, a national number cannot be read without guessing.
- Caps per rolling 24 hours (not per calendar day: no time zone to choose),
  one for SMS parts (20 by default, 200 at most) and one for calls (3 by
  default, 50 at most, one per recipient whatever the credits). An entry of
  /data of unknown kind counts in both.
- Calls off by default (`voice_calls`, a boolean option, never a device
  feature), read again just before each call. Language list and the voices of
  each one from the "Allowed Languages" table of POST /v3/voice/send; a
  language with one voice uses it whatever the setting.
- One request per recipient (ClickSend takes up to 1000 messages per request):
  a timeout then leaves one message uncertain, not all of them, and the cap is
  counted message by message.
- A 2xx is "taken" only with `data.messages[0].status === "SUCCESS"`. A status
  of REFUSED_CODES (src/http.js, from the ClickSend application codes) is "not
  sent" and gives the slot back; any other status, or an answer that does not
  read, is "may have left": counted, never sent again.
- Refused credentials: two 8-bit salted fingerprints of username + key (labels
  a and b, 1 in 65 536 after a restart); during a run, any change of username
  or key lifts the refusal.
- `/v3/account` 401 is not a refusal for sending (secondary route: a
  sub-account may send without reading the account); its 403 means the
  credentials are good.
- /data unreadable, too slow, or a save that fails (review r1): a spare
  budget counted in memory, 2 SMS parts and no call per rolling 24 hours,
  instead of the caps alone (fiche §4: no paid send whose count cannot be
  kept). A restart in that state starts the spare budget again (memory only).
  A /data that does not exist yet gives the normal caps. A damaged entry
  counts as a send of now (SMS and call); a list of sends that does not read
  makes /data unreadable.
- Recipients of a scene that are not text (a list, a number) are refused;
  absent, null or blank means every allowed number.
- `source: "gladys"` in every message (shown in the ClickSend history).
- Statuses name UTC times (every country), scene errors are English first.
- No `countries` (worldwide), so `gladys_version: ">=5.1.0"`.
- CI: `timeout-minutes: 30` added to both jobs of `.github/workflows/ci.yml`.
- 2026-12-08 — Logo: permitted; no logo clause found; logo https://www.clicksend.com/img/img-shared-logo_footer.svg (site footer, shows Sinch ClickSend); holder ClickSend Pty Ltd read in the privacy notice (https://sinch-clicksend-marketing-resource.s3.ap-southeast-2.amazonaws.com/public-website/legal/ClickSend+Privacy+Notice.pdf).

## To confirm

- [ ] The HTTP status ClickSend gives to INSUFFICIENT_CREDIT, INVALID_SENDER_ID
      and the other application codes (200 with a per-message status, or a
      4xx with `response_code`): both are handled.
- [ ] Whether ClickSend answers 429 at all, and with a Retry-After (no rate
      limit is published for REST v3).
- [ ] Whether `message_parts` is in the answer of /v3/voice/send (an object
      in the SDK model; only SMS parts raise the cap).
- [ ] The format of `balance` in /v3/account (a string in the SDK model; a
      number is read too).
- [ ] Whether the 401 of /v3/account can happen with credentials that may
      send (sub-account rights).
- [ ] Whether ClickSend cuts an SMS past some length of its own (the module
      sends 10 parts at most).
- [ ] How ClickSend splits a text with a GSM extended character (`€`, `[`,
      `{`…, 2 septets) on the boundary of a part: one part more may be billed
      than `partsOf` computes; the cap is raised only by ClickSend's answer.
- [ ] Which 4xx ClickSend really answers to a send: only 400, 401, 403, 404,
      422 and the documented application codes give the slot back; any other
      4xx is "may have left".

## Ideas

- A `communication` channel (send-only, `contact_schema` per user) once the
  core lets a channel refuse the system messages.
- Scheduled sending (`schedule`) and delivery reports (needs an inbound
  webhook, Gladys Plus).
- MMS, fax or post: other ClickSend products, out of scope.

## Next patch

- Review r2 minors (`_lots/lot26/reviews/clicksend-r2.md`): a 422 gives the place back although the ClickSend docs do not list it as a certain refusal (make it `maybe` unless the docs confirm it); a late refusal leaves its entry in /data until the next save (safe side).
- `test/realclock.test.js`: `budget: 55_000` at ×9600 leaves ~5.7 ms of real time, so under load the first send is refused "time" and the test crashes on `requests[0]` (seen in bird-sms r1 and clickatell r1). Give a real budget (e.g. `6 * 60 * 60_000`) and assert the sends happened before reading them. Test only, no effect on users.
