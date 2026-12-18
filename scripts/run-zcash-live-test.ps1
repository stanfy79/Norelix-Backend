[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$script:BackendProcess = $null
$script:ListenerProcess = $null
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$baseUrl = 'http://127.0.0.1:3000'
$scannerUrl = 'http://127.0.0.1:8787'
$listenerUrl = 'http://127.0.0.1:3002'
$ownerId = 'norelix-zcash-live-test'
$statePath = Join-Path $repo '.env.zcash-live-test'
$customerAddressPath = Join-Path $repo '.zcash-customer-address'
$walletRoot = Join-Path $env:LOCALAPPDATA 'Norelix\ZcashTestnet'
$docker = Get-Command docker -ErrorAction Stop
$node = (Get-Command node.exe -ErrorAction Stop).Source
$tsx = Join-Path $repo 'node_modules\tsx\dist\cli.mjs'
$stateRoot = Join-Path $env:LOCALAPPDATA 'Norelix\ZcashLiveTest'
New-Item -ItemType Directory -Path $stateRoot -Force | Out-Null

function Read-EnvFile([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { throw "Required env file is missing: $Path" }
    $values = @{}
    foreach ($line in [IO.File]::ReadAllLines($Path)) {
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$' -and $matches[1] -notmatch '^#') {
            $value = $matches[2]
            if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) { $value = $value.Substring(1, $value.Length - 2) }
            $values[$matches[1]] = $value
        }
    }
    return $values
}
function Invoke-Json([string]$Method, [string]$Uri, [object]$Body = $null, [hashtable]$Headers = @{}) {
    $params = @{ Method = $Method; Uri = $Uri; Headers = $Headers; TimeoutSec = 20 }
    if ($null -ne $Body) { $params.ContentType = 'application/json'; $params.Body = ConvertTo-Json -InputObject $Body -Compress }
    $params.UseBasicParsing = $true
    return Invoke-RestMethod @params
}
function Wait-Http([string]$Uri, [int]$Seconds, [string]$Name) {
    $until = [DateTime]::UtcNow.AddSeconds($Seconds)
    while ([DateTime]::UtcNow -lt $until) {
        try { $r = Invoke-WebRequest -UseBasicParsing -Uri $Uri -TimeoutSec 3; if ($r.StatusCode -eq 200) { return } } catch {}
        Start-Sleep -Seconds 3
    }
    throw "$Name did not become ready at $Uri within $Seconds seconds."
}

$scannerEnv = Read-EnvFile (Join-Path $repo '.env.zcash')
$backendEnv = Read-EnvFile (Join-Path $repo '.env')
$port = if ($backendEnv.ContainsKey('PORT') -and $backendEnv.PORT) { $backendEnv.PORT } else { '3000' }
$baseUrl = "http://127.0.0.1:$port"
if (-not $scannerEnv.ContainsKey('ZCASH_WEBHOOK_SECRET') -or -not $scannerEnv.ZCASH_WEBHOOK_SECRET -or $scannerEnv.ZCASH_WEBHOOK_SECRET.StartsWith('replace-')) { throw 'Set ZCASH_WEBHOOK_SECRET in .env.zcash first.' }
if (-not $backendEnv.ContainsKey('NORELIX_WEBHOOK_ENCRYPTION_KEY') -or -not $backendEnv.NORELIX_WEBHOOK_ENCRYPTION_KEY -or $backendEnv.NORELIX_WEBHOOK_ENCRYPTION_KEY -match '^replace-') { throw 'Set NORELIX_WEBHOOK_ENCRYPTION_KEY in .env first.' }

& $docker.Source info *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker is not running. Start Docker Desktop and rerun.' }
$compose = @('compose', '--env-file', '.env.zcash', '-f', 'docker-compose.zcash.yml')
& $docker.Source @compose up -d --pull never
if ($LASTEXITCODE -ne 0) { throw 'Could not start the Zcash scanner.' }
try { Wait-Http "$scannerUrl/health" 60 'Scanner' }
catch {
    $override = Join-Path $env:TEMP 'norelix-zcash-dns-override.yml'
    [IO.File]::WriteAllText($override, "services:`n  zcash-payment-service:`n    dns:`n      - 8.8.8.8`n", [Text.UTF8Encoding]::new($false))
    & $docker.Source compose --env-file .env.zcash -f docker-compose.zcash.yml -f $override up -d --pull never
    if ($LASTEXITCODE -ne 0) { throw 'Scanner failed to start with the DNS override.' }
    Wait-Http "$scannerUrl/health" 90 'Scanner'
}

