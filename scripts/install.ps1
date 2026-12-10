<#
.SYNOPSIS
  Install and launch Android Tools on Windows (fresh-clone safe, idempotent).
.DESCRIPTION
  Sets up a venv, installs backend/requirements.txt, builds the Next.js UI
  when node/npm is present, then launches the backend on 8790.
  Safe to rerun: existing .venv is reused, pip/npm steps are repeatable,
  and no secrets are printed or pushed.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\install.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\install.ps1 -Help
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\install.ps1 -NoBuild -NoLaunch
#>
param(
  [switch]$Help,
  [switch]$NoBuild,
  [switch]$NoLaunch,
  [switch]$NoShortcut
)

$ErrorActionPreference = "Stop"

$REPO_URL = "https://github.com/raksmeykang/android-tools/"
$DEFAULT_PORT = "8790"
$DEFAULT_HOST = "127.0.0.1"

if ($Help) {
  Get-Content $PSCommandPath | Select-Object -First 20 | ForEach-Object { Write-Host $_ }
  Write-Host ""
  Write-Host "Usage: powershell -ExecutionPolicy Bypass -File scripts\install.ps1 [-Help] [-NoBuild] [-NoLaunch] [-NoShortcut]"
  Write-Host "Env overrides: PYTHON, VENV, ATOOLS_HOST (default 127.0.0.1), ATOOLS_PORT (default 8790), SKIP_BUILD=1, NO_LAUNCH=1, SKIP_SHORTCUT=1"
  Write-Host "Fresh clone: when backend\requirements.txt is missing next to this script, it clones $REPO_URL"
  Write-Host "Health: after launch open http://127.0.0.1:8790 and http://127.0.0.1:8790/docs"
  exit 0
}

if ($env:SKIP_BUILD -eq "1") { $NoBuild = $true }
if ($env:NO_LAUNCH -eq "1") { $NoLaunch = $true }
if ($env:SKIP_SHORTCUT -eq "1") { $NoShortcut = $true }

# --- Resolve repo root (fresh-clone path) ---
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if (-not (Test-Path (Join-Path $Root "backend\requirements.txt"))) {
  Write-Host "Repo files not found next to this script; cloning a fresh copy from $REPO_URL ..."
  $git = Get-Command git -ErrorAction SilentlyContinue
  if (-not $git) { throw "Fresh clone needs git, but git was not found on PATH. Install git, or run this script from a checkout of $REPO_URL" }
  $dest = Join-Path (Get-Location).Path "android-tools"
  if (-not (Test-Path (Join-Path $dest "backend\requirements.txt"))) {
    & git clone $REPO_URL $dest
    if ($LASTEXITCODE -ne 0) { throw "git clone $REPO_URL failed (exit $LASTEXITCODE)" }
  }
  $Root = (Resolve-Path $dest).Path
}
Write-Host "Repo root: $Root"
Set-Location $Root

# --- Python resolution (failing step is explicit, never blind) ---
$python = if ($env:PYTHON) { $env:PYTHON } else {
  foreach ($c in @("py", "python", "python3")) {
    if (Get-Command $c -ErrorAction SilentlyContinue) { $c; break }
  }
}
if (-not $python) { throw "Python 3.11+ was not found on PATH. Install it from https://www.python.org/downloads/ and rerun." }
if ($python -eq "py") { $pythonArgs = @("-3") } else { $pythonArgs = @() }
Write-Host "Python: $python"

# --- Venv setup (idempotent: reuse when present) ---
$venvName = if ($env:VENV) { $env:VENV } else { ".venv" }
$venvPy = Join-Path $Root "$venvName\Scripts\python.exe"
if (-not (Test-Path $venvPy)) {
  Write-Host "Creating venv at $venvName ..."
  & $python @pythonArgs -m venv $venvName
  if ($LASTEXITCODE -ne 0) { throw "python -m venv failed (exit $LASTEXITCODE)" }
} else {
  Write-Host "Reusing existing venv at $venvName."
}

# --- Backend requirements (idempotent reinstall/upgrade) ---
Write-Host "Installing backend requirements ..."
& $venvPy -m pip install -q --upgrade pip
if ($LASTEXITCODE -ne 0) { throw "pip upgrade failed (exit $LASTEXITCODE)" }
& $venvPy -m pip install -q -r (Join-Path $Root "backend\requirements.txt")
if ($LASTEXITCODE -ne 0) { throw "pip install -r backend\requirements.txt failed (exit $LASTEXITCODE). See output above." }

