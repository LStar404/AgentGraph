param([ValidateSet('add','remove')][string]$Action,[string]$Store,[string]$Runtime)
$ErrorActionPreference='Stop'
$dir = Join-Path ([Environment]::GetFolderPath('Programs')) 'AgentGraph'
if ($Action -eq 'add') { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
$shell = New-Object -ComObject WScript.Shell
foreach($actionName in 'on','off') {
    $name = if ($actionName -eq 'on') { [char]0x5f00 + [string][char]0x542f } else { [char]0x5173 + [string][char]0x95ed }
    $file = Join-Path $dir ($name + ' AgentGraph.lnk')
    $shortcut=$shell.CreateShortcut($file)
    $controller=Join-Path $Store 'marketplace\plugins\agentgraph\plugin.mjs'
    $arguments='"' + $controller + '" ' + $actionName
    if ((Test-Path -LiteralPath $file) -and $shortcut.Arguments -ne $arguments) { continue }
    if ($Action -eq 'add') {
        $shortcut.TargetPath=$Runtime
        $shortcut.Arguments=$arguments
        $shortcut.WorkingDirectory=$Store
        $shortcut.WindowStyle=7
        $shortcut.Description="AgentGraph $actionName"
        $shortcut.Save()
    } elseif (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
}
