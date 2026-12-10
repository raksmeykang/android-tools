@echo off
REM Install and launch Android Tools on Windows (cmd, fresh-clone safe, idempotent).
REM Usage: scripts\install.bat [/?] [--no-shortcut]   Env: PYTHON, VENV, ATOOLS_HOST, ATOOLS_PORT, SKIP_BUILD=1, NO_LAUNCH=1, SKIP_SHORTCUT=1
REM Fresh clone source: https://github.com/raksmeykang/android-tools/
REM Steps: venv setup, pip install backend requirements, npm UI build if node present, launch backend on 8790.
setlocal EnableDelayedExpansion

if /i "%~1"=="--no-shortcut" set "SKIP_SHORTCUT=1"
if "%~1"=="/?" goto :help
if "%~1"=="-?" goto :help
if "%~1"=="--help" goto :help
if "%~1"=="-Help" goto :help
goto :main

:help
echo Install and launch Android Tools on Windows (idempotent, fresh-clone safe^).
echo.
echo Usage: scripts\install.bat [/?] [--no-shortcut]
echo Env overrides: PYTHON, VENV, ATOOLS_HOST (default 127.0.0.1^), ATOOLS_PORT (default 8790^), SKIP_BUILD=1, NO_LAUNCH=1, SKIP_SHORTCUT=1
echo Fresh clone: when backend\requirements.txt is missing next to this script, it clones https://github.com/raksmeykang/android-tools/
echo Health: after launch open http://127.0.0.1:8790 and http://127.0.0.1:8790/docs
exit /b 0

:main
set "REPO_URL=https://github.com/raksmeykang/android-tools/"
if not defined ATOOLS_HOST set "ATOOLS_HOST=127.0.0.1"
if not defined ATOOLS_PORT set "ATOOLS_PORT=8790"
set "ROOT=%~dp0.."
pushd "%ROOT%" 2^>nul
if errorlevel 1 (
  echo [install] ERROR: cannot enter script parent "%ROOT%". 1>&2
  exit /b 1
)
set "ROOT=%CD%"
echo [install] Repo root: %ROOT%

REM --- Fresh-clone path: backend\requirements.txt missing means standalone script ---
if not exist "%ROOT%\backend\requirements.txt" (
  echo [install] Repo files not found; cloning a fresh copy from %REPO_URL% ...
  where git >nul 2>nul
  if errorlevel 1 (
    echo [install] ERROR: git not found on PATH. Install git or run from a checkout of %REPO_URL% 1>&2
    popd
    exit /b 1
  )
  if not exist "%CD%\android-tools\backend\requirements.txt" (
    git clone "%REPO_URL%" android-tools
    if errorlevel 1 (
      echo [install] ERROR: git clone %REPO_URL% failed. 1>&2
      popd
      exit /b 1
    )
  )
  popd
  pushd "%CD%\android-tools" 2^>nul
  if errorlevel 1 (
    echo [install] ERROR: cannot enter android-tools after clone. 1>&2
    exit /b 1
  )
  set "ROOT=%CD%"
  echo [install] Repo root: %ROOT%
)

REM --- Python resolution (explicit failing step) ---
if defined PYTHON (
  set "PY=%PYTHON%"
) else (
  where py >nul 2>nul
  if not errorlevel 1 (
    set "PY=py -3"
  ) else (
    where python >nul 2>nul
    if not errorlevel 1 (
      set "PY=python"
    ) else (
      echo [install] ERROR: Python 3.11+ not found on PATH. Install it from https://www.python.org/downloads/ and rerun. 1>&2
      popd
      exit /b 1
    )
  )
)
echo [install] Python: %PY%
if not defined VENV set "VENV=.venv"

REM --- Venv setup (idempotent) ---
if not exist "%ROOT%\%VENV%\Scripts\python.exe" (
  echo [install] Creating venv at %VENV% ...
  %PY% -m venv "%ROOT%\%VENV%"
  if errorlevel 1 (
    echo [install] ERROR: python -m venv failed. See output above. 1>&2
    popd
    exit /b 1
  )
) else (
  echo [install] Reusing existing venv at %VENV%.
)

REM --- Backend requirements (idempotent) ---
echo [install] Installing backend requirements ...
"%ROOT%\%VENV%\Scripts\python.exe" -m pip install -q --upgrade pip
if errorlevel 1 (
  echo [install] ERROR: pip upgrade failed. See output above. 1>&2
  popd
  exit /b 1
)
"%ROOT%\%VENV%\Scripts\python.exe" -m pip install -q -r "%ROOT%\backend\requirements.txt"
if errorlevel 1 (
  echo [install] ERROR: pip install -r backend\requirements.txt failed. See output above. 1>&2
  popd
  exit /b 1
)