$oldEnabled = $env:ZCASH_ENABLED; $oldNetwork = $env:ZCASH_NETWORK; $oldScanner = $env:ZCASH_SCANNER_BASE_URL; $oldSecret = $env:ZCASH_WEBHOOK_SECRET
$env:ZCASH_ENABLED = 'true'; $env:ZCASH_NETWORK = 'testnet'; $env:ZCASH_SCANNER_BASE_URL = $scannerUrl; $env:ZCASH_WEBHOOK_SECRET = $scannerEnv.ZCASH_WEBHOOK_SECRET
try {
    try { Wait-Http "$baseUrl/api/health" 4 'Backend' }
    catch {
        $outLog = Join-Path $stateRoot 'backend.stdout.log'; $errLog = Join-Path $stateRoot 'backend.stderr.log'
        $script:BackendProcess = Start-Process -FilePath $node -ArgumentList @($tsx, 'src/server.ts') -WorkingDirectory $repo -PassThru -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog
        Wait-Http "$baseUrl/api/health" 90 'Backend'
    }
}
finally {
    $env:ZCASH_ENABLED = $oldEnabled; $env:ZCASH_NETWORK = $oldNetwork; $env:ZCASH_SCANNER_BASE_URL = $oldScanner; $env:ZCASH_WEBHOOK_SECRET = $oldSecret
}

$businessId = $null
if (Test-Path -LiteralPath $statePath) {
    $state = Read-EnvFile $statePath
    if ($state.ContainsKey('BUSINESS_ID')) { $businessId = $state.BUSINESS_ID }
}
if (-not $businessId) {
    try { $null = Invoke-Json POST "$baseUrl/api/merchant/auth/login" @{ id = $ownerId; email = @{ address = 'zcash-live-test@norelix.local' } } } catch { if ($_.Exception.Message -notmatch '409|conflict') { throw 'Could not initialize the reusable live-test owner.' } }
    $created = Invoke-Json POST "$baseUrl/api/merchant/create-business" @{ ownerId = $ownerId; businessName = 'Norelix Zcash Test' }
    $businessId = $created.businessId
    $merchantSecret = $created.webhookSecret
    if (-not $businessId -or -not $merchantSecret) { throw 'Business creation did not return a business ID and webhook secret.' }
    [IO.File]::WriteAllText($statePath, "BUSINESS_ID=$businessId`n", [Text.UTF8Encoding]::new($false))
    $created = $null
}
else {
    $rotation = Invoke-Json GET "$baseUrl/api/merchant/create-new-secret-key" $null @{ 'x-unique-id' = $ownerId; 'x-business-id' = $businessId }
    $merchantSecret = $rotation.webhookSecret
    $rotation = $null
    if (-not $merchantSecret) { throw 'Secret rotation did not return a webhook secret.' }
}

$null = Invoke-Json PUT "$baseUrl/api/merchant/update-business-info" @{ id = $ownerId; businessName = 'Norelix Zcash Test'; webhookUrl = "$listenerUrl/webhook" }
$oldListenerSecret = $env:ZCASH_TEST_MERCHANT_WEBHOOK_SECRET
$env:ZCASH_TEST_MERCHANT_WEBHOOK_SECRET = $merchantSecret
try {
    try { $null = Invoke-Json POST "$listenerUrl/shutdown" }
    catch {}
    Start-Sleep -Milliseconds 500
    $listenerOut = Join-Path $stateRoot 'listener.stdout.log'; $listenerErr = Join-Path $stateRoot 'listener.stderr.log'
    $script:ListenerProcess = Start-Process -FilePath $node -ArgumentList @($tsx, 'scripts/zcash-merchant-webhook-listener.ts') -WorkingDirectory $repo -PassThru -WindowStyle Hidden -RedirectStandardOutput $listenerOut -RedirectStandardError $listenerErr
    Wait-Http "$listenerUrl/status" 30 'Merchant listener'
}
finally { $env:ZCASH_TEST_MERCHANT_WEBHOOK_SECRET = $oldListenerSecret; $merchantSecret = $null }

