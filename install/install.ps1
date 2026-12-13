# T3 Code Discord Presence installer for Windows.
#   irm https://raw.githubusercontent.com/UnqowNn/t3code-presence/main/install/install.ps1 | iex
# Installs Node.js LTS if it is missing (via winget), installs t3code-presence from npm,
# then runs `t3code-presence setup` (sign in once, start now and at every sign-in).

$ErrorActionPreference = 'Stop'
$Package = 't3code-presence'

function Write-Step($text) { Write-Host "==> $text" -ForegroundColor Cyan }

function Get-NodeMajor {
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) { return 0 }
    $v = (& node -v) -replace '^v', ''
    return [int]($v.Split('.')[0])
}

function Update-SessionPath {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machine;$user"
}

Write-Host ''
Write-Host 'T3 Code Discord Presence' -ForegroundColor Yellow
Write-Host ''

if ((Get-NodeMajor) -lt 20) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        Write-Host 'Node.js 20 or newer is required. Install it from https://nodejs.org and run this again.' -ForegroundColor Red
        return
    }
    Write-Step 'Installing Node.js LTS (winget)'
    winget install --exact --id OpenJS.NodeJS.LTS --source winget --accept-package-agreements --accept-source-agreements
    Update-SessionPath
    if ((Get-NodeMajor) -lt 20) {
        Write-Host 'Node.js was installed but this window cannot see it yet. Open a new terminal and run this again.' -ForegroundColor Yellow
        return
    }
}
Write-Step "Node.js $(& node -v) found"

Write-Step "Installing $Package from npm"
& npm.cmd install -g $Package
if ($LASTEXITCODE -ne 0) {
    Write-Host "npm install failed. Try: npm install -g $Package" -ForegroundColor Red
    return
}
Update-SessionPath

Write-Step 'Running setup'
& "$Package.cmd" setup
