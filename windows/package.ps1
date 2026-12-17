# Run with PowerShell 7 after npm run build.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$node = (Get-Command node.exe).Source
$ver = node -v
if ((node -p "process.arch") -ne "x64" -or (node -p "process.versions.node.split('.')[0]") -lt 24) {throw 'Requires Node 24+ for Windows x64'}
$build = Join-Path $PWD ("output\bundle-" + [guid]::NewGuid().ToString('N'))
$folder = Join-Path $build 'AgentGraph'
$app = Join-Path $folder 'plugin'
foreach ($sub in 'dist','licenses','skills/agentgraph','skills/setup','skills/progress/agents','windows','assets','hooks','.agents/plugins') {
    New-Item -ItemType Directory -Path (Join-Path $app $sub) -Force | Out-Null
}
foreach ($f in 'plugin.mjs','setup.mjs','switch.mjs','codex-control.mjs','windows/controls.ps1','windows/integration.mjs','windows/viewer.mjs','.agents/plugins/marketplace.json') {
    Copy-Item -LiteralPath $f -Destination (Join-Path $app $f)
}
foreach ($f in 'plugin.json','hooks/hooks.json','launch.mjs','graph.mjs','context.mjs','session.mjs','hook.mjs','mcp.mjs','tools.mjs','activity.mjs', 'server.mjs','progress.mjs','terminal.mjs','assets/icon.svg','dist/app.js','dist/app.css','skills/agentgraph/SKILL.md','skills/setup/SKILL.md','skills/progress/SKILL.md','skills/progress/agents/openai.yaml','example.json') {
    Copy-Item -LiteralPath (Join-Path 'plugins/agentgraph' $f) -Destination (Join-Path $app $f)
}
foreach ($dep in 'lucide-react','react','react-dom','scheduler'){
    Copy-Item -LiteralPath "node_modules\$dep\LICENSE" -Destination "$app\licenses\$dep.txt"
}
Copy-Item -LiteralPath 'windows\使用说明.txt' -Destination $folder
Copy-Item -LiteralPath 'LICENSE' -Destination $folder
foreach ($pair in @(@('一键接入 Codex','install'),@('开启 AgentGraph','on'),@('关闭 AgentGraph','off'),@('移除 AgentGraph','uninstall'))) {
    $lines = @('@echo off','setlocal DisableDelayedExpansion','chcp 65001 >nul','pushd "%~dp0plugin" || exit /b 1',
        'set "runtime=node.exe"','if exist "%~dp0plugin\node.exe" set "runtime=%~dp0plugin\node.exe"',
        '"%runtime%" -e "process.exit(Number(process.versions.node.split(''.'')[0])>=24?0:1)" >nul 2>&1',
        'if errorlevel 1 (','  echo Node.js 24+ required. Use the full Windows x64 ZIP.','  goto failed',')',
        ('"%runtime%" plugin.mjs '+$pair[1]),'if errorlevel 1 goto failed','popd')
    if($pair[1] -eq 'install') { $lines += 'pause' }
    $lines += @('exit /b 0',':failed','popd','pause','exit /b 1')
    [IO.File]::WriteAllLines((Join-Path $folder ($pair[0]+'.cmd')),$lines,[Text.Encoding]::ASCII)
}
function New-AgentGraphZip([string]$name) {
    $zip = Join-Path $PWD ('output\'+$name+'.zip')
    $archive = Join-Path $build ($name+'.zip')
    [IO.Compression.ZipFile]::CreateFromDirectory($folder,$archive,[IO.Compression.CompressionLevel]::Optimal,$true,[Text.Encoding]::UTF8)
    Copy-Item -LiteralPath $archive -Destination $zip -Force
    $hash = (Get-FileHash -LiteralPath $zip).Hash
    [IO.File]::WriteAllText("$zip.sha256","$hash  $name.zip",[Text.Encoding]::ASCII)
    Write-Output "$zip  $hash"
}
New-AgentGraphZip 'AgentGraph-Codex-Lite'
$license = "output\license\node-$ver.txt"
if (!(Test-Path $license)){
    New-Item -ItemType Directory output\license -Force | Out-Null
    Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$ver/LICENSE" -OutFile $license
}
if ((Get-Item $license).Length -lt 100000) { throw 'Missing Node license' }
Copy-Item $license "$app\licenses\node.txt"
Copy-Item -LiteralPath $node -Destination (Join-Path $app 'node.exe')
New-AgentGraphZip 'AgentGraph-Codex-Windows-x64'
