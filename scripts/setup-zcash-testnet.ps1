[CmdletBinding()]
param(
    [string]$WalletRoot = (Join-Path $env:LOCALAPPDATA "Norelix\ZcashTestnet"),
    [string]$DevtoolRoot = (Join-Path $env:LOCALAPPDATA "Norelix\tools\zcash-devtool")
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))

function Get-FullPath([string]$Path) {
    return [System.IO.Path]::GetFullPath($Path).TrimEnd([System.IO.Path]::DirectorySeparatorChar)
}

function Assert-OutsideRepository([string]$Path, [string]$Label) {
    $fullPath = Get-FullPath $Path
    $repoPrefix = $repoRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    if ($fullPath.Equals($repoRoot, [System.StringComparison]::OrdinalIgnoreCase) -or
        $fullPath.StartsWith($repoPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "$Label must be outside the repository."
    }
}

Assert-OutsideRepository $WalletRoot "WalletRoot"
Assert-OutsideRepository $DevtoolRoot "DevtoolRoot"

$gitCommand = Get-Command git -ErrorAction SilentlyContinue
$cargoCommand = Get-Command cargo -ErrorAction SilentlyContinue
if (-not $gitCommand) { throw "Install Git before running this setup script." }
if (-not $cargoCommand) { throw "Install the Rust toolchain (cargo) before running this setup script." }

$walletRootPath = Get-FullPath $WalletRoot
$devtoolRootPath = Get-FullPath $DevtoolRoot
$merchantWallet = Join-Path $walletRootPath "merchant"
$customerWallet = Join-Path $walletRootPath "customer"
$scannerEnvPath = Join-Path $repoRoot ".env.zcash"
$scannerEnvTemplate = Join-Path $repoRoot ".env.zcash.example"

if (-not (Test-Path -LiteralPath $devtoolRootPath)) {
    $devtoolParent = Split-Path -Parent $devtoolRootPath
    New-Item -ItemType Directory -Path $devtoolParent -Force | Out-Null
    & $gitCommand.Source clone --depth 1 https://github.com/zcash/zcash-devtool $devtoolRootPath *> $null
    if ($LASTEXITCODE -ne 0) { throw "Could not clone zcash-devtool." }
}
if (-not (Test-Path -LiteralPath (Join-Path $devtoolRootPath "Cargo.toml"))) {
    throw "DevtoolRoot exists but does not contain the zcash-devtool source tree."
}

Push-Location $devtoolRootPath
try {
    & $cargoCommand.Source build --release --all-features --locked *> $null
    if ($LASTEXITCODE -ne 0) { throw "Could not build zcash-devtool. Check the Rust toolchain and rerun cargo build in DevtoolRoot for diagnostics." }
}
finally {
    Pop-Location
}

$devtoolExecutable = Join-Path $devtoolRootPath "target\release\zcash-devtool.exe"
if (-not (Test-Path -LiteralPath $devtoolExecutable)) {
    throw "The zcash-devtool build did not produce its Windows executable."
}

function Initialize-TestnetWallet([string]$WalletPath, [string]$AccountName, [string]$IdentityName) {
    $keysFile = Join-Path $WalletPath "keys.toml"
    $databaseFile = Join-Path $WalletPath "data.sqlite"

    if ((Test-Path -LiteralPath $keysFile) -and (Test-Path -LiteralPath $databaseFile)) {
        return
    }
    if (Test-Path -LiteralPath $WalletPath) {
        throw "Wallet directory is incomplete; it was left untouched: $WalletPath"
    }

    New-Item -ItemType Directory -Path $WalletPath -Force | Out-Null
    $identityFile = Join-Path $WalletPath $IdentityName
    [Environment]::NewLine | & $devtoolExecutable wallet -w $WalletPath init `
        --name $AccountName -i $identityFile -n test -s zecrocks *> $null
    if ($LASTEXITCODE -ne 0) { throw "Could not initialize a testnet wallet at the configured wallet directory." }
    if (-not (Test-Path -LiteralPath $keysFile) -or -not (Test-Path -LiteralPath $databaseFile)) {
        throw "Wallet initialization did not create the expected files; the directory was left untouched."
    }
}

function Get-DevtoolOutput([string[]]$Arguments) {
    $output = & $devtoolExecutable @Arguments 2>$null
    if ($LASTEXITCODE -ne 0) { throw "zcash-devtool could not read the initialized wallet metadata." }
    return ($output -join [Environment]::NewLine)
}

New-Item -ItemType Directory -Path $walletRootPath -Force | Out-Null
Initialize-TestnetWallet $merchantWallet "Norelix Merchant Testnet" "merchant.age"
Initialize-TestnetWallet $customerWallet "Norelix Customer Testnet" "customer.age"

$merchantAccountOutput = Get-DevtoolOutput @("wallet", "-w", $merchantWallet, "list-accounts")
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

$customerAddressOutput = Get-DevtoolOutput @("wallet", "-w", $customerWallet, "list-addresses")
$customerAddressMatches = [regex]::Matches($customerAddressOutput, "(?im)^\s*Default Address:\s*(\S+)\s*$")
if ($customerAddressMatches.Count -ne 1) {
    throw "The customer wallet did not produce exactly one default testnet address."
}
$customerAddress = $customerAddressMatches[0].Groups[1].Value

if (-not (Test-Path -LiteralPath $scannerEnvPath)) {
    if (-not (Test-Path -LiteralPath $scannerEnvTemplate)) {
        throw "The scanner environment template is missing."
    }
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
