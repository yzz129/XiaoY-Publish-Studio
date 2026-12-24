param([string]$OutputFolder = (Join-Path $PSScriptRoot 'out'))
$ErrorActionPreference='Stop'
$framework = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319'
$null=New-Item -ItemType Directory -Force -Path $OutputFolder
$references=@('PresentationCore','PresentationFramework','WindowsBase')|ForEach-Object { '/reference:'+(Join-Path $framework ('WPF\'+$_+'.dll')) }
$sources=@(Join-Path $PSScriptRoot 'Program.cs')
$target=Join-Path $OutputFolder '小Y发布工坊.exe'
$icon=Join-Path $PSScriptRoot '..\web\xiaoy.ico'
& (Join-Path $framework 'csc.exe') /nologo /codepage:65001 /platform:x64 /target:winexe /optimize+ /reference:System.Xaml.dll /reference:System.Web.Extensions.dll "/win32icon:$icon" "/out:$target" @references @sources
if($LASTEXITCODE){throw 'Desktop compile failed'}
Write-Output $target
