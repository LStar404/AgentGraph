param([ValidateSet('install','uninstall')][string]$Action='install',[string]$PortableLauncher)
$ErrorActionPreference = 'Stop'
$store = if ($env:AGENTGRAPH_HOME) { $env:AGENTGRAPH_HOME } else { Join-Path $HOME '.agentgraph' }
$folder = Join-Path $store 'marketplace\plugins\agentgraph'
$launcher = Join-Path $folder 'launch.mjs'
$bin = Join-Path $store 'desktop'
$exe = Join-Path $bin 'AgentGraph.exe'
$shell = New-Object -ComObject WScript.Shell
$links = @{}
foreach($location in 'Programs','DesktopDirectory','SendTo'){
    $link = Join-Path ([Environment]::GetFolderPath($location)) 'AgentGraph.lnk'
    $shortcut = $shell.CreateShortcut($link)
    if ((Test-Path -LiteralPath $link) -and $shortcut.TargetPath -ne $exe -and -not $shortcut.Arguments.Contains($launcher)) {
        Write-Warning "Unrelated shortcut left intact: $link"
        continue
    }
    if ($Action -eq 'uninstall') {
        if (Test-Path -LiteralPath $link) { Remove-Item -LiteralPath $link }
    } else { $links[$location] = $shortcut }
}
if ($Action -eq 'uninstall') { return }
$runtime = (Get-Content -LiteralPath (Join-Path $folder '.mcp.json') -Raw -Encoding utf8 | ConvertFrom-Json).mcpServers.agentgraph.command
if (!(Test-Path -LiteralPath $runtime -PathType Leaf)) { throw 'AgentGraph runtime missing' }
if ($PortableLauncher) {
    New-Item -ItemType Directory -Force -Path $bin | Out-Null
    Copy-Item -LiteralPath $PortableLauncher -Destination $exe -Force
} else { & "$PSScriptRoot\windows\build-launcher.ps1" -Folder $bin }
[IO.File]::WriteAllText((Join-Path $bin 'runtime.txt'),$runtime)
foreach ($location in $links.Keys){
    $shortcut = $links[$location]
    $shortcut.TargetPath = $exe
    $shortcut.Arguments = ''
    $shortcut.WorkingDirectory = $bin
    $shortcut.IconLocation = "$exe,0"
    $shortcut.WindowStyle = 1
    $shortcut.Description = 'AgentGraph'
    if ($location -eq 'DesktopDirectory') { $shortcut.Hotkey = 'CTRL+ALT+G' }
    $shortcut.Save()
    Write-Output "$location $($shortcut.Hotkey) $($shortcut.FullName)"
}
