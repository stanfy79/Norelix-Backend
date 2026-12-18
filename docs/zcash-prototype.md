# Zcash shielded payment prototype

This is a testnet-only prototype. It uses `zcash-payment-service` to create a fresh unified address and ZIP-321 payment URI, and verifies the service's raw-body HMAC-SHA256 webhook with `@nerdcash/zcash-payment-client` 0.2.0. Norelix completes an intent when the scanner's cumulative `total_received` reaches the expected zatoshis. Scanner event IDs are deduplicated, and cumulative received amounts only move upward. The current webhook observation contract has `event_id`, `payment_source`, `address`, `total_received`, and `observed_at`; the separate payment status response has `state_version`. The adapter therefore does not assume a webhook `state_version` field.

The live testnet wallet spike is **pending human setup**. The mock scanner tests do not establish that a wallet can pay the generated URI or that the current testnet lightwalletd is reachable.

## Configuration

Copy `.env.example` to local `.env` for backend settings and `.env.zcash.example` to local `.env.zcash` for scanner-only settings. Both local env files are ignored by Git. The scanner container receives only the explicit Zcash variables listed in `docker-compose.zcash.yml`, never the backend `.env` or backend credentials. The merchant UIVK and birthday height stay in `.env.zcash`; never put a wallet seed or spending key on the server. `ZCASH_NETWORK` must remain `testnet`; the backend refuses any other value while Zcash is enabled.

Generate a 32-byte key for `NORELIX_WEBHOOK_ENCRYPTION_KEY` and store it persistently. It encrypts merchant callback signing secrets in MongoDB. Businesses created before this setting was configured need their secret rotated once through the existing new-secret endpoint before their outgoing webhook can be signed.

The setup script generates `ZCASH_WEBHOOK_SECRET` in `.env.zcash` when its value is still the example placeholder, then writes the same value to backend `.env`. It does not print the secret.

Generate `NORELIX_WEBHOOK_ENCRYPTION_KEY` once in PowerShell and store it persistently in `.env` (do not rotate it after businesses have encrypted callback secrets):

```powershell
$keyBytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($keyBytes)
$encryptionKey = [BitConverter]::ToString($keyBytes).Replace('-', '').ToLowerInvariant()
$encryptionKey # copy this value to NORELIX_WEBHOOK_ENCRYPTION_KEY in .env
$rng.Dispose()
```

For new businesses created after the encryption key is configured, the create-business response includes `webhookSecret` once. Store it securely with the merchant; it is the key used to verify `X-Norelix-Signature`.

The scanner has no authentication. The Compose file binds its port to `127.0.0.1:8787`; keep it on localhost or a private Docker network. The prototype payment routes follow the existing unauthenticated route pattern and are not ready for real merchants.

## Finish Phase 0 with real test wallets

1. Verify the current scanner release, testnet lightwalletd endpoint, wallet support, and faucet status. The current scanner README shows the Docker image and required UIVK, birthday-height, lightwalletd, and webhook environment variables. Use the [scanner integration guide](https://nerdcash.github.io/zcash-payment-service/integration.html), [deployment guide](https://nerdcash.github.io/zcash-payment-service/deployment.html), and [testnet faucet project](https://forum.zcashcommunity.com/t/zcash-faucet-testnet-taz-from-your-terminal-with-npx-zcash-faucet-address/58647). Record the exact image tag, versions, and endpoint that worked.
2. Start Docker Desktop, then run `powershell -ExecutionPolicy Bypass -File .\scripts\setup-zcash-testnet.ps1`. The script pulls `rust:1-bookworm`, clones and builds `zcash-devtool` inside Docker, and creates merchant and customer testnet wallets in a mounted `%LOCALAPPDATA%\Norelix\ZcashTestnet` folder outside the repository. It does not require local Rust, Cargo, or Visual Studio Build Tools. Existing wallets are never overwritten; complete wallets are reused and incomplete wallet folders are left untouched with an error. The merchant UIVK and birthday height are written to `.env.zcash` without printing them; the customer address is also saved in ignored `.zcash-customer-address` so the live test can verify it is spending from the faucet-funded customer wallet. The only wallet-related output is the customer address and faucet link. Fund that customer address with testnet TAZ; do not use mainnet funds.
3. The setup script creates a scanner webhook secret if the placeholder remains and mirrors it into backend `.env`. Set `ZCASH_NETWORK=testnet` and temporarily set scanner `ZCASH_WEBHOOK_URL=http://host.docker.internal:3001/webhook` in `.env.zcash`.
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
7. Complete the integrated live test by running `powershell -ExecutionPolicy Bypass -File .\scripts\run-zcash-live-test.ps1` from the repository root. It starts the scanner and backend if needed, creates or reuses one test business, rotates its webhook secret for each run, verifies the signed merchant callback, creates a 0.01 ZEC intent, sends the exact amount and memo from the funded customer wallet, and polls for up to 15 minutes. It stores only `BUSINESS_ID` in the gitignored `.env.zcash-live-test`; webhook secrets stay in process memory and are passed only to the listener child. It leaves the scanner/backend running.

If the scanner startup, direct payment, or integrated payment fails, record the error and versions; do not treat mock results as live detection.

## Automated live test

The live-test command requires Docker Desktop, the funded customer wallet from Phase 0, MongoDB configured in `.env`, and valid backend/scanner secrets in `.env` and `.env.zcash`. The merchant listener verifies `X-Norelix-Signature` against the raw request body and counts valid `payment.completed` events. The final summary reports the intent, amount, status timeline, and verified callback count. It does not print any webhook secret, UIVK, seed, or dev key.

Run `powershell -ExecutionPolicy Bypass -File .\scripts\run-zcash-live-test.ps1`. The test business ID is reused from `.env.zcash-live-test`; its webhook secret is rotated at the beginning of each run and held only in memory. The customer wallet sends 0.01 ZEC (1,000,000 zatoshis) to the address returned by the intent, with the intent ID as the memo. Scanner and backend stay running after the test. Stop them with `docker compose --env-file .env.zcash -f docker-compose.zcash.yml down` and stop the backend/listener processes by their PIDs.

## Mock verification

Run `npm test`. The local mock scanner implements the documented `POST /payment-session` request and response and signs observations over the exact raw JSON bytes with lowercase-hex HMAC-SHA256 in `X-Signature`. Tests cover URI creation, zero and partial underpayment, expiry, completion, duplicate event handling, Zcash status filtering, merchant callback signing, and bad scanner signatures without `.env`, Privy credentials, MongoDB, wallet software, seeds, or viewing keys.

## Current limits

- One scanner instance watches one merchant UIVK.
- Testnet only; no refunds, conversion, or onboarding UI.
- Existing payment routes have no auth guard.
- Incoming completion uses `total_received`; configure and record the scanner confirmation policy used for any live demo.
- The live scanner plus real-wallet test remains pending human setup.
