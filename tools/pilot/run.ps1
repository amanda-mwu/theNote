# Shared by the three scripts in the main folder. Looks for Node.js, runs one pilot command and keeps the window readable.
param([Parameter(Mandatory)][string]$Command, [string]$Address = '')
$root = Split-Path (Split-Path $PSScriptRoot)
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host 'Node.js is not installed. Get version 24 (LTS) from https://nodejs.org, then run this again.' -ForegroundColor Red
  $code = 1
} elseif (($Command -in 'build', 'browser') -and -not (Test-Path (Join-Path $root 'node_modules'))) {
  Write-Host 'Getting the building blocks of the app. This happens once and takes a few minutes ...'
  Push-Location $root; try { npm ci --no-audit --no-fund } finally { Pop-Location }
  $code = $LASTEXITCODE
  if ($code -ne 0) { Write-Host 'That did not work. Check the internet connection and try again.' -ForegroundColor Red }
} else { $code = 0 }
if ($code -eq 0) {
  $arguments = @((Join-Path $root 'scripts/pilot.mjs'), $Command)
  if ($Address) { $arguments += @('--address', $Address) }
  & $node.Source @arguments
  $code = $LASTEXITCODE
}
# Started with a right click: leave the text on the screen.
if ($Host.Name -eq 'ConsoleHost' -and -not [Console]::IsInputRedirected -and -not $env:CI) { Read-Host "`nPress Enter to close" | Out-Null }
exit $code
