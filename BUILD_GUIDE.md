# Build Tasundi 365 on Windows

## Toolchain

Use a project PowerShell session in `C:\Users\MTHK\tasundi365`. The supplied `env.ps1` sets paths for this computer only. On a different machine, update its JDK, SDK, NDK and compiler paths. No administrator-level environment changes are required here.

- Node 26.13.1 and npm 11.20.0; use `npm.cmd` on PowerShell.
- Temurin JDK 21, Android SDK platform 37.0, build tools 37.0.0, platform-tools and NDK 28.2.13676358.
- Rust stable 1.100.1. This Android-only project built host tools using the installed x86_64 MinGW GCC and Rust GNU host. The usual Windows desktop Tauri prerequisites use MSVC; no desktop WebView target is needed here.
- Android Gradle wrapper 9.9.2 in the generated project. Use the wrapper rather than installing Gradle globally.
- Reference: [Tauri Android prerequisites](https://v2.tauri.app/start/prerequisites/#android) and [Tauri Android CLI](https://v2.tauri.app/reference/cli/#android-build).

## Commands

```powershell
cd C:\Users\MTHK\tasundi365
. .\env.ps1
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
npm.cmd ci
npm.cmd run check
npm.cmd test
cargo test --manifest-path src-tauri/Cargo.toml
cargo build --manifest-path src-tauri/Cargo.toml --example test_bridge
node tests/mobile.cjs
.\build-android.ps1
```

The project already contains the initialized Android host with native Kotlin code. Do **not** reinitialize it. First builds need access to registry, Gradle and Android package downloads. The installed application uses local bundled assets. The browser test starts a temporary loopback-only Vite test server and pipes commands into Rust's test executable; no such server ships in the app. It expects Google Chrome installed. The original standalone HTML is in `frontend/` and is not part of the bundle.

`build-android.ps1` builds ARM64, checks package name, signature, absence of the network permission and ZIP alignment, then copies the result to `output/Tasundi365.apk` and generates a checksum. Run `.\package-source.ps1` for a separate source archive.

For emulators use `npm.cmd run tauri -- android build --ci --debug --apk --target x86_64`. For production distribution sign a release with your own backed-up key. The default debug keystore is local to the build machine and is not in the source archive. No Google Play publishing is performed.

## Device checks

```powershell
adb devices
adb install -r .\output\Tasundi365.apk
adb shell am start -n com.tasundi.habit365/.MainActivity
```

Turn off network access, edit a past and future day, start a timer, send the app to the background and return. Check notification sound and vibration with Android notifications enabled. Compare elapsed time to a clock, verify no push-up was automatically checked, and verify study credit once. Try a local JSON export and restore. Force-stopping an Android app cancels system alarms; persisted deadlines are reconciled on the next launch. Inexact alerts may be delayed by Android's battery controls.
