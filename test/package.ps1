# Local release test. Requires PowerShell 7 and a plugin-capable Codex CLI.
param([ValidateSet('Lite','Windows-x64')][string]$Bundle='Lite')
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$zip=Join-Path $root "output\AgentGraph-Codex-$Bundle.zip"
if ((Get-FileHash -LiteralPath $zip).Hash -ne (Get-Content "$zip.sha256").Split(' ')[0]) {throw 'Bad checksum'}
$base=Join-Path $root ("output\验证 "+[guid]::NewGuid().ToString('N'))
$env:AGENTGRAPH_HOME=Join-Path $base 'store'
$env:CODEX_HOME=Join-Path $base 'codex'
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
$listener.Start()
$env:AGENTGRAPH_PORT = $listener.LocalEndpoint.Port
$listener.Stop()
New-Item -ItemType Directory -Path $env:CODEX_HOME -Force | Out-Null
$guide=Join-Path $env:CODEX_HOME 'AGENTS.md'
[IO.File]::WriteAllText($guide,'keep this')
Expand-Archive -LiteralPath $zip -DestinationPath $base
$app=Join-Path $base 'AgentGraph'
$control=Join-Path $env:AGENTGRAPH_HOME 'agp.cmd'
function Invoke-AgentGraphCheck([string]$file){
    'x' | & $file
    if ($LASTEXITCODE) {throw "Failed $file"}
}
function Assert-AgentGraphState([bool]$isEnabled){
    $p=(codex plugin list -m agentgraph-local --json|ConvertFrom-Json).installed | Where-Object pluginId -eq 'agentgraph@agentgraph-local'
    if(!$p -or $p.enabled -ne $isEnabled){throw 'Wrong plugin status'}
    if((Get-Content $guide -Raw) -ne 'keep this'){throw 'Global instructions changed'}
    Start-Sleep -Milliseconds 1100
    $listening=$false
    try { $listening=(Invoke-RestMethod "http://127.0.0.1:$env:AGENTGRAPH_PORT/health" -TimeoutSec 2).version -eq 3 } catch {}
    if($listening -ne $isEnabled){throw 'Wrong preview status'}
}
Invoke-AgentGraphCheck (Join-Path $app '一键接入 Codex.cmd')
Assert-AgentGraphState $true
Invoke-AgentGraphCheck $control
Invoke-AgentGraphCheck (Join-Path $app '关闭 AgentGraph.cmd')
Assert-AgentGraphState $false
node (Join-Path $root 'codex-control.mjs') verify-off
if ($LASTEXITCODE) { throw 'Codex did not disable AgentGraph' }
# Exercise the native App Server setting with no installer or Windows switch.
node (Join-Path $root 'codex-control.mjs') on
if ($LASTEXITCODE) { throw 'Codex enable failed' }
Invoke-AgentGraphCheck $control
Assert-AgentGraphState $true
node (Join-Path $root 'codex-control.mjs') off
if ($LASTEXITCODE) { throw 'Codex disable failed' }
Assert-AgentGraphState $false
Invoke-AgentGraphCheck (Join-Path $app '一键接入 Codex.cmd')
Assert-AgentGraphState $false
Invoke-AgentGraphCheck (Join-Path $app '开启 AgentGraph.cmd')
Assert-AgentGraphState $true
Invoke-AgentGraphCheck (Join-Path $app '一键接入 Codex.cmd')
Invoke-AgentGraphCheck (Join-Path $env:AGENTGRAPH_HOME '关闭 AgentGraph.cmd')
Assert-AgentGraphState $false
Invoke-AgentGraphCheck (Join-Path $env:AGENTGRAPH_HOME '开启 AgentGraph.cmd')
Assert-AgentGraphState $true
Invoke-AgentGraphCheck (Join-Path $app '移除 AgentGraph.cmd')
if((Get-Content -Raw $guide) -ne 'keep this' -or (Test-Path $control) -or !(Test-Path (Join-Path $env:AGENTGRAPH_HOME 'graph.sqlite'))) {throw 'Broken removal'}
Write-Output "PASS $Bundle"
