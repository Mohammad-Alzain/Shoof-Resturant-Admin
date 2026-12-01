# Copies a finished build into the folder IIS serves. Runs on the Shoof server (the Azure Pipelines agent).
#   -Source  the folder with the built site (it must contain index.html): dist/admin
#   -Target  the IIS folder of /admin; it must already exist. Its contents are replaced, so give it a folder that holds only this site.
param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$Target
)
$ErrorActionPreference = 'Stop'

# An unset Azure variable reaches the script as its own name, e.g. "$(DEPLOY_PATH)".
if ([string]::IsNullOrWhiteSpace($Target) -or $Target -like '$(*') {
  throw 'DEPLOY_PATH is not set: add it under Pipelines > Edit > Variables (the IIS folder of /admin).'
}
$Target = [IO.Path]::GetFullPath($Target)
if ($Target.TrimEnd('\').Length -le 3) { throw "Refusing to publish into a drive root: $Target" }
if (-not (Test-Path -LiteralPath $Target -PathType Container)) { throw "The target folder does not exist: $Target" }
if (-not (Test-Path -LiteralPath (Join-Path $Source 'index.html'))) { throw "No index.html in the build folder: $Source" }
if (-not (Test-Path -LiteralPath (Join-Path $Source 'web.config'))) { throw "No web.config in the build folder: $Source" }

Write-Host "Publishing $Source -> $Target"
robocopy $Source $Target /MIR /NFL /NDL /NJH /NP /R:2 /W:2
# robocopy: 0-7 means success (files copied, extra files removed...), 8 and above means a failure.
if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit code $LASTEXITCODE" }
$global:LASTEXITCODE = 0
Write-Host 'Published.'
