[CmdletBinding()]
param(
    [string]$WalletRoot = (Join-Path $env:LOCALAPPDATA "Norelix\ZcashTestnet")
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$rustImage = "rust:1-bookworm"
$devtoolVolume = "norelix-zcash-devtool"
$devtoolBinary = "/opt/zcash-devtool/target/release/zcash-devtool"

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

function Invoke-Devtool([string[]]$Arguments) {
    $dockerArguments = @(
        "run", "--rm",
        "--mount", "type=volume,source=$devtoolVolume,target=/opt/zcash-devtool",
        "--mount", "type=bind,source=$walletRootPath,target=/wallets",
        $rustImage,
        $devtoolBinary
    ) + $Arguments
    $output = & $dockerCommand.Source @dockerArguments 2>$null
    if ($LASTEXITCODE -ne 0) { throw "zcash-devtool could not read the initialized testnet wallet metadata." }
    return ($output -join [Environment]::NewLine)
}

function Initialize-TestnetWallet([string]$WalletPath, [string]$ContainerPath, [string]$AccountName, [string]$IdentityName) {
    $keysFile = Join-Path $WalletPath "keys.toml"
    $databaseFile = Join-Path $WalletPath "data.sqlite"
    if ((Test-Path -LiteralPath $keysFile) -and (Test-Path -LiteralPath $databaseFile)) { return }
    if (Test-Path -LiteralPath $WalletPath) {
        throw "Wallet directory is incomplete; it was left untouched: $WalletPath"
    }

    New-Item -ItemType Directory -Path $WalletPath -Force | Out-Null
    $dockerArguments = @(
        "run", "--rm", "-i",
        "--mount", "type=volume,source=$devtoolVolume,target=/opt/zcash-devtool",
        "--mount", "type=bind,source=$walletRootPath,target=/wallets",
        $rustImage,
        $devtoolBinary,
        "wallet", "-w", $ContainerPath, "init",
        "--name", $AccountName, "-i", "$ContainerPath/$IdentityName", "-n", "test", "-s", "zecrocks"
    )
    [Environment]::NewLine | & $dockerCommand.Source @dockerArguments *> $null
    if ($LASTEXITCODE -ne 0) { throw "Could not initialize a testnet wallet at the configured wallet directory." }
    if (-not (Test-Path -LiteralPath $keysFile) -or -not (Test-Path -LiteralPath $databaseFile)) {
        throw "Wallet initialization did not create the expected files; the directory was left untouched."
    }
}

Assert-OutsideRepository $WalletRoot
$walletRootPath = Get-FullPath $WalletRoot
$dockerCommand = Get-Command docker -ErrorAction SilentlyContinue
if (-not $dockerCommand) { throw "Docker is required. Install Docker Desktop and start it, then rerun this script." }

& $dockerCommand.Source info *> $null
if ($LASTEXITCODE -ne 0) { throw "Docker is installed but not running. Start Docker Desktop and rerun this script." }

$merchantWallet = Join-Path $walletRootPath "merchant"
$customerWallet = Join-Path $walletRootPath "customer"
$scannerEnvPath = Join-Path $repoRoot ".env.zcash"
$scannerEnvTemplate = Join-Path $repoRoot ".env.zcash.example"

New-Item -ItemType Directory -Path $walletRootPath -Force | Out-Null
& $dockerCommand.Source pull $rustImage *> $null
if ($LASTEXITCODE -ne 0) { throw "Could not pull the Rust Docker image. Check Docker connectivity and rerun this script." }
& $dockerCommand.Source volume create $devtoolVolume *> $null
if ($LASTEXITCODE -ne 0) { throw "Could not prepare the Docker volume for zcash-devtool." }

$buildCommand = "set -e; apt-get update -qq; apt-get install -y -qq --no-install-recommends git; if [ ! -f /opt/zcash-devtool/source/Cargo.toml ]; then if [ -e /opt/zcash-devtool/source ]; then echo 'Devtool source directory is incomplete.' >&2; exit 2; fi; git clone --depth 1 https://github.com/zcash/zcash-devtool /opt/zcash-devtool/source; fi; cargo build --manifest-path /opt/zcash-devtool/source/Cargo.toml --release --all-features --locked"
& $dockerCommand.Source run --rm --mount "type=volume,source=$devtoolVolume,target=/opt/zcash-devtool" $rustImage bash -lc $buildCommand *> $null
if ($LASTEXITCODE -ne 0) { throw "Could not build zcash-devtool in Docker. Check Docker connectivity and rerun this script." }

Initialize-TestnetWallet $merchantWallet "/wallets/merchant" "Norelix Merchant Testnet" "merchant.age"
Initialize-TestnetWallet $customerWallet "/wallets/customer" "Norelix Customer Testnet" "customer.age"

$merchantAccountOutput = Invoke-Devtool @("wallet", "-w", "/wallets/merchant", "list-accounts")
$merchantUivkMatches = [regex]::Matches($merchantAccountOutput, "(?im)^\s*UIVK:\s*(\S+)\s*$")
$merchantBirthdayMatches = [regex]::Matches($merchantAccountOutput, "(?im)^Account .+ \(birthday height (\d+)\)\s*$")
if ($merchantUivkMatches.Count -ne 1 -or $merchantBirthdayMatches.Count -ne 1) {
    throw "The merchant wallet must contain exactly one account with a readable UIVK and birthday height."
}
$merchantUivk = $merchantUivkMatches[0].Groups[1].Value
$merchantBirthdayHeight = $merchantBirthdayMatches[0].Groups[1].Value
if (-not $merchantUivk.StartsWith("uivk", [System.StringComparison]::OrdinalIgnoreCase) -or
    $merchantBirthdayHeight -notmatch '^\d+$') {
    throw "The merchant wallet did not produce a valid testnet UIVK and birthday height."
}

$customerAddressOutput = Invoke-Devtool @("wallet", "-w", "/wallets/customer", "list-addresses")
$customerAddressMatches = [regex]::Matches($customerAddressOutput, "(?im)^\s*Default Address:\s*(\S+)\s*$")
if ($customerAddressMatches.Count -ne 1) {
    throw "The customer wallet did not produce exactly one default testnet address."
}
$customerAddress = $customerAddressMatches[0].Groups[1].Value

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
[System.IO.File]::WriteAllLines($scannerEnvPath, $envLines.ToArray(), [System.Text.UTF8Encoding]::new($false))

Write-Output "Customer testnet address: $customerAddress"
Write-Output "Faucet: https://zcash-faucet.vercel.app"
