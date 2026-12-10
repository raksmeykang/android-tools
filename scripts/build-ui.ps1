# Build the static Next.js UI into frontend/out (Windows PowerShell).
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\frontend")

npm install
if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
npm run build
if ($LASTEXITCODE -ne 0) { throw "npm build failed" }
Write-Host "UI built in frontend/out - restart the backend to serve it."
