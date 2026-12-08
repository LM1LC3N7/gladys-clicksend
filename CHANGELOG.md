# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [0.1.2] - 2026-12-08

### Changed

- Cover: the official logo of ClickSend (with its trademark notice)

## [0.1.1] - 2026-12-03

### Added

- The scene action "Send an SMS (ClickSend)": a text to some or all of the
  allowed numbers, through the ClickSend REST API v3; outputs `sent`,
  `not_sent`, `message_ids` and `truncated`.
- The scene action "Call (ClickSend)": a text-to-speech call to the allowed
  numbers, off by default (`voice_calls`), with its language and voice and its
  own cap of calls per 24 hours.
- The buttons "Check the account" (no message sent) and "Send a test SMS".
- Allowed numbers (international format, 10 at most): no message goes
  anywhere else; the list and the call option are read again before each
  request.
- Caps per rolling 24 hours: billed SMS (1 to 200, 20 by default) and calls (1
  to 50, 3 by default), kept in `/data` across a restart; a maximum number of
  parts per message (1 to 10, the text cut beyond); GSM 7-bit or Unicode
  chosen per text, accents kept or simplified.
- No second try of a message that may have left (timeout, cut connection,
  5xx, an answer that does not read); one request at a time; a pause after a
  429 (Retry-After, 60 s to 6 h) or a 5xx (60 s, doubled, 6 h at most);
  refused credentials (401, `INVALID_CREDENTIALS`) never used again by a scene
  until they change or a button succeeds; ClickSend refusal codes read per
  message.
- Numbers masked in the logs; the username and the key never logged nor kept
  in `/data`.
- `THIRD_PARTY_NOTICES.md`, shipped in the image with `LICENSE`.

[Unreleased]: https://github.com/LM1LC3N7/gladys-clicksend/compare/v0.1.2...HEAD
[0.1.2]: https://github.com/LM1LC3N7/gladys-clicksend/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/LM1LC3N7/gladys-clicksend/releases/tag/v0.1.1
