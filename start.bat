@echo off
chcp 65001 >nul
title 172Mix 车机音乐台 (端口 3172)
cd /d "%~dp0"
node server.mjs
pause
