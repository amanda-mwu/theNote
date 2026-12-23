<# Makes a backup and stops the pilot server. Accounts and letters stay. Guide: docs/PILOT.md #>
& "$PSScriptRoot/tools/pilot/run.ps1" -Command stop
exit $LASTEXITCODE
