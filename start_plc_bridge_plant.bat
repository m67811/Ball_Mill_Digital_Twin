@echo off
cd /d "%~dp0"
set "MILL_EXTENDED_DB=102"
set "MILL_PLC_COMMAND_DB=103"
set "MILL_PLANT_DB=104"
py -3.11 plc_bridge.py
pause
