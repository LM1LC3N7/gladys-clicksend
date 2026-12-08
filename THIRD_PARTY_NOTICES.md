# Third-party notices

This integration is licensed under the Apache License 2.0 (see `LICENSE`). Its
code is its own: no third-party code is copied or ported.

## ClickSend REST API v3

At run time the integration calls the ClickSend REST API v3:
`https://rest.clicksend.com/v3/sms/send` to send an SMS,
`https://rest.clicksend.com/v3/voice/send` to make a text-to-speech call and
`https://rest.clicksend.com/v3/account` to read the balance, with the username
and API key of the user's own ClickSend account. The request and answer formats
come from the public ClickSend documentation (`https://developers.clicksend.com/docs/`)
and from the model documentation of the official SDK `ClickSend/clicksend-nodejs-v2`
7.0.0 (MIT License, Copyright (c) 2026 ClickSend Pty Ltd), read on 2026-12-02 to
learn the field names only; nothing of either is shipped in this repository nor
in the Docker image. Using the API is subject to the ClickSend terms of the
user's account. "ClickSend" is a name of its owner, used here only to say which
service is called.

## Runtime dependency

- `@gladysassistant/integration-sdk` (Apache-2.0), the Gladys SDK.

ClickSend and its logo are trademarks of ClickSend Pty Ltd. This integration is unofficial and is not affiliated with, endorsed or sponsored by ClickSend Pty Ltd.
