# Stop only a local AgentGraph dashboard from this checkout or this installation.
$ErrorActionPreference = 'Stop'
$port = if ($env:AGENTGRAPH_PORT) { [int]$env:AGENTGRAPH_PORT } else { 47321 }
$store = if ($env:AGENTGRAPH_HOME) { $env:AGENTGRAPH_HOME } else { Join-Path $HOME '.agentgraph' }
$targets = @((Join-Path $PSScriptRoot 'server.mjs'), (Join-Path $store 'app\server.mjs'))
$targets += (Join-Path $store 'marketplace\plugins\agentgraph\server.mjs')
$listener = Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($listener) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
    $cmdline = $proc.CommandLine -replace ' --on-demand$',''
    if ($proc.Name -eq 'node.exe' -and ($targets | Where-Object { $cmdline.EndsWith($_) -or $cmdline.EndsWith($_ + '"') })) {
        Stop-Process -Id $proc.ProcessId
    } else { throw 'Process was not started by AgentGraph launcher. Stop it from its own terminal.' }
}

