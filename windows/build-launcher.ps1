param([Parameter(Mandatory=$true)][string]$Folder)
$ErrorActionPreference = 'Stop'
$build = $Folder
New-Item -ItemType Directory -Force -Path $Folder | Out-Null
Add-Type -AssemblyName System.Drawing
$bmp = [Drawing.Bitmap]::new(64,64)
$g = [Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.Clear([Drawing.Color]::FromArgb(35,48,66))
$pen = [Drawing.Pen]::new([Drawing.Color]::White,5)
$g.DrawLine($pen,18,16,18,48)
$g.DrawBezier($pen,18,36,40,36,46,30,46,16)
foreach($center in @(@(18,16),@(18,48),@(46,16))){
    $g.FillEllipse([Drawing.Brushes]::White,($center[0]-7),($center[1]-7),14,14)
}
$stream=[IO.File]::Create((Join-Path $build 'AgentGraph.ico'))
[Drawing.Icon]::FromHandle($bmp.GetHicon()).Save($stream)
$stream.Close()
$g.Dispose()
$bmp.Dispose()
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /platform:x64 /reference:System.Windows.Forms.dll "/win32icon:$build\AgentGraph.ico" "/out:$folder\AgentGraph.exe" "$PSScriptRoot\Launcher.cs"
if ($LASTEXITCODE) {throw 'Launcher compilation failed'}

