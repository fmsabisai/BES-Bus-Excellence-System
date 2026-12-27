# Builds the app that people install, checks it, and puts it on the website with its version and SHA-256 code.
# Before each release: raise versionCode and versionName in app/build.gradle.kts. See docs/driver-app.md.
param([string]$Tools = 'C:\claude_env\android-tools', [string]$Signing = 'C:\claude_env\BES App Signing Key\signing.properties')
$ErrorActionPreference = 'Stop'; $root = Split-Path $PSScriptRoot; if (-not (Test-Path $Signing)) { throw "The signing key was not found: $Signing" }
$env:JAVA_HOME = (Get-ChildItem "$Tools\jdk" -Directory)[0].FullName; $env:ANDROID_HOME = "$Tools\sdk"; $env:GRADLE_USER_HOME = "$Tools\gradle-home"; $env:BES_SIGNING = $Signing
& "$Tools\gradle\gradle-9.9.4\bin\gradle.bat" -p $PSScriptRoot --console=plain -q :app:lintRelease :app:assembleRelease; if ($LASTEXITCODE) { throw 'The build failed.' }
$apk = "$PSScriptRoot\app\build\outputs\apk\release\app-release.apk"; $bt = "$env:ANDROID_HOME\build-tools\36.1.0"
$who = & "$bt\apksigner.bat" verify --print-certs $apk; if ($LASTEXITCODE) { throw 'The signature is not right.' }; $who | Select-Object -First 2
$info = (& "$bt\aapt2.exe" dump badging $apk) -join "`n"; if ($info -notmatch "versionCode='(\d+)' versionName='([^']+)'") { throw 'No version.' }; $code = [int]$Matches[1]; $name = $Matches[2]
Copy-Item $apk "$root\web\app\BES-Driver.apk" -Force
$j = [ordered]@{ code = $code; name = $name; size = (Get-Item $apk).Length; sha256 = (Get-FileHash $apk -Algorithm SHA256).Hash.ToLower() } | ConvertTo-Json
[IO.File]::WriteAllText("$root\web\app\version.json", $j + "`n", (New-Object Text.UTF8Encoding $false)); $j
