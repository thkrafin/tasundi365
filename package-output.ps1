param([Parameter(Mandatory=$true)][string]$Apk)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\env.ps1"
$tools="$env:ANDROID_HOME\build-tools\37.0.0"
$out=Join-Path $PSScriptRoot 'output'
New-Item -ItemType Directory -Force $out | Out-Null
$source=(Resolve-Path -LiteralPath $Apk).Path
& "$tools\apksigner.bat" verify --verbose $source
if ($LASTEXITCODE) { throw 'APK signature verification failed' }
$badging=& "$tools\aapt2.exe" dump badging $source
if ($LASTEXITCODE -or !($badging -match "package: name='com.tasundi.habit365'")) { throw 'Incorrect package identity' }
$badging | Select-String 'package: |application-label:|native-code:|uses-permission:|launchable-activity:|sdkVersion'
if($badging -match "uses-permission: name='android.permission.INTERNET'"){throw 'Unexpected network permission'}
& "$tools\zipalign.exe" -c -P 16 4 $source
if($LASTEXITCODE){throw 'APK alignment check failed'}
Copy-Item -LiteralPath $source -Destination "$out\Tasundi365.apk" -Force
$hash=(Get-FileHash "$out\Tasundi365.apk" -Algorithm SHA256).Hash
"$hash  Tasundi365.apk" | Set-Content "$out\SHA256SUMS.txt" -Encoding ascii
Write-Output "$out\Tasundi365.apk  SHA256 $hash"
