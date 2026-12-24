#requires -Version 7.0
param([switch]$UseBuiltEngine,[switch]$DeployLocal)
$ErrorActionPreference='Stop'
$repo=(Get-Item -LiteralPath (Join-Path $PSScriptRoot '..')).FullName
$temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
$token=[guid]::NewGuid().ToString('N')
$work=Join-Path $temp "XiaoY-Stage-$token"
$unpack=Join-Path $temp "XiaoY-Portable-$token"
$stage=Join-Path $work 'app'
$smoke=Join-Path $work 'desktop-smoke'
$archiveName='小Y发布工坊-Windows-x64-免安装版.zip'
$exe='小Y发布工坊.exe'
$zip=Join-Path $work $archiveName
$before=$env:XIAOY_STAGE
$null=New-Item -ItemType Directory -Path $work
$null=New-Item -ItemType Directory -Path $unpack
try{
  if(!$UseBuiltEngine){
    Push-Location -LiteralPath (Join-Path $repo 'web')
    try{
      npm.cmd run build
      if($LASTEXITCODE){throw 'Shared UI and engine build failed'}
    }finally{Pop-Location}
  }
  $env:XIAOY_STAGE=$stage
  & (Join-Path $PSScriptRoot 'compile.ps1') -OutputFolder $stage
  node.exe (Join-Path $PSScriptRoot 'pack.mjs')
  if($LASTEXITCODE){throw 'Runtime build failed'}
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot '使用说明.txt') -Destination $stage
  $bad=Get-ChildItem -LiteralPath $stage -Recurse -Force | Where-Object {
    ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
    $_.Name -match '^(web-data|checks|node_modules|\.env.*|media|cookies.*|local state|login data|user data|default|profiles(?:-.+)?|profile \d+|.*\.(?:sqlite.*|db.*|pem|pfx|key|mp4|mov|mkv|webm|mp3|log))$'
  }
  if($bad){throw "Unexpected files in runtime $($bad.Name)"}
  [IO.Compression.ZipFile]::CreateFromDirectory($stage,$zip,[IO.Compression.CompressionLevel]::Fastest,$false)
  [IO.Compression.ZipFile]::ExtractToDirectory($zip,$unpack)
  $env:XIAOY_STAGE=$unpack
  $node=Join-Path $unpack 'desktop-runtime\node.exe'
  & $node --no-warnings (Join-Path $PSScriptRoot 'test.mjs')
  if($LASTEXITCODE){throw 'Browser and worker checks failed'}
  $null=New-Item -ItemType Directory -Force -Path $smoke
  $program=Start-Process -FilePath (Join-Path $unpack $exe) -WorkingDirectory $unpack -WindowStyle Hidden -ArgumentList @('--self-test',('"'+$smoke+'"')) -PassThru
  if(!$program.WaitForExit(55000)){throw 'Desktop self test timed out'}
  if($program.ExitCode){throw "Desktop self test failed. See $smoke\error.txt"}
  Get-Content -LiteralPath (Join-Path $smoke 'passed.txt')
  & $node --no-warnings (Join-Path $PSScriptRoot 'portable-test.mjs') $unpack
  if($LASTEXITCODE){throw 'Portable startup failed'}
  if($DeployLocal){
    $running=Get-Process -Name '小Y发布工坊' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq (Join-Path $repo $exe) }
    if($running){throw 'Exit the local desktop app before updating it.'}
    $live=Join-Path $repo 'desktop-runtime'
    if(Test-Path -LiteralPath $live){
      $d=Get-Item -LiteralPath $live
      if($d.LinkType -or !(Test-Path -LiteralPath (Join-Path $live 'worker.mjs'))){throw 'Unexpected runtime directory'}
      if(Get-ChildItem -LiteralPath $live -Recurse -Force -Attributes ReparsePoint){throw 'Unexpected links in runtime'}
    }
    # Deploy only from the untouched staging folder. No account database or profile is copied.
    Copy-Item -LiteralPath (Join-Path $stage 'desktop-runtime') -Destination $repo -Recurse -Force
    Copy-Item -LiteralPath (Join-Path $stage $exe) -Destination $repo -Force
    foreach($item in (Get-ChildItem -LiteralPath $stage -Recurse -File)){
      $relative=[IO.Path]::GetRelativePath($stage,$item.FullName)
      if($relative -eq '使用说明.txt'){continue}
      if((Get-FileHash -LiteralPath $item.FullName).Hash -ne (Get-FileHash -LiteralPath (Join-Path $repo $relative)).Hash){
        throw "Deployed file differs $relative"
      }
    }
    Write-Output "Verified local desktop files in $repo"
  }
  $output=Join-Path $repo $archiveName
  Copy-Item -LiteralPath $zip -Destination $output -Force
  if((Get-FileHash -LiteralPath $zip).Hash -ne (Get-FileHash -LiteralPath $output).Hash){throw 'Archive mismatch'}
  Get-Item -LiteralPath $output | Select-Object FullName,Length
}finally{
  $env:XIAOY_STAGE=$before
  foreach($path in @($work,$unpack)){
    $item=Get-Item -LiteralPath $path -Force
    if(!$item.LinkType -and $item.Parent.FullName -eq $temp -and $item.Name -match "^XiaoY-(Stage|Portable)-$token$"){
      Remove-Item -LiteralPath $item.FullName -Recurse -Force
    }
  }
}