$merchantStatus = Invoke-RestMethod -UseBasicParsing "$listenerUrl/status"
$initialCount = [int]$merchantStatus.verifiedEvents
$payment = Invoke-Json POST "$baseUrl/api/payment/create-zcash" @{ amount = '0.01'; orderId = "live-$([guid]::NewGuid().ToString('N'))"; businessId = $businessId }
$memo = $payment.intentId
Write-Output "Intent: $($payment.intentId)"
Write-Output "Amount: $($payment.amount) ZEC"
Write-Output "Address: $($payment.address)"
Write-Output "Memo: $memo"
Write-Output "Payment URI: $($payment.paymentUri)"

$value = [string]$payment.amountZatoshis
$walletCommand = Join-Path $PSScriptRoot 'zcash-docker-wallet-command.sh'
$walletRoot = Join-Path $env:LOCALAPPDATA 'Norelix\ZcashTestnet'
$walletContainerArgs = @('run', '--pull=never', '--rm', '-i', '--dns', '8.8.8.8', '--mount', "type=volume,source=norelix-zcash-devtool,target=/opt/zcash-devtool", '--mount', "type=bind,source=$walletRoot,target=/wallets", '--mount', "type=bind,source=$walletCommand,target=/scripts/zcash-docker-wallet-command.sh,readonly", 'rust:1-bookworm', '/scripts/zcash-docker-wallet-command.sh', '/opt/zcash-devtool/zcash-devtool')
function Invoke-WalletCommand([string[]]$CommandArgs, [switch]$Stream, [switch]$DebugLog) {
    if ($DebugLog) {
        $imageIndex = [Array]::IndexOf($walletContainerArgs, 'rust:1-bookworm')
        $dockerArgs = @($walletContainerArgs[0..($imageIndex - 1)]) + @('--env', 'RUST_LOG=debug') + @($walletContainerArgs[$imageIndex..($walletContainerArgs.Count - 1)]) + $CommandArgs
    } else { $dockerArgs = $walletContainerArgs + $CommandArgs }
    $prior = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        if ($Stream) {
            $lines = [System.Collections.Generic.List[string]]::new()
            & $docker.Source @dockerArgs 2>&1 | ForEach-Object { $line=[string]$_; $lines.Add($line); Write-Host $line }
            $code = $LASTEXITCODE
            return [PSCustomObject]@{ ExitCode=$code; Output=$lines.ToArray() }
        }
        $output = & $docker.Source @dockerArgs 2>&1
        $code = $LASTEXITCODE
        return [PSCustomObject]@{ ExitCode=$code; Output=@($output | ForEach-Object { [string]$_ }) }
    }
    finally { $ErrorActionPreference = $prior }
}
function Write-RedactedDiagnostic([object[]]$Lines) {
    foreach ($item in $Lines) {
        $line = [string]$item
        if ($line -match '(?i)uivk|ufvk|mnemonic|seed|private.?key|dev-key|secret') { $line = '[sensitive wallet diagnostic line redacted]' }
        $line = [regex]::Replace($line, '(?i)\b(?:uivk|ufvk|uview|secret)[0-9a-z]+', '[REDACTED]')
        Write-Output $line
    }
}
function Get-WalletBalance([string]$Text) {
    $clean = [regex]::Replace($Text, ([char]27 + '\[[0-?]*[ -/]*[@-~]'), '')
    function Sum-Field([string]$Name) {
        $found = [regex]::Matches($clean, "(?is)$Name\s*:\s*Zatoshis\s*\(\s*([0-9,]+)")
        $sum = [decimal]0
        foreach ($m in $found) { $sum += [decimal]::Parse($m.Groups[1].Value.Replace(',', ''), [Globalization.CultureInfo]::InvariantCulture) }
        return $sum
    }
    $spendable = Sum-Field 'spendable_value'
    $pending = (Sum-Field 'change_pending_confirmation') + (Sum-Field 'value_pending_spendability')
    $locked = Sum-Field 'locked_value'
    $summary = [regex]::Match($clean, '(?im)^\s*Balance\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*TAZ\b')
    $parsed = $summary.Success -or $clean -match '(?i)spendable_value\s*:'
    $total = $spendable + $pending + $locked
    if ($summary.Success) {
        $total = [decimal]::Parse($summary.Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture) * [decimal]100000000
        if ($spendable -eq 0 -and $pending -eq 0 -and $locked -eq 0) { $spendable = $total }
    }
    return [PSCustomObject]@{ Parsed = $parsed; TotalZatoshis = $total; SpendableZatoshis = $spendable; PendingZatoshis = $pending; LockedZatoshis = $locked }
}

