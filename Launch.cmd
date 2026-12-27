@echo off
setlocal
cd /d "%~dp0"
set "APP=%~dp0meridian-station.exe"
if exist "%APP%" goto run
where cargo >nul 2>nul
if errorlevel 1 (
  echo This is the source package. Install Rust and a linker as described in README.md.
  pause
  exit /b 1
)
cargo build --offline --locked --release --target-dir target
if errorlevel 1 (
  pause
  exit /b 1
)
set "APP=%~dp0target\release\meridian-station.exe"
:run
start "" "http://127.0.0.1:8765/"
"%APP%" --sim
pause
