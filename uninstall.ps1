Set-Location $PSScriptRoot
node plugin.mjs uninstall
if ($LASTEXITCODE) { throw 'plugin removal failed' }
& "$PSScriptRoot\shortcut.ps1" uninstall

