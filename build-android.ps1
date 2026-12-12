param([string[]]$Targets=@('aarch64'))
$ErrorActionPreference='Stop'
. "$PSScriptRoot\env.ps1"
Push-Location $PSScriptRoot
try {
  & npm.cmd run tauri -- android build --ci --debug --apk --target @Targets
  if($LASTEXITCODE){throw "Tauri Android build failed ($LASTEXITCODE)"}
  $apk=Get-ChildItem "$PSScriptRoot\src-tauri\gen\android\app\build\outputs\apk" -Recurse -Filter '*debug.apk' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if(!$apk){throw 'Debug APK not found'}
  & "$PSScriptRoot\package-output.ps1" -Apk $apk.FullName
} finally {Pop-Location}
