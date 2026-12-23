<# Builds the Android test app for the pilot server of this computer. Guide: docs/PILOT.md #>
param([string]$Address = '')
& "$PSScriptRoot/tools/pilot/run.ps1" -Command build -Address $Address
exit $LASTEXITCODE
