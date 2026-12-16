@echo off
cd /d "%~dp0"
if exist "plugins\agentgraph\launch.mjs" (node plugins/agentgraph/launch.mjs --current) else (node launch.mjs --current)
if errorlevel 1 pause