# --- UI build (only when node is present; never fatal when absent) ---
if (-not $NoBuild) {
  $node = Get-Command node -ErrorAction SilentlyContinue
  $npm = Get-Command npm -ErrorAction SilentlyContinue
  if ($node -and $npm) {
    Write-Host "Node detected ($($node.Source)); building UI ..."
    Push-Location (Join-Path $Root "frontend")
    try {
      & npm install
      if ($LASTEXITCODE -ne 0) { throw "npm install failed (exit $LASTEXITCODE)" }
      & npm run build
      if ($LASTEXITCODE -ne 0) { throw "npm run build failed (exit $LASTEXITCODE)" }
    } finally {
      Pop-Location
    }
  } else {
    Write-Warning "node/npm not found on PATH; skipping UI build. The backend API still runs; install Node.js 20+ and rerun to build frontend/out."
  }
} else {
  Write-Host "Skipping UI build (-NoBuild / SKIP_BUILD=1)."
}

# --- Verify build artifact before launch (never deploy blind) ---
if (-not (Test-Path $venvPy)) { throw "Build artifact missing: $venvPy was not created." }
if (Test-Path (Join-Path $Root "frontend\out\index.html")) {
  Write-Host "UI artifact OK: frontend\out\index.html"
} else {
  Write-Warning "UI artifact missing: frontend\out\index.html not found (backend will serve the API without the bundled UI)."
}

# --- Start Menu shortcut + launch helper for backend on 8790 (idempotent, never fatal, no secrets) ---
if (-not $NoShortcut) {
  try {
    $backendDir = Join-Path $Root "backend"
    $launcherCmd = Join-Path $Root "Start-AndroidTools.cmd"
    $launcherLines = @(
      "@echo off",
      "REM Launch Android Tools backend on 8790 (generated by scripts\install.ps1; idempotent, safe to rerun). No secrets stored here.",
      'if not defined ATOOLS_HOST set "ATOOLS_HOST=127.0.0.1"',
      'if not defined ATOOLS_PORT set "ATOOLS_PORT=8790"',
      'cd /d "%~dp0backend"',
      'echo [launch] Starting Android Tools backend on %ATOOLS_HOST%:%ATOOLS_PORT% ...',
      'echo [launch] Health: open http://%ATOOLS_HOST%:%ATOOLS_PORT% and http://%ATOOLS_HOST%:%ATOOLS_PORT%/docs',
      ('"%~dp0' + $venvName + '\Scripts\python.exe" run.py'),
      'if errorlevel 1 (',
      '  echo [launch] ERROR: backend exited with code %ERRORLEVEL%. See output above. 1>&2',
      '  pause',
      '  exit /b %ERRORLEVEL%',
      ')'
    )
    Set-Content -Path $launcherCmd -Value ($launcherLines -join "`r`n") -Encoding Ascii
    Write-Host "Launch helper OK: $launcherCmd (double-click to start backend on 8790)"
    $startDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Android Tools"
    New-Item -ItemType Directory -Force -Path $startDir | Out-Null
    $lnkPath = Join-Path $startDir "Android Tools - Backend 8790.lnk"
    $wsh = New-Object -ComObject WScript.Shell
    $sc = $wsh.CreateShortcut($lnkPath)
    $sc.TargetPath = $launcherCmd
    $sc.WorkingDirectory = $backendDir
    $sc.Description = "Android Tools backend on 8790. Health: http://127.0.0.1:8790 and http://127.0.0.1:8790/docs"
    $sc.WindowStyle = 1
    $sc.Save()
    Write-Host "Start Menu shortcut OK: $lnkPath"
    Write-Host "Health: open http://127.0.0.1:8790 and http://127.0.0.1:8790/docs"
  } catch {
    Write-Warning "Start Menu shortcut skipped (non-fatal): $($_.Exception.Message). Launch manually with: .\$venvName\Scripts\python.exe backend\run.py"
  }
} else {
  Write-Host "Skipping Start Menu shortcut (-NoShortcut / SKIP_SHORTCUT=1)."
}

# --- Launch backend on 8790 + health hint ---
if (-not $NoLaunch) {
  if (-not $env:ATOOLS_HOST) { $env:ATOOLS_HOST = $DEFAULT_HOST }
  if (-not $env:ATOOLS_PORT) { $env:ATOOLS_PORT = $DEFAULT_PORT }
  Write-Host "Starting backend on $($env:ATOOLS_HOST):$($env:ATOOLS_PORT) ..."
  Write-Host "Health: open http://$($env:ATOOLS_HOST):$($env:ATOOLS_PORT) and http://$($env:ATOOLS_HOST):$($env:ATOOLS_PORT)/docs"
  Set-Location (Join-Path $Root "backend")
  & $venvPy run.py
} else {
  Write-Host "Install complete (launch skipped). Start later with: .\$venvName\Scripts\python.exe backend\run.py"
  Write-Host "Health: open http://127.0.0.1:8790 and http://127.0.0.1:8790/docs"
}
