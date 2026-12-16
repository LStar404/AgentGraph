$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
npm ci --no-audit --no-fund
if ($LASTEXITCODE) { throw 'npm ci failed' }
npm run build
if ($LASTEXITCODE) { throw 'build failed' }
node plugin.mjs install
if ($LASTEXITCODE) { throw 'setup failed' }

