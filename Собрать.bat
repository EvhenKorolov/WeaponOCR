@echo off
chcp 65001 >nul
rem Собирает WeaponOCR.exe (Rust + Tauri). Промежуточные файлы — в %LOCALAPPDATA%\weaponocr-build, вне OneDrive.
cd /d "%~dp0src-tauri"
set CARGO_TARGET_DIR=%LOCALAPPDATA%\weaponocr-build
cargo build --release || (pause & exit /b 1)
copy /y "%CARGO_TARGET_DIR%\release\WeaponOCR.exe" "%~dp0WeaponOCR.exe" >nul
echo.
echo Готово: %~dp0WeaponOCR.exe
pause
