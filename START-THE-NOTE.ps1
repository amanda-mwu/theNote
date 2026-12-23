<# Starts the private pilot server on this computer and says how to connect the phones. Guide: docs/PILOT.md
   -Browser also opens a quick preview on this computer. -Address names this computer's network address if it is guessed wrong. #>
param([switch]$Browser, [string]$Address = '')
& "$PSScriptRoot/tools/pilot/run.ps1" -Command $(if ($Browser) { 'browser' } else { 'start' }) -Address $Address
exit $LASTEXITCODE
