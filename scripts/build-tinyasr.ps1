# TinyASR (github.com/dkaraush/tinyasr, GPL-3.0) ni Android uchun quradi va modules/tinyasr ga ko'chiradi.
# Talablar: rustup (aarch64-linux-android, x86_64-linux-android target'lari), `cargo install cargo-ndk`, Android NDK.
# Foydalanish: pwsh scripts/build-tinyasr.ps1 [-Src E:\Portfolio\vendor\tinyasr]
param(
  [string]$Src = "E:\Portfolio\vendor\tinyasr",
  [string]$Ndk = "$env:LOCALAPPDATA\Android\Sdk\ndk\27.1.12297006"
)
$ErrorActionPreference = "Stop"
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
$env:ANDROID_NDK_HOME = $Ndk
$dest = Join-Path $PSScriptRoot "..\modules\tinyasr\android"

if (-not (Test-Path $Src)) { git clone --depth 1 https://github.com/dkaraush/tinyasr.git $Src }
Push-Location $Src
try {
  cargo ndk -t arm64-v8a -t x86_64 -P 24 build --release --features c-api
  if ($LASTEXITCODE -ne 0) { throw "cargo ndk build failed" }
} finally { Pop-Location }

$map = @{ "arm64-v8a" = "aarch64-linux-android"; "x86_64" = "x86_64-linux-android" }
foreach ($abi in $map.Keys) {
  $dir = Join-Path $dest "libs\$abi"
  New-Item -ItemType Directory -Force $dir | Out-Null
  Copy-Item (Join-Path $Src "target\$($map[$abi])\release\libtinyasr.a") $dir -Force
}
$inc = Join-Path $dest "src\main\cpp\include"
New-Item -ItemType Directory -Force $inc | Out-Null
Copy-Item (Join-Path $Src "include\tinyasr.h") $inc -Force
Write-Host "TinyASR tayyor: $dest\libs"
