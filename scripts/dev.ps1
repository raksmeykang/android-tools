# Start the backend on Windows (PowerShell).
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

$python = if ($env:PYTHON) { $env:PYTHON } else { "python" }
$venv = if ($env:VENV) { $env:VENV } else { ".venv" }

if (-not (Test-Path $venv)) {
    & $python -m venv $venv
}

& "$venv\Scripts\python.exe" -m pip install -q -r backend\requirements.txt

Set-Location backend
& "..\$venv\Scripts\python.exe" run.py
