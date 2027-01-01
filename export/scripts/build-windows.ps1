# Build helper for Koma ASS Studio (Rust + GPUI Windows Desktop)
param(
    [switch]$Release,
    [switch]$WithAudio,
    [switch]$WithLua,
    [switch]$CopyAssets
)

$ErrorActionPreference = "Stop"

Write-Host "== Koma ASS Studio: Windows GPUI Build ==" -ForegroundColor Cyan

if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    Write-Error "Rust/Cargo not found. Install via https://rustup.rs with the MSVC toolchain."
}

$features = @()
if ($WithAudio) { $features += "audio-decode" }
if ($WithLua)   { $features += "lua-macros" }

$argsList = @("build", "--target", "x86_64-pc-windows-msvc")
if ($Release) { $argsList += "--release" }
if ($features.Count -gt 0) {
    $argsList += "--features"
    $argsList += ($features -join ",")
}

Write-Host "Running: cargo $($argsList -join ' ')" -ForegroundColor Yellow
& cargo @argsList
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}

$profile = if ($Release) { "release" } else { "debug" }
$outDir = Join-Path $PSScriptRoot "..\target\x86_64-pc-windows-msvc\$profile"

if ($CopyAssets) {
    $srcAssets = Join-Path $PSScriptRoot "..\..\public\kara_effector"
    $dstAssets = Join-Path $outDir "assets\kara_effector"
    if (Test-Path $srcAssets) {
        Write-Host "Copying Kara Effector assets to $dstAssets" -ForegroundColor Green
        New-Item -ItemType Directory -Force -Path $dstAssets | Out-Null
        Copy-Item -Recurse -Force "$srcAssets\*" $dstAssets
    } else {
        Write-Warning "Assets folder not found at $srcAssets"
    }
}

Write-Host "Build complete -> $outDir\koma-ass-studio.exe" -ForegroundColor Green
