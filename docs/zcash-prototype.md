# Zcash shielded payment prototype

This is a testnet-only prototype. It uses `zcash-payment-service` to create a fresh unified address and ZIP-321 payment URI, and verifies the service's raw-body HMAC-SHA256 webhook with `@nerdcash/zcash-payment-client` 0.2.0. Norelix completes an intent when the scanner's cumulative `total_received` reaches the expected zatoshis. Scanner event IDs are deduplicated, and cumulative received amounts only move upward. The current webhook observation contract has `event_id`, `payment_source`, `address`, `total_received`, and `observed_at`; the separate payment status response has `state_version`. The adapter therefore does not assume a webhook `state_version` field.

The live testnet wallet spike is **pending human setup**. The mock scanner tests do not establish that a wallet can pay the generated URI or that the current testnet lightwalletd is reachable.

## Configuration

Copy `.env.example` to local `.env` for backend settings and `.env.zcash.example` to local `.env.zcash` for scanner-only settings. Both local env files are ignored by Git. The scanner container receives only the explicit Zcash variables listed in `docker-compose.zcash.yml`, never the backend `.env` or backend credentials. The merchant UIVK and birthday height stay in `.env.zcash`; never put a wallet seed or spending key on the server. `ZCASH_NETWORK` must remain `testnet`; the backend refuses any other value while Zcash is enabled.

Generate a 32-byte key for `NORELIX_WEBHOOK_ENCRYPTION_KEY` and store it persistently. It encrypts merchant callback signing secrets in MongoDB. Businesses created before this setting was configured need their secret rotated once through the existing new-secret endpoint before their outgoing webhook can be signed.

In PowerShell, generate separate local values with:

```powershell
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLower() # ZCASH_WEBHOOK_SECRET
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLower() # NORELIX_WEBHOOK_ENCRYPTION_KEY
```

For new businesses created after the encryption key is configured, the create-business response includes `webhookSecret` once. Store it securely with the merchant; it is the key used to verify `X-Norelix-Signature`.

The scanner has no authentication. The Compose file binds its port to `127.0.0.1:8787`; keep it on localhost or a private Docker network. The prototype payment routes follow the existing unauthenticated route pattern and are not ready for real merchants.

## Finish Phase 0 with real test wallets

1. Verify the current scanner release, testnet lightwalletd endpoint, wallet support, and faucet status. The current scanner README shows the Docker image and required UIVK, birthday-height, lightwalletd, and webhook environment variables. Use the [scanner integration guide](https://nerdcash.github.io/zcash-payment-service/integration.html), [deployment guide](https://nerdcash.github.io/zcash-payment-service/deployment.html), and [testnet faucet project](https://forum.zcashcommunity.com/t/zcash-faucet-testnet-taz-from-your-terminal-with-npx-zcash-faucet-address/58647). Record the exact image tag, versions, and endpoint that worked.
2. Start Docker Desktop, then run `powershell -ExecutionPolicy Bypass -File .\scripts\setup-zcash-testnet.ps1`. The script pulls `rust:1-bookworm`, clones and builds `zcash-devtool` inside Docker, and creates merchant and customer testnet wallets in a mounted `%LOCALAPPDATA%\Norelix\ZcashTestnet` folder outside the repository. It does not require local Rust, Cargo, or Visual Studio Build Tools. Existing wallets are never overwritten; complete wallets are reused and incomplete wallet folders are left untouched with an error. The merchant UIVK and birthday height are written to `.env.zcash` without printing them; the only wallet-related output is the customer address and faucet link. Fund that customer address with testnet TAZ; do not use mainnet funds.
3. Set a newly generated scanner webhook secret in `.env.zcash` and the same value as `ZCASH_WEBHOOK_SECRET` in backend `.env`. Set `ZCASH_NETWORK=testnet` and temporarily set scanner `ZCASH_WEBHOOK_URL=http://host.docker.internal:3001/webhook` in `.env.zcash`.
4. Start the signature-checking local listener in one terminal: `npx tsx scripts/zcash-webhook-listener.ts`.
5. Start the sidecar with `docker compose --env-file .env.zcash -f docker-compose.zcash.yml up -d`. Check `docker compose --env-file .env.zcash -f docker-compose.zcash.yml logs -f zcash-payment-service` and confirm it connects to testnet.
6. Create a direct scanner session to isolate the wallet spike from Norelix:

   ```powershell
   $session = Invoke-RestMethod -Method Post `
     -Uri http://127.0.0.1:8787/payment-session `
     -ContentType 'application/json' `
     -Body '{"payment_source":"zcash","label":"Phase 0","memo":"phase0-test-001","amount":"0.001"}'
   $session | ConvertTo-Json -Depth 5
   ```

   Pay `$session.qr_text` from the separate customer testnet wallet. Phase 0 passes when the listener prints a verified signed observation for the fresh address.
7. Stop the sidecar and listener. Change scanner `ZCASH_WEBHOOK_URL` in `.env.zcash` to `http://host.docker.internal:3000/api/payment/zcash-webhook`, set backend `ZCASH_ENABLED=true` in `.env`, and restart the sidecar with the same `--env-file .env.zcash` command. Start the backend with MongoDB available. Create a ZEC intent with the curl command below, pay its returned `paymentUri` from the customer wallet, poll the status endpoint until it becomes `COMPLETED`, and confirm the merchant callback receives one signed `payment.completed` event.
8. Repeat with an underpayment and verify the intent stays `PENDING`. Duplicate-event suppression is covered by the mock test suite.

If the scanner startup, direct payment, or integrated payment fails, record the error and versions; do not treat mock results as live detection.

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

Run `npm test`. The local mock scanner implements the documented `POST /payment-session` request and response and signs observations over the exact raw JSON bytes with lowercase-hex HMAC-SHA256 in `X-Signature`. Tests cover URI creation, zero and partial underpayment, expiry, completion, duplicate event handling, Zcash status filtering, merchant callback signing, and bad scanner signatures without `.env`, Privy credentials, MongoDB, wallet software, seeds, or viewing keys.

## Current limits

- One scanner instance watches one merchant UIVK.
- Testnet only; no refunds, conversion, or onboarding UI.
- Existing payment routes have no auth guard.
- Incoming completion uses `total_received`; configure and record the scanner confirmation policy used for any live demo.
- The live scanner plus real-wallet test remains pending human setup.
