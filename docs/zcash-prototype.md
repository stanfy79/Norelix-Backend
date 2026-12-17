# Zcash shielded payment prototype

This is a testnet-only prototype. It uses `zcash-payment-service` to create a fresh unified address and ZIP-321 payment URI, and verifies the service's raw-body HMAC-SHA256 webhook with `@nerdcash/zcash-payment-client` 0.2.0. Norelix completes an intent when the scanner's cumulative `total_received` reaches the expected zatoshis. Scanner event IDs are deduplicated, and cumulative received amounts only move upward. The current webhook observation contract has `event_id`, `payment_source`, `address`, `total_received`, and `observed_at`; the separate payment status response has `state_version`. The adapter therefore does not assume a webhook `state_version` field.

The live testnet wallet spike is **pending human setup**. The mock scanner tests do not establish that a wallet can pay the generated URI or that the current testnet lightwalletd is reachable.

## Configuration

Copy the placeholder names from `.env.example` into your local `.env`; do not commit `.env`. Keep the merchant UIVK, birthday height, scanner webhook secret, and webhook encryption key in `.env` only. Never put a wallet seed or spending key on the server. `ZCASH_NETWORK` must remain `testnet`; the backend refuses any other value while Zcash is enabled.

Generate a 32-byte key for `NORELIX_WEBHOOK_ENCRYPTION_KEY` and store it persistently. It encrypts merchant callback signing secrets in MongoDB. Businesses created before this setting was configured need their secret rotated once through the existing new-secret endpoint before their outgoing webhook can be signed.

In PowerShell, generate separate local values with:

```powershell
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLower() # ZCASH_WEBHOOK_SECRET
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLower() # NORELIX_WEBHOOK_ENCRYPTION_KEY
```

For new businesses created after the encryption key is configured, the create-business response includes `webhookSecret` once. Store it securely with the merchant; it is the key used to verify `X-Norelix-Signature`.

The scanner has no authentication. The Compose file binds its port to `127.0.0.1:8787`; keep it on localhost or a private Docker network. The prototype payment routes follow the existing unauthenticated route pattern and are not ready for real merchants.

## Finish Phase 0 with real test wallets

1. Verify the current scanner release, testnet lightwalletd endpoint, wallet support, and faucet status. The current scanner README shows the Docker image and required UIVK, birthday-height, lightwalletd, and webhook environment variables. Use the [scanner integration guide](https://nerdcash.github.io/zcash-payment-service/integration.html), [deployment guide](https://nerdcash.github.io/zcash-payment-service/deployment.html), [Zcash testnet faucet](https://fauzec.com/), and [zcash-faucet project](https://forum.zcashcommunity.com/t/zcash-faucet-testnet-taz-from-your-terminal-with-npx-zcash-faucet-address/58647). Record the exact image tag, versions, and endpoint that worked.
2. Create a merchant testnet wallet and a separate customer testnet wallet. Confirm the merchant wallet exports a UIVK accepted by the scanner and supports shielded memo payments. Keep both seeds/spending keys offline. Record the merchant wallet birthday height.
3. Fund the customer wallet with testnet TAZ. Do not use mainnet funds.
4. Put the merchant UIVK, birthday height, and a newly generated shared webhook secret in local `.env`. Set `ZCASH_NETWORK=testnet` and temporarily set `ZCASH_WEBHOOK_URL=http://host.docker.internal:3001/webhook`.
5. Start the signature-checking local listener in one terminal: `npx tsx scripts/zcash-webhook-listener.ts`.
6. Start the sidecar with `docker compose -f docker-compose.zcash.yml up -d`. Check `docker compose -f docker-compose.zcash.yml logs -f zcash-payment-service` and confirm it connects to testnet.
7. Create a direct scanner session to isolate the wallet spike from Norelix:

   ```powershell
   $session = Invoke-RestMethod -Method Post `
     -Uri http://127.0.0.1:8787/payment-session `
     -ContentType 'application/json' `
     -Body '{"payment_source":"zcash","label":"Phase 0","memo":"phase0-test-001","amount":"0.001"}'
   $session | ConvertTo-Json -Depth 5
   ```

   Pay `$session.qr_text` from the separate customer testnet wallet. Phase 0 passes when the listener prints a verified signed observation for the fresh address.
8. Stop the sidecar and listener. Change `ZCASH_WEBHOOK_URL` to `http://host.docker.internal:3000/api/payment/zcash-webhook`, set `ZCASH_ENABLED=true`, and restart the sidecar. Start the backend with MongoDB available. Create a ZEC intent with the curl command below, pay its returned `paymentUri` from the customer wallet, poll the status endpoint until it becomes `COMPLETED`, and confirm the merchant callback receives one signed `payment.completed` event.
9. Repeat with an underpayment and verify the intent stays `PENDING`. Replay a captured signed scanner event and verify it does not send a second merchant callback.

If step 5 or the wallet payment fails, record the error and versions; do not treat mock results as live detection.

## Live API commands

Replace `<BUSINESS_ID>` with an existing Norelix business ID. The business needs `webhookUrl` configured to receive the outgoing merchant callback.

```powershell
$payment = Invoke-RestMethod -Method Post `
  -Uri http://127.0.0.1:3000/api/payment/create-zcash `
  -ContentType 'application/json' `
  -Body '{"amount":"0.01","orderId":"zec-demo-001","businessId":"<BUSINESS_ID>"}'
$payment | ConvertTo-Json -Depth 5

# Open or scan $payment.paymentUri from the separate customer testnet wallet.
Invoke-RestMethod -Uri "http://127.0.0.1:3000/api/payment/zcash/$($payment.intentId)"
```

## Mock verification

Run `npm test`. The local mock scanner implements the documented `POST /payment-session` request and response and signs observations over the exact raw JSON bytes with lowercase-hex HMAC-SHA256 in `X-Signature`. Tests cover URI creation, zero and partial underpayment, completion, duplicate event handling, merchant callback signing, bad scanner signatures, and the health route without MongoDB, wallet software, seeds, or viewing keys.

## Current limits

- One scanner instance watches one merchant UIVK.
- Testnet only; no refunds, conversion, or onboarding UI.
- Existing payment routes have no auth guard.
- Incoming completion uses `total_received`; configure and record the scanner confirmation policy used for any live demo.
- The live scanner plus real-wallet test remains pending human setup.