Write-Output "Customer wallet folder: $walletRoot\customer"
Write-Output 'Wallet network: test (Zcash testnet)'
Write-Output 'Wallet sync server: zecrocks resolves to testnet.zec.rocks:443 for the test network.'
Write-Output 'Wallet sync, balance, transaction, unspent and send commands all use /wallets/customer mounted from the path above.'
$keysPath = Join-Path $walletRoot 'customer\keys.toml'
$walletBirthday = $null
$walletNetwork = $null
if (Test-Path -LiteralPath $keysPath) {
    foreach ($line in [IO.File]::ReadAllLines($keysPath)) {
        if (-not $walletBirthday -and $line -match '^\s*birthday\s*=\s*(\d+)') { $walletBirthday = $matches[1] }
        if (-not $walletNetwork -and $line -match '^\s*network\s*=\s*["'']([^"'']+)["'']') { $walletNetwork = $matches[1] }
    }
}
if ($walletBirthday) { Write-Output "Customer wallet birthday from keys.toml: $walletBirthday" } else { Write-Output 'Customer wallet birthday could not be read from the birthday field in keys.toml.' }
if ($walletNetwork) { Write-Output "Customer wallet network from keys.toml: $walletNetwork" }
$accountInfo = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'list-accounts')
if ($accountInfo.ExitCode -ne 0) { throw 'Could not inspect the setup-created customer wallet.' }
$accountInfoText = $accountInfo.Output -join "`n"
$accountInfoText = [regex]::Replace($accountInfoText, '(?im)^\s*(UIVK|UFVK)\s*:\s*.*$', '$1: [REDACTED]')
$accountInfoText = [regex]::Replace($accountInfoText, '(?im)^\s*Source\s*:\s*.*$', 'Source: [REDACTED]')
$nameLines = @($accountInfoText -split "`n" | Where-Object { $_ -match '^\s*Name\s*:' })
Write-Output 'Customer account name lines from wallet list-accounts:'
$nameLines | ForEach-Object { Write-Output $_ }
$nameRegexInput = $nameLines -join "`n"
Write-Output "Exact account-name regex input: <$nameRegexInput>"
$nameMatch = [regex]::Match($nameRegexInput, '(?im)^\s*Name\s*:\s*(.*?)\s*$')
$birthdayMatch = [regex]::Match($accountInfoText, '(?im)^Account .+ \(birthday height (\d+)\)')
$customerAddresses = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'list-addresses')
if ($customerAddresses.ExitCode -ne 0) { throw 'Could not inspect the customer wallet address.' }
$addressMatch = [regex]::Match(($customerAddresses.Output -join "`n"), '(?im)^\s*Default Address:\s*(\S+)')
if (-not $addressMatch.Success) { throw 'The setup-created customer wallet has no readable default address.' }
Write-Output "Customer wallet default address: $($addressMatch.Groups[1].Value)"
if (-not (Test-Path -LiteralPath $customerAddressPath)) { throw "Expected setup address file is missing: $customerAddressPath. Rerun setup-zcash-testnet.ps1; refusing to spend." }
$setupCustomerAddress = [IO.File]::ReadAllText($customerAddressPath).Trim()
if (-not $setupCustomerAddress -or $addressMatch.Groups[1].Value -cne $setupCustomerAddress) {
    throw "Customer wallet address does not match the address saved by setup in $customerAddressPath; refusing to spend."
}
Write-Output "Customer wallet address matches setup's saved public address. Account name reported by CLI: $(if ($nameMatch.Success) { $nameMatch.Groups[1].Value } else { '[not parsed]' })"

