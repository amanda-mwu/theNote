<# Starts the private pilot server on this computer and says how to connect the phones. Guide: docs/PILOT.md
   -Install also opens the download of the app for half an hour. -Browser also opens a quick preview on this computer.
   -Address names this computer's network address if it is guessed wrong. #>
param([switch]$Install, [switch]$Browser, [string]$Address = '')
& "$PSScriptRoot/tools/pilot/run.ps1" -Command $(if ($Browser) { 'browser' } elseif ($Install) { 'install' } else { 'start' }) -Address $Address
exit $LASTEXITCODE
