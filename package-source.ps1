$ErrorActionPreference='Stop'
$out=Join-Path $PSScriptRoot 'output'
New-Item -ItemType Directory -Force $out | Out-Null
$files=@('src','tests','frontend','src-tauri/src','src-tauri/tests','src-tauri/examples','src-tauri/icons','src-tauri/gen/android','src-tauri/Cargo.toml','src-tauri/Cargo.lock','src-tauri/build.rs','src-tauri/tauri.conf.json')
$files+=Get-ChildItem -LiteralPath $PSScriptRoot -File -Force | Where-Object {$_.Extension -in '.md','.json','.ps1','.html','.ts' -or $_.Name -eq '.gitignore'} | ForEach-Object Name
Push-Location $PSScriptRoot
try {
    tar.exe -a -cf "$out\Tasundi365-source.zip" --exclude=build --exclude=.gradle --exclude=.kotlin --exclude=.tauri --exclude=.idea --exclude=local.properties --exclude=generated --exclude=jniLibs --exclude=tauri.settings.gradle --exclude=tauri.build.gradle.kts --exclude=tauri.properties --exclude=proguard-tauri.pro --exclude='*/assets/tauri.conf.json' --exclude='*.keystore' --exclude='*.jks' --exclude='*.apk' @files
    if($LASTEXITCODE){throw 'Source packaging failed'}
    $names=tar.exe -tf "$out\Tasundi365-source.zip"
    if(!($names -match 'gradle-wrapper.jar') -or !($names -match 'MainActivity.kt') -or !($names -match 'store.rs') -or !($names -match 'App.svelte')){throw 'Missing required source'}
    if($names -match '(\.keystore|\.jks|\.so|\.apk)$'){throw 'Unexpected binary in archive'}
    Get-Item "$out\Tasundi365-source.zip" | Select-Object FullName,Length
} finally {Pop-Location}