$tipHeight = $null
$feeAllowanceZatoshis = [decimal]2000
$requiredBalanceZatoshis = [decimal]::Parse($value, [Globalization.CultureInfo]::InvariantCulture) + $feeAllowanceZatoshis
$syncResult = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'sync', '-s', 'zecrocks') -Stream
if ($syncResult.ExitCode -ne 0) { throw "Customer wallet sync failed with exit code $($syncResult.ExitCode)." }
$syncText = $syncResult.Output -join "`n"
$heightMatches = [regex]::Matches($syncText, '(?im)(?:height|tip)\D{0,30}(\d{6,})')
if ($heightMatches.Count -gt 0) { $tipHeight = $heightMatches[$heightMatches.Count - 1].Groups[1].Value }
if ($walletBirthday) { Write-Output "Customer wallet birthday height: $walletBirthday" }
if ($tipHeight) { Write-Output "Latest chain height reported by wallet sync: $tipHeight" }
$balanceResult = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'balance')
if ($balanceResult.ExitCode -ne 0) { throw 'Could not read customer wallet balance after sync.' }
$balance = Get-WalletBalance ($balanceResult.Output -join [Environment]::NewLine)
if (-not $balance.Parsed) { throw 'Could not parse wallet total, spendable, and pending balances; refusing to send.' }
Write-Output "Wallet balance (zatoshis): total=$($balance.TotalZatoshis); spendable=$($balance.SpendableZatoshis); pending=$($balance.PendingZatoshis); locked=$($balance.LockedZatoshis)"
$spendableBalanceZatoshis = $balance.SpendableZatoshis
$pendingDeadline = [DateTime]::UtcNow.AddMinutes(15)
while ($spendableBalanceZatoshis -lt $requiredBalanceZatoshis -and $balance.TotalZatoshis -ge $requiredBalanceZatoshis -and $balance.PendingZatoshis -gt 0 -and [DateTime]::UtcNow -lt $pendingDeadline) {
    Write-Output "Total funds cover the payment, but $($balance.PendingZatoshis) zatoshis remain pending spendability. Waiting 30 seconds before resync."
    Start-Sleep -Seconds 30
    $syncResult = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'sync', '-s', 'zecrocks') -Stream
    if ($syncResult.ExitCode -ne 0) { throw "Customer wallet resync failed while awaiting pending funds (exit code $($syncResult.ExitCode))." }
    $balanceResult = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'balance')
    if ($balanceResult.ExitCode -ne 0) { throw 'Could not recheck customer wallet balance while awaiting pending funds.' }
    $balance = Get-WalletBalance ($balanceResult.Output -join [Environment]::NewLine)
    if (-not $balance.Parsed) { throw 'Could not parse wallet balances while awaiting pending funds.' }
    $spendableBalanceZatoshis = $balance.SpendableZatoshis
    Write-Output "Wallet balance update (zatoshis): total=$($balance.TotalZatoshis); spendable=$($balance.SpendableZatoshis); pending=$($balance.PendingZatoshis); locked=$($balance.LockedZatoshis)"
}
if ($spendableBalanceZatoshis -lt $requiredBalanceZatoshis) {
    if ($balance.PendingZatoshis -gt 0 -and [DateTime]::UtcNow -ge $pendingDeadline) { Write-Output 'Pending change did not become spendable within 15 minutes.' }
    elseif ($balance.SpendableZatoshis -gt 0) { Write-Output "Spendable balance $($balance.SpendableZatoshis) is below the required $requiredBalanceZatoshis including fee allowance." }
    if ($walletBirthday -and [long]$walletBirthday -gt 4751029) {
        Write-Output "Birthday finding: wallet birthday $walletBirthday is after the faucet confirmation block 4751029, so this wallet did not scan the faucet payment. Recreate the customer wallet with an earlier birthday or restore it with --birthday before 4751029, then claim faucet funds again if needed. This script will not alter or delete the current wallet."
    }
    elseif ($walletBirthday) { Write-Output "Birthday finding: wallet birthday $walletBirthday is not after faucet confirmation block 4751029." }
    Write-Output 'Failure diagnostics: running one RUST_LOG=debug sync and printing sanitized output.'
    $debugSync = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'sync', '-s', 'zecrocks') -DebugLog
    Write-RedactedDiagnostic @($debugSync.Output | Select-Object -Last 100)
    Write-Output "list-tx results for $walletRoot\customer (redacted):"
    $txResult = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'list-tx')
    Write-RedactedDiagnostic $txResult.Output
    $txTextForBlocker = $txResult.Output -join "`n"
    $unminedTx = [regex]::Match($txTextForBlocker, '(?im)^\s*([0-9a-f]{64})\s*\r?\n\s*Unmined\b')
    $blockingTxId = if ($unminedTx.Success) { $unminedTx.Groups[1].Value } else { $null }
    Write-Output "list-unspent results for $walletRoot\customer (redacted):"
    $unspentResult = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'list-unspent')
    Write-RedactedDiagnostic $unspentResult.Output
    $blockedStatus = Invoke-RestMethod -UseBasicParsing "$baseUrl/api/payment/zcash/$($payment.intentId)"
    $blockedWebhook = Invoke-RestMethod -UseBasicParsing "$listenerUrl/status"
    $blockedWebhookCount = [int]$blockedWebhook.verifiedEvents - $initialCount
    $blockedTxSummary = if ($blockingTxId) { "not sent; blocked by existing unmined tx=$blockingTxId" } else { 'not sent' }
    Write-Output "FAIL: intent=$($payment.intentId); txid=$blockedTxSummary; amount=$($payment.amount) ZEC; status=$($blockedStatus.status); signed merchant webhooks received=$blockedWebhookCount"
    Write-Output 'Status timeline:'
    Write-Output "  $(Get-Date -Format o) $($blockedStatus.status) ($($blockedStatus.receivedAmount) / $($payment.amount) ZEC)"
    if ($blockingTxId) { Write-Output "Blocker: existing transaction $blockingTxId is unmined; balance remains pending. No payment was sent for this intent." }
    else { Write-Output 'Blocker: wallet funds are not currently spendable. No payment was sent for this intent.' }
    exit 1
}

