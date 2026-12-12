$env:JAVA_HOME="$env:LOCALAPPDATA\Programs\Temurin\jdk-21.0.13.1+2"
$env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT=$env:ANDROID_HOME
$env:NDK_HOME="$env:ANDROID_HOME\ndk\28.2.13676358"
$env:ANDROID_NDK_HOME=$env:NDK_HOME
$env:PATH="$env:USERPROFILE\.cargo\bin;$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;C:\Program Files\CodeBlocks\MinGW\bin;$env:PATH"
$env:CARGO_BUILD_JOBS='5'
$env:CARGO_PROFILE_DEV_DEBUG='0'
$env:CARGO_PROFILE_TEST_DEBUG='0'
$env:GRADLE_OPTS='-Dorg.gradle.workers.max=3'
