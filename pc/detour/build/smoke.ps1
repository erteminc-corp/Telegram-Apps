# Starts the packed game on a machine without a GPU (software Direct3D 12) and collects
# screenshots, the game's own report and the engine log.
$ErrorActionPreference = "Stop"
$report = Join-Path (Get-Location) "report"
New-Item -ItemType Directory -Force $report | Out-Null
$exe = Resolve-Path "Detour/Detour.exe"
Get-ChildItem Detour -Recurse -File | Select-Object @{n = "path"; e = { $_.FullName.Replace((Get-Location).Path, "") } }, Length | Format-Table -AutoSize | Out-String -Width 200 | Tee-Object "$report/files.txt"
$p = Start-Process $exe -ArgumentList "--rendering-driver", "d3d12", "--verbose", "--log-file", "`"$report\engine.log`"", "--", "--smoke", "`"$report`"" -PassThru
if (-not $p.WaitForExit(900000)) { $p.Kill(); Write-Error "The game did not finish in time" }
Write-Host "Exit code $($p.ExitCode)"
Get-Content "$report/engine.log" -Tail 80
if (-not (Test-Path "$report/report.json")) { Write-Error "No report from the game" }
Get-Content "$report/report.json"
if ($p.ExitCode -ne 0) { Write-Error "The game returned $($p.ExitCode)" }