$sendArgs = @('wallet', '-w', '/wallets/customer', 'send', '-i', '/wallets/customer/customer.age', '--address', $payment.address, '--value', $value, '--memo', $memo, '-s', 'zecrocks')
$beforeSendTransactions = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'list-tx')
if ($beforeSendTransactions.ExitCode -ne 0) { throw 'Could not check customer transaction history before sending; refusing to send.' }
$knownTransactionIds = @{}
foreach ($match in [regex]::Matches(($beforeSendTransactions.Output -join "`n"), '(?i)\b[0-9a-f]{64}\b')) { $knownTransactionIds[$match.Value.ToLowerInvariant()] = $true }
$sendHandled = $false
$sendSucceeded = $false
$transactionId = $null
for ($attempt = 1; $attempt -le 3; $attempt += 1) {
    Write-Output "Wallet send attempt $attempt of 3."
    $sendResult = Invoke-WalletCommand $sendArgs -Stream
    $sendOutput = $sendResult.Output -join "`n"
    $sendTxIdMatch = [regex]::Match($sendOutput, '(?im)(?:txid|transaction(?:\s+(?:id|hash|sent))?)\s*[:= ]\s*([0-9a-f]{64})')
    if (-not $sendTxIdMatch.Success) { $sendTxIdMatch = [regex]::Match($sendOutput, '(?im)^\s*([0-9a-f]{64})\s*$') }
    if ($sendResult.ExitCode -eq 0) {
        $sendSucceeded = $true
        $sendHandled = $true
        if ($sendTxIdMatch.Success) { $transactionId = $sendTxIdMatch.Groups[1].Value; Write-Output "Broadcast transaction ID: $transactionId" }
        else { Write-Output 'Wallet send returned success but did not print a recognizable transaction ID.' }
        break
    }
    Write-Output "Wallet send attempt failed with exit code $($sendResult.ExitCode). Checking chain and wallet history before any retry."
    $recheckSync = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'sync', '-s', 'zecrocks') -Stream
    if ($recheckSync.ExitCode -ne 0) { throw "Post-send wallet sync failed with exit code $($recheckSync.ExitCode); refusing to retry because broadcast state is unknown." }
    $afterFailureTransactions = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'list-tx')
    if ($afterFailureTransactions.ExitCode -ne 0) { throw 'Could not inspect wallet transactions after send failure; refusing to retry because broadcast state is unknown.' }
    $afterFailureText = $afterFailureTransactions.Output -join "`n"
    $afterFailureIds = @([regex]::Matches($afterFailureText, '(?i)\b[0-9a-f]{64}\b') | ForEach-Object { $_.Value.ToLowerInvariant() })
    $newTransactionIds = @($afterFailureIds | Where-Object { -not $knownTransactionIds.ContainsKey($_) })
    $memoFound = $afterFailureText.Contains($memo)
    if ($newTransactionIds.Count -gt 0 -or $memoFound) {
        if ($sendTxIdMatch.Success) { $transactionId = $sendTxIdMatch.Groups[1].Value; Write-Output "Possible broadcast transaction ID: $transactionId" }
        elseif ($newTransactionIds.Count -gt 0) { $transactionId = $newTransactionIds[0]; Write-Output "Possible broadcast transaction ID from wallet history: $transactionId" }
        Write-Output 'A matching memo or new wallet transaction is present after sync; not sending again. Continuing to payment-status polling to avoid a duplicate payment.'
        $sendHandled = $true
        break
    }
    $recheckBalance = Invoke-WalletCommand @('wallet', '-w', '/wallets/customer', 'balance')
    if ($recheckBalance.ExitCode -ne 0) { throw 'Could not check balance after send failure; refusing to retry because broadcast state is unknown.' }
    $recheckedSpendable = Get-WalletBalance ($recheckBalance.Output -join "`n")
    if (-not $recheckedSpendable.Parsed) { throw 'Could not parse balance after send failure; refusing to retry because broadcast state is unknown.' }
    Write-Output "Post-failure balance (zatoshis): total=$($recheckedSpendable.TotalZatoshis); spendable=$($recheckedSpendable.SpendableZatoshis); pending=$($recheckedSpendable.PendingZatoshis)"
    if ($recheckedSpendable.SpendableZatoshis -lt $requiredBalanceZatoshis) {
        Write-Output "Spendable balance is now $($recheckedSpendable.SpendableZatoshis) zatoshis, below send requirement; not retrying to avoid a duplicate spend. Continuing to status polling."
        $sendHandled = $true
        break
    }
    if ($attempt -lt 3) { Write-Output 'No matching transaction was found and funds remain available; waiting 5 seconds before retry.'; Start-Sleep -Seconds 5 }
}
if (-not $sendHandled) { throw 'Wallet send failed three times; no matching broadcast was found and funds remain available.' }