REM --- UI build only when node is present (never fatal when absent) ---
if "%SKIP_BUILD%"=="1" (
  echo [install] Skipping UI build (SKIP_BUILD=1^).
  goto :verify
)
where node >nul 2>nul
if errorlevel 1 goto :skip_build
where npm >nul 2>nul
if errorlevel 1 goto :skip_build
echo [install] Node detected; building UI ...
pushd "%ROOT%\frontend"
call npm install
if errorlevel 1 (
  echo [install] ERROR: npm install failed. See output above. 1>&2
  popd
  popd
  exit /b 1
)
call npm run build
if errorlevel 1 (
  echo [install] ERROR: npm run build failed. See output above. 1>&2
  popd
  popd
  exit /b 1
)
popd
goto :verify

:skip_build
echo [install] WARNING: node/npm not found on PATH; skipping UI build. The backend API still runs.
echo [install] Install Node.js 20+ and rerun to build frontend/out.

:verify
REM --- Verify build artifact before launch (never deploy blind) ---
if not exist "%ROOT%\%VENV%\Scripts\python.exe" (
  echo [install] ERROR: build artifact missing: %VENV%\Scripts\python.exe was not created. 1>&2
  popd
  exit /b 1
)
if exist "%ROOT%\frontend\out\index.html" (
  echo [install] UI artifact OK: frontend\out\index.html
) else (
  echo [install] WARNING: UI artifact missing: frontend\out\index.html not found (backend will serve the API without the bundled UI^).
)

REM --- Start Menu shortcut + launch helper for backend on 8790 (idempotent, never fatal, no secrets) ---
if "%SKIP_SHORTCUT%"=="1" (
  echo [install] Skipping Start Menu shortcut (SKIP_SHORTCUT=1^).
  goto :launch
)
set "LAUNCHER=%ROOT%\Start-AndroidTools.cmd"
(
  echo @echo off
  echo REM Launch Android Tools backend on 8790 (generated by scripts\install.bat; idempotent, safe to rerun^). No secrets stored here.
  echo if not defined ATOOLS_HOST set "ATOOLS_HOST=127.0.0.1"
  echo if not defined ATOOLS_PORT set "ATOOLS_PORT=8790"
  echo cd /d "%%~dp0backend"
  echo echo [launch] Starting Android Tools backend on %%ATOOLS_HOST%%:%%ATOOLS_PORT%% ...
  echo echo [launch] Health: open http://%%ATOOLS_HOST%%:%%ATOOLS_PORT%% and http://%%ATOOLS_HOST%%:%%ATOOLS_PORT%%/docs
  echo "%%~dp0%VENV%\Scripts\python.exe" run.py
  echo if errorlevel 1 ^(
  echo   echo [launch] ERROR: backend exited with code %%ERRORLEVEL%%. See output above. 1^>^&2
  echo   pause
  echo   exit /b %%ERRORLEVEL%%
  echo ^)
) > "%LAUNCHER%"
echo [install] Launch helper OK: %LAUNCHER% (double-click to start backend on 8790^)
set "SHORTCUT_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Android Tools"
set "LINK=%SHORTCUT_DIR%\Android Tools - Backend 8790.lnk"
mkdir "%SHORTCUT_DIR%" 2>nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:LINK); $s.TargetPath=$env:LAUNCHER; $s.WorkingDirectory=$env:ROOT+'\backend'; $s.Description='Android Tools backend on 8790. Health: http://127.0.0.1:8790 and http://127.0.0.1:8790/docs'; $s.WindowStyle=1; $s.Save()"
if errorlevel 1 (
  echo [install] WARNING: Start Menu shortcut skipped (non-fatal^). Launch manually with: %VENV%\Scripts\python.exe backend\run.py
) else (
  echo [install] Start Menu shortcut OK: %LINK%
  echo [install] Health: open http://%ATOOLS_HOST%:%ATOOLS_PORT% and http://%ATOOLS_HOST%:%ATOOLS_PORT%/docs
)

:launch
REM --- Launch backend on 8790 + health hint ---
if "%NO_LAUNCH%"=="1" (
  echo [install] Install complete (launch skipped^). Start later with: %VENV%\Scripts\python.exe backend\run.py
  echo [install] Health: open http://%ATOOLS_HOST%:%ATOOLS_PORT% and http://%ATOOLS_HOST%:%ATOOLS_PORT%/docs
  popd
  exit /b 0
)
echo [install] Starting backend on %ATOOLS_HOST%:%ATOOLS_PORT% ...
echo [install] Health: open http://%ATOOLS_HOST%:%ATOOLS_PORT% and http://%ATOOLS_HOST%:%ATOOLS_PORT%/docs
cd /d "%ROOT%\backend"
"%ROOT%\%VENV%\Scripts\python.exe" run.py
popd
