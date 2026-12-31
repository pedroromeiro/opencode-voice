# Installs opencode-voice for OpenCode on native Windows.
#
#   irm https://raw.githubusercontent.com/pedroromeiro/opencode-voice/main/install.ps1 | iex
#
# Safe to run again: it updates the plugin and keeps existing keys and settings.
# Keep this file ASCII: Windows PowerShell 5.1 misreads UTF-8 without a BOM.

param(
  # Where to download the plugin. Ignored when run from inside a clone.
  [string]$Dir = "$env:LOCALAPPDATA\opencode-voice",
  # Don't ask anything: install dependencies, keep keys already set.
  [switch]$Yes,
  # Don't install programs with winget.
  [switch]$SkipDeps
)

function Install-OpenCodeVoice {
  param([string]$Dir, [bool]$Yes, [bool]$SkipDeps, [string]$ScriptDir)

  $ErrorActionPreference = "Stop"
  $repo = "https://github.com/pedroromeiro/opencode-voice.git"

  function Info($text) { Write-Host "==> $text" -ForegroundColor Cyan }
  function Test-Tool($name) { [bool](Get-Command $name -CommandType Application -ErrorAction SilentlyContinue) }
  function Update-SessionPath {
    $env:Path = @($env:Path,
      [Environment]::GetEnvironmentVariable("Path", "Machine"),
      [Environment]::GetEnvironmentVariable("Path", "User")) -join ";"
  }
  function Install-Tool($command, $id) {
    if (Test-Tool $command) { return }
    if (-not (Test-Tool "winget")) { throw "$command is missing. Install it, then run this again." }
    if (-not $Yes) {
      if ((Read-Host "Install $id with winget? [Y/n]") -match "^[nN]") { throw "$command is required." }
    }
    & winget install --id $id --exact --accept-source-agreements --accept-package-agreements | Out-Host
    Update-SessionPath
    if (-not (Test-Tool $command)) {
      throw "$command was not found after installing $id. Open a new terminal and run this again."
    }
  }
  function Invoke-Git {
    # git writes progress to stderr, which PowerShell 5.1 would treat as an error.
    $ErrorActionPreference = "Continue"
    & git @args 2>&1 | ForEach-Object { Write-Host "$_" }
    if ($LASTEXITCODE -ne 0) { throw "git $($args[0]) failed" }
  }
  function Save-Key($name, $label) {
    $saved = [Environment]::GetEnvironmentVariable($name, "User")
    $value = ""
    if (-not $Yes) {
      $hint = if ($saved) { "Enter keeps the saved one" } else { "hidden while typing, Enter to skip" }
      $secure = Read-Host "$label ($hint)" -AsSecureString
      $value = (New-Object Net.NetworkCredential("", $secure)).Password.Trim()
    }
    if (-not $value) {
      if ($saved) { return }
      Write-Warning "$name is not set. Run this again to add it."
      return
    }
    [Environment]::SetEnvironmentVariable($name, $value, "User")
    Set-Item "Env:$name" $value
  }
  function Set-Default($object, $name, $value) {
    if (-not $object.PSObject.Properties[$name]) {
      $object | Add-Member -NotePropertyName $name -NotePropertyValue $value
    }
  }

  if (-not (Test-Tool "opencode")) {
    Write-Warning "OpenCode was not found. Install it with: winget install --id Anomaly.OpenCode --exact"
  }
  if (-not $SkipDeps) {
    Install-Tool "ffplay" "Gyan.FFmpeg"
  }

  if ($ScriptDir -and (Test-Path "$ScriptDir\index.js") -and (Test-Path "$ScriptDir\lib\gemini-live.js")) {
    $Dir = $ScriptDir
    Info "Using the plugin in $Dir"
  } else {
    if (-not $SkipDeps) { Install-Tool "git" "Git.Git" }
    if (Test-Path "$Dir\.git") {
      Info "Updating $Dir"
      Invoke-Git -C $Dir pull --ff-only
    } elseif (Test-Path $Dir) {
      throw "$Dir already exists and is not a clone. Choose another folder with -Dir."
    } else {
      Info "Downloading to $Dir"
      Invoke-Git clone --depth 1 $repo $Dir
    }
    $Dir = (Resolve-Path $Dir).ProviderPath
  }

  Info "API keys: https://aistudio.google.com and https://fish.audio"
  Save-Key "GEMINI_API_KEY" "Gemini API key"
  Save-Key "FISHAUDIO_API_KEY" "Fish Audio API key"

  $base = if ($env:XDG_CONFIG_HOME) { $env:XDG_CONFIG_HOME } else { "$env:USERPROFILE\.config" }
  $file = "$base\opencode\cli.json"
  New-Item -ItemType Directory -Force "$base\opencode" | Out-Null
  $config = [pscustomobject]@{}
  if (Test-Path $file) {
    Copy-Item $file "$file.bak-opencode-voice" -Force
    $text = [IO.File]::ReadAllText($file)
    if ($text.Trim()) {
      try { $config = $text | ConvertFrom-Json } catch {
        throw "Could not read $file, so it was left unchanged. See the README to configure it by hand."
      }
    }
  }

  $google = "https://generativelanguage.googleapis.com/v1beta"
  $package = $Dir.Replace("\", "/")
  $entry = [pscustomobject]@{
    package = $package
    options = [pscustomobject][ordered]@{
      endpoint     = "$google/openai"
      model        = "gemini-3.5-flash-lite"
      apiKeyEnv    = "GEMINI_API_KEY"
      sttEndpoint  = $google
      sttModel     = "gemini-3.5-flash-lite"
      sttApiKeyEnv = "GEMINI_API_KEY"
      sttLiveModel = "gemini-transcribe-live-1"
      ttsEndpoint  = "https://api.fish.audio/v1"
      ttsModel     = "s2-pro"
      ttsApiKeyEnv = "FISHAUDIO_API_KEY"
    }
  }
  Set-Default $config '$schema' "https://opencode.ai/v2/cli.json"
  Set-Default $config "keybinds" ([pscustomobject]@{})
  Set-Default $config.keybinds "session.rename" "none"
  Set-Default $config "plugins" @()

  $found = $false
  $plugins = @(foreach ($plugin in @($config.plugins)) {
      $name = if ($plugin -is [string]) { $plugin } else { "$($plugin.package)" }
      $name = ($name.Replace("\", "/").TrimEnd("/") -split "/")[-1] -replace "@.*$", ""
      if ($found -or $name -ne "opencode-voice") { $plugin; continue }
      $found = $true
      # Settings the user already chose win; a fully configured entry is kept.
      if ($plugin -isnot [string] -and $plugin.options) { $plugin.package = $package; $plugin }
      else { $entry }
    })
  if (-not $found) { $plugins += $entry }
  $config.plugins = $plugins

  $json = ($config | ConvertTo-Json -Depth 50) + "`n"
  [IO.File]::WriteAllText($file, $json, (New-Object Text.UTF8Encoding $false))
  Info "Configured $file"
  Info "Done. Open a NEW terminal, start opencode, and press ctrl+r to dictate."
}

Install-OpenCodeVoice -Dir $Dir -Yes $Yes.IsPresent -SkipDeps $SkipDeps.IsPresent -ScriptDir $PSScriptRoot
