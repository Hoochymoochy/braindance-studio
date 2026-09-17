@echo off
title DJ Set Clipper & Short Studio
cd /d "%~dp0"
echo ============================================================
echo Starting DJ Set Clipper & Short Studio UI...
echo ============================================================
python web_app.py
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo An error occurred. Press any key to exit.
    pause >nul
)