$timeline = [System.Collections.Generic.List[string]]::new()
$lastStatus = ''
$deadline = [DateTime]::UtcNow.AddMinutes(15)
$status = $null
while ([DateTime]::UtcNow -lt $deadline) {
    $status = Invoke-RestMethod -UseBasicParsing "$baseUrl/api/payment/zcash/$($payment.intentId)"
    if ($status.status -ne $lastStatus) { $lastStatus = $status.status; $entry = "$(Get-Date -Format o) $lastStatus ($($status.receivedAmount) / $($payment.amount) ZEC)"; $timeline.Add($entry); Write-Output $entry }
    if ($status.status -eq 'COMPLETED') { break }
    Start-Sleep -Seconds 15
}
$finalWebhook = Invoke-RestMethod -UseBasicParsing "$listenerUrl/status"
$webhookCount = [int]$finalWebhook.verifiedEvents - $initialCount
$passed = $null -ne $status -and $status.status -eq 'COMPLETED' -and $webhookCount -eq 1
Write-Output "$(if ($passed) { 'PASS' } else { 'FAIL' }): intent=$($payment.intentId); txid=$(if ($transactionId) { $transactionId } else { '[not confirmed]' }); amount=$($payment.amount) ZEC; status=$(if ($status) { $status.status } else { 'UNKNOWN' }); signed merchant webhooks received=$webhookCount"
Write-Output 'Status timeline:'; $timeline | ForEach-Object { Write-Output "  $_" }
Write-Output 'Scanner and backend are left running.'
Write-Output 'Stop the scanner with: docker compose --env-file .env.zcash -f docker-compose.zcash.yml down'
if ($script:BackendProcess) { Write-Output "Stop the backend with: Stop-Process -Id $($script:BackendProcess.Id)" } else { Write-Output 'Backend was already running; leave it running or stop its existing process as usual.' }
if ($script:ListenerProcess) { Write-Output "Stop the test webhook listener with: Stop-Process -Id $($script:ListenerProcess.Id)" }
if (-not $passed) { exit 1 }
