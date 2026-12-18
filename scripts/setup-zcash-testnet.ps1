[CmdletBinding()]
param(
    [string]$WalletRoot = (Join-Path $env:LOCALAPPDATA "Norelix\ZcashTestnet")
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$rustImage = "rust:1-bookworm"
$devtoolVolume = "norelix-zcash-devtool"
$devtoolBinary = "/opt/zcash-devtool/zcash-devtool"
$buildScriptPath = Join-Path $PSScriptRoot "zcash-docker-build.sh"
$walletCommandScriptPath = Join-Path $PSScriptRoot "zcash-docker-wallet-command.sh"

function Get-FullPath([string]$Path) {
    return [System.IO.Path]::GetFullPath($Path).TrimEnd([System.IO.Path]::DirectorySeparatorChar)
}

function Assert-OutsideRepository([string]$Path) {
    $fullPath = Get-FullPath $Path
    $repoPrefix = $repoRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    if ($fullPath.Equals($repoRoot, [System.StringComparison]::OrdinalIgnoreCase) -or
        $fullPath.StartsWith($repoPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "WalletRoot must be outside the repository."
    }
}

function Invoke-Docker([string[]]$Arguments, [switch]$CaptureOutput, [switch]$SendNewline, [switch]$StreamOutput) {
    $previousErrorActionPreference = $ErrorActionPreference
    try {
        # Windows PowerShell 5.1 can turn native stderr text into a terminating
        # NativeCommandError when the caller uses ErrorActionPreference=Stop.
        $ErrorActionPreference = "Continue"
        if ($StreamOutput) {
            $capturedOutput = [System.Collections.Generic.List[string]]::new()
            if ($SendNewline) {
                [Environment]::NewLine | & $dockerCommand.Source @Arguments 2>&1 | ForEach-Object {
                    $line = [string]$_
                    $words = @($line.Trim() -split '\s+')
                    $looksLikeMnemonic = $words.Count -ge 12 -and @($words | Where-Object { $_ -notmatch '^[a-z]+$' }).Count -eq 0
                    if ($line -match '(?i)mnemonic|seed|uivk|private key|dev-key' -or $looksLikeMnemonic) { $line = '[sensitive wallet output redacted]' }
                    $capturedOutput.Add($line)
                    Write-Host $line
                }
            }
            else {
                & $dockerCommand.Source @Arguments 2>&1 | ForEach-Object {
                    $line = [string]$_
                    $capturedOutput.Add($line)
                    Write-Host $line
                }
            }
            $exitCode = $LASTEXITCODE
            $output = $capturedOutput.ToArray()
        }
        elseif ($SendNewline) {
            $output = [Environment]::NewLine | & $dockerCommand.Source @Arguments *> $null
            $exitCode = $LASTEXITCODE
        }
        elseif ($CaptureOutput) {
            $output = & $dockerCommand.Source @Arguments 2>$null
            $exitCode = $LASTEXITCODE
        }
        else {
            & $dockerCommand.Source @Arguments *> $null
            $exitCode = $LASTEXITCODE
            $output = @()
        }
        return [PSCustomObject]@{
            ExitCode = $exitCode
            Output = @($output)
        }
    }
    finally {
        $ErrorActionPreference = $previousErrorActionPreference
    }
}

function Invoke-Devtool([string[]]$Arguments) {
    $dockerArguments = @(
        "run", "--pull=never", "--rm",
        "--mount", "type=volume,source=$devtoolVolume,target=/opt/zcash-devtool",
        "--mount", "type=bind,source=$walletRootPath,target=/wallets",
        "--mount", "type=bind,source=$walletCommandScriptPath,target=/scripts/zcash-docker-wallet-command.sh,readonly",
        $rustImage,
        "/scripts/zcash-docker-wallet-command.sh", $devtoolBinary
    ) + $Arguments
    $dockerResult = Invoke-Docker $dockerArguments -CaptureOutput
    if ($dockerResult.ExitCode -ne 0) { throw "zcash-devtool could not read the initialized testnet wallet metadata." }
    $text = $dockerResult.Output -join [Environment]::NewLine
    $cleanText = [regex]::Replace($text, ([char]27 + '\[[0-?]*[ -/]*[@-~]'), "")
    return [PSCustomObject]@{
        ExitCode = $dockerResult.ExitCode
        Output = $cleanText
    }
}

function Initialize-TestnetWallet([string]$WalletPath, [string]$ContainerPath, [string]$AccountName, [string]$IdentityName) {
    $keysFile = Join-Path $WalletPath "keys.toml"
    $databaseFile = Join-Path $WalletPath "data.sqlite"
    if ((Test-Path -LiteralPath $keysFile) -and (Test-Path -LiteralPath $databaseFile)) { return }
    if (Test-Path -LiteralPath $WalletPath) {
        throw "A partial wallet folder already exists and was left untouched: $WalletPath. Inspect or back it up manually before rerunning; this script will not delete it."
    }

    New-Item -ItemType Directory -Path $WalletPath -Force | Out-Null
    $permissionResult = Invoke-Docker @("run", "--pull=never", "--rm", "--mount", "type=bind,source=$walletRootPath,target=/wallets", $rustImage, "test", "-w", "/wallets", "-a", "-w", $ContainerPath)
    if ($permissionResult.ExitCode -ne 0) {
        throw "The Docker container cannot write to the mounted wallet folder '$ContainerPath' under '$walletRootPath'. Check Docker Desktop file sharing and Windows folder permissions."
    }

    $helpResult = Invoke-Devtool @("wallet", "init", "--help")
    if ($helpResult.ExitCode -ne 0) { throw "Could not inspect zcash-devtool wallet init help; no wallet initialization was attempted." }
    $helpText = $helpResult.Output -join [Environment]::NewLine
    foreach ($requiredFlag in @("--name", "-i", "-n", "-s")) {
        if ($helpText -notmatch [regex]::Escape($requiredFlag)) {
            throw "The installed zcash-devtool wallet init help does not contain the expected flag '$requiredFlag'; no wallet initialization was attempted."
        }
    }

    $dockerArguments = @(
        "run", "--pull=never", "--rm", "-i",
        "--mount", "type=volume,source=$devtoolVolume,target=/opt/zcash-devtool",
        "--mount", "type=bind,source=$walletRootPath,target=/wallets",
        "--mount", "type=bind,source=$walletCommandScriptPath,target=/scripts/zcash-docker-wallet-command.sh,readonly",
        $rustImage,
        "/scripts/zcash-docker-wallet-command.sh", $devtoolBinary,
        "wallet", "-w", $ContainerPath, "init",
        "--name", $AccountName, "-i", "$ContainerPath/$IdentityName", "-n", "test", "-s", "zecrocks"
    )
    $result = Invoke-Docker $dockerArguments -SendNewline -StreamOutput
    if ($result.ExitCode -ne 0) {
        Write-Host "Wallet initialization failed with exit code $($result.ExitCode). Last 50 output lines:"
        $result.Output | Select-Object -Last 50 | ForEach-Object { Write-Host $_ }
        throw "Could not initialize a testnet wallet. The folder was left untouched; inspect it before rerunning."
    }
    if (-not (Test-Path -LiteralPath $keysFile) -or -not (Test-Path -LiteralPath $databaseFile)) {
        throw "Wallet initialization did not create the expected files; the directory was left untouched."
    }

    # init records a server-derived current birthday. Move only this brand-new
    # wallet's birthday back 10,000 blocks, then reset its fresh scan database.
    $keysText = [System.IO.File]::ReadAllText($keysFile)
    $birthdayFields = [regex]::Matches($keysText, '(?m)^(\s*birthday\s*=\s*)(\d+)(\s*)$')
    if ($birthdayFields.Count -ne 1) { throw "Could not safely set birthday for the newly created wallet at $WalletPath; wallet files were left intact." }
    $initialBirthday = [long]$birthdayFields[0].Groups[2].Value
    $targetBirthday = [Math]::Max(1, $initialBirthday - 10000)
    if ($targetBirthday -lt $initialBirthday) {
        $updatedKeys = [regex]::Replace($keysText, '(?m)^(\s*birthday\s*=\s*)\d+(\s*)$', '${1}' + $targetBirthday + '${2}', 1)
        [System.IO.File]::WriteAllText($keysFile, $updatedKeys, [System.Text.UTF8Encoding]::new($false))
        $resetArguments = @(
            "run", "--pull=never", "--rm", "-i", "--dns", "8.8.8.8",
            "--mount", "type=volume,source=$devtoolVolume,target=/opt/zcash-devtool",
            "--mount", "type=bind,source=$walletRootPath,target=/wallets",
            "--mount", "type=bind,source=$walletCommandScriptPath,target=/scripts/zcash-docker-wallet-command.sh,readonly",
            $rustImage, "/scripts/zcash-docker-wallet-command.sh", $devtoolBinary,
            "wallet", "-w", $ContainerPath, "reset", "-i", "$ContainerPath/$IdentityName", "-s", "zecrocks"
        )
        $resetResult = Invoke-Docker $resetArguments -StreamOutput
        if ($resetResult.ExitCode -ne 0) { throw "Could not reset the newly created wallet to birthday $targetBirthday. Wallet files were preserved; inspect before rerunning." }
        Write-Output "Initialized new $AccountName wallet with birthday height $targetBirthday."
    }
}

Assert-OutsideRepository $WalletRoot
$walletRootPath = Get-FullPath $WalletRoot
$dockerCommand = Get-Command docker -ErrorAction SilentlyContinue
if (-not $dockerCommand) { throw "Docker is required. Install Docker Desktop and start it, then rerun this script." }

$dockerResult = Invoke-Docker @("info")
if ($dockerResult.ExitCode -ne 0) { throw "Docker is installed but not running. Start Docker Desktop and rerun this script." }

$merchantWallet = Join-Path $walletRootPath "merchant"
$customerWallet = Join-Path $walletRootPath "customer"
$scannerEnvPath = Join-Path $repoRoot ".env.zcash"
$scannerEnvTemplate = Join-Path $repoRoot ".env.zcash.example"
$backendEnvPath = Join-Path $repoRoot ".env"

New-Item -ItemType Directory -Path $walletRootPath -Force | Out-Null
$imageResult = Invoke-Docker @("image", "inspect", $rustImage)
if ($imageResult.ExitCode -ne 0) {
    $dockerResult = Invoke-Docker @("pull", $rustImage)
    if ($dockerResult.ExitCode -ne 0) { throw "Could not pull the Rust Docker image. Check Docker connectivity and rerun this script." }
}
$dockerResult = Invoke-Docker @("volume", "create", $devtoolVolume)
if ($dockerResult.ExitCode -ne 0) { throw "Could not prepare the Docker volume for zcash-devtool." }

if (-not (Test-Path -LiteralPath $buildScriptPath)) { throw "The Docker build script is missing: $buildScriptPath" }
$walletCommandScriptPath = Join-Path $PSScriptRoot "zcash-docker-wallet-command.sh"
if (-not (Test-Path -LiteralPath $walletCommandScriptPath)) { throw "The Docker wallet command script is missing: $walletCommandScriptPath" }
$buildMount = "type=bind,source=$buildScriptPath,target=/scripts/zcash-docker-build.sh,readonly"
$dockerResult = Invoke-Docker @("run", "--pull=never", "--rm", "--mount", "type=volume,source=$devtoolVolume,target=/opt/zcash-devtool", "--mount", $buildMount, $rustImage, "bash", "/scripts/zcash-docker-build.sh") -StreamOutput
if ($dockerResult.ExitCode -ne 0) {
    Write-Host "Docker build failed with exit code $($dockerResult.ExitCode). Last 50 output lines:"
    $dockerResult.Output | Select-Object -Last 50 | ForEach-Object { Write-Host $_ }
    throw "Could not build zcash-devtool in Docker. Review the build output above and rerun after resolving the reported error."
}

Initialize-TestnetWallet $merchantWallet "/wallets/merchant" "Norelix Merchant Testnet" "merchant.age"
Initialize-TestnetWallet $customerWallet "/wallets/customer" "Norelix Customer Testnet" "customer.age"

$merchantAccountResult = Invoke-Devtool @("wallet", "-w", "/wallets/merchant", "list-accounts")
if ($merchantAccountResult.ExitCode -ne 0) { throw "Could not read merchant testnet wallet metadata." }
$merchantUivkMatches = [regex]::Matches($merchantAccountResult.Output, "(?im)^\s*UIVK:\s*(\S+)\s*$")
$merchantBirthdayMatches = [regex]::Matches($merchantAccountResult.Output, "(?im)^Account .+ \(birthday height (\d+)\)\s*$")
if ($merchantUivkMatches.Count -ne 1 -or $merchantBirthdayMatches.Count -ne 1) {
    throw "The merchant wallet must contain exactly one account with a readable UIVK and birthday height."
}
$merchantUivk = $merchantUivkMatches[0].Groups[1].Value
$merchantBirthdayHeight = $merchantBirthdayMatches[0].Groups[1].Value
if (-not $merchantUivk.StartsWith("uivk", [System.StringComparison]::OrdinalIgnoreCase) -or
    $merchantBirthdayHeight -notmatch '^\d+$') {
    throw "The merchant wallet did not produce a valid testnet UIVK and birthday height."
}

$customerAddressResult = Invoke-Devtool @("wallet", "-w", "/wallets/customer", "list-addresses")
if ($customerAddressResult.ExitCode -ne 0) { throw "Could not read customer testnet wallet address." }
$customerAddressMatches = [regex]::Matches($customerAddressResult.Output, "(?im)^\s*Default Address:\s*(\S+)\s*$")
if ($customerAddressMatches.Count -ne 1) {
    throw "The customer wallet did not produce exactly one default testnet address."
}
$customerAddress = $customerAddressMatches[0].Groups[1].Value
$customerAddressPath = Join-Path $repoRoot ".zcash-customer-address"
[System.IO.File]::WriteAllText($customerAddressPath, $customerAddress + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))

if (-not (Test-Path -LiteralPath $scannerEnvPath)) {
    if (-not (Test-Path -LiteralPath $scannerEnvTemplate)) { throw "The scanner environment template is missing." }
    Copy-Item -LiteralPath $scannerEnvTemplate -Destination $scannerEnvPath
}
$envLines = [System.Collections.Generic.List[string]]::new()
foreach ($line in [System.IO.File]::ReadAllLines($scannerEnvPath)) { $envLines.Add($line) }

function Set-EnvValue([System.Collections.Generic.List[string]]$Lines, [string]$Name, [string]$Value) {
    $pattern = '^\s*' + [regex]::Escape($Name) + '\s*='
    $firstMatch = -1
    for ($index = 0; $index -lt $Lines.Count; $index += 1) {
        if ($Lines[$index] -match $pattern) {
            if ($firstMatch -lt 0) {
                $firstMatch = $index
                $Lines[$index] = "$Name=$Value"
            }
            else {
                $Lines.RemoveAt($index)
                $index -= 1
            }
        }
    }
    if ($firstMatch -lt 0) { $null = $Lines.Add("$Name=$Value") }
}

Set-EnvValue $envLines "ZCASH_UIVK" $merchantUivk
Set-EnvValue $envLines "ZCASH_BIRTHDAY_HEIGHT" $merchantBirthdayHeight
$scannerWebhookSecret = $null
foreach ($line in $envLines) {
    if ($line -match '^\s*ZCASH_WEBHOOK_SECRET\s*=(.*)$') { $scannerWebhookSecret = $matches[1].Trim(); break }
}
if (-not $scannerWebhookSecret -or $scannerWebhookSecret -match '^replace-') {
    $secretBytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($secretBytes)
    $scannerWebhookSecret = [BitConverter]::ToString($secretBytes).Replace('-', '').ToLowerInvariant()
}
Set-EnvValue $envLines "ZCASH_WEBHOOK_SECRET" $scannerWebhookSecret
[System.IO.File]::WriteAllLines($scannerEnvPath, $envLines.ToArray(), [System.Text.UTF8Encoding]::new($false))

if (-not (Test-Path -LiteralPath $backendEnvPath)) { throw "Backend .env is missing; create it from .env.example before completing Zcash setup." }
$backendLines = [System.Collections.Generic.List[string]]::new()
foreach ($line in [System.IO.File]::ReadAllLines($backendEnvPath)) { $backendLines.Add($line) }
Set-EnvValue $backendLines "ZCASH_WEBHOOK_SECRET" $scannerWebhookSecret
[System.IO.File]::WriteAllLines($backendEnvPath, $backendLines.ToArray(), [System.Text.UTF8Encoding]::new($false))

Write-Output "Customer testnet address: $customerAddress"
Write-Output "Faucet: https://zcash-faucet.vercel.app"
