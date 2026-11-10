@echo off
cd /d "%~dp0"
set "MILL_EXTENDED_DB=102"
py -3.11 plc_bridge.py
pause
