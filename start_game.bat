@echo off
title Turbo Rivals — 3D Split-Screen Racing
cd /d "%~dp0"
echo Starting local server on http://localhost:8080 ...
start "" http://localhost:8080
python serve.py 8080
