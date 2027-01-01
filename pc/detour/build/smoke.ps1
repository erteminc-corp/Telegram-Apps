# Starts the packed game on a machine without a GPU (software Direct3D 12) and collects
# screenshots, the game's own report and the engine log. After a crash the game is run
# again under the Windows debugger, for the call stack.
param([string]$Symbols = "")
$ErrorActionPreference = "Stop"
$report = Join-Path (Get-Location) "report"
New-Item -ItemType Directory -Force $report | Out-Null
$exe = (Resolve-Path "Detour/Detour.exe").Path
Get-ChildItem Detour -Recurse -File | Select-Object @{n = "path"; e = { $_.FullName.Replace((Get-Location).Path, "") } }, Length | Format-Table -AutoSize | Out-String -Width 200 | Tee-Object "$report/files.txt"
$game = @("--rendering-driver", "d3d12", "--resolution", "640x360", "--fixed-fps", "60", "--verbose", "--log-file", "$report\engine.log", "--", "--smoke", $report)
$p = Start-Process $exe -ArgumentList $game -PassThru
$done = $p.WaitForExit(900000)
if (-not $done) { $p.Kill() }
$code = if ($done) { $p.ExitCode } else { "none, stopped after 15 minutes" }
Write-Host "Exit code $code"
if (Test-Path "$report/engine.log") {
  Get-Content "$report/engine.log" | Where-Object { $_ -notmatch "^Loading resource|^Completed load|Shader cache miss|^Shader '|^\s*$" } | Select-Object -First 250
  Write-Host "Last lines:"; Get-Content "$report/engine.log" -Tail 5
}
$cdb = "C:\Program Files (x86)\Windows Kits\10\Debuggers\x64\cdb.exe"
if ($done -and $code -ne 0 -and (Test-Path $cdb)) {
  Write-Host "Call stack:"
  $game[8] = "$report\engine-debug.log"
  $d = Start-Process $cdb -ArgumentList (@("-c", "`"sxd av;sxd eh;g;.lastevent;r;kn 40;~*kn 14;lm;q`"", "-G", $exe) + $game) -PassThru -NoNewWindow -RedirectStandardOutput "$report/stack.txt"
  if (-not $d.WaitForExit(300000)) { $d.Kill() }
  if ($Symbols -and (Test-Path $Symbols)) { python pc/detour/build/symbols.py $Symbols "$report/stack.txt" | Tee-Object "$report/stack-names.txt" } else { Get-Content "$report/stack.txt" -Tail 200 }
}
# Frame generation: one start for each kind that works without a certain graphics card.
$bad = @()
if ($done -and $code -eq 0) {
  New-Item -ItemType Directory -Force "$env:APPDATA/Detour" | Out-Null
  foreach ($kind in "fsr", "xess") {
    "[vendor_upscaling]`n`nframe_generation=`"$kind`"`n" | Set-Content -NoNewline "$env:APPDATA/Detour/override.cfg"
    $q = Start-Process $exe -ArgumentList "--rendering-driver", "d3d12", "--resolution", "640x360", "--fixed-fps", "60", "--verbose", "--log-file", "$report\generate-$kind.log", "--", "--generate", $report, $kind -PassThru
    $ended = $q.WaitForExit(300000)
    if (-not $ended) { $q.Kill() }
    $result = if ($ended) { $q.ExitCode } else { "none, stopped after 5 minutes" }
    Write-Host "Frame generation $kind, exit code $result"
    Get-Content "$report/generate-$kind.log" | Where-Object { $_ -match "Upscaling|ERROR|^\s+at:" } | Select-Object -First 40
    if (Test-Path "$report/generate-$kind.json") { Get-Content "$report/generate-$kind.json" -Raw | Write-Host } else { $bad += $kind }
    if ($result -ne 0) { $bad += $kind }
  }
  Remove-Item "$env:APPDATA/Detour/override.cfg"
}
# Small copies of the pictures in the log, for reviewers who can only read the log.
Add-Type -AssemblyName System.Drawing
foreach ($f in Get-ChildItem $report -Filter *.png) {
  $i = [Drawing.Image]::FromFile($f.FullName); $s = New-Object Drawing.Bitmap $i, 480, 270; $m = New-Object IO.MemoryStream
  $s.Save($m, [Drawing.Imaging.ImageFormat]::Jpeg); Write-Host "PICTURE $($f.BaseName) $([Convert]::ToBase64String($m.ToArray()))"; $i.Dispose()
}
if (-not (Test-Path "$report/report.json")) { Write-Error "No report from the game" }
$text = Get-Content "$report/report.json" -Raw; Write-Host $text
if (-not ($text | ConvertFrom-Json).done) { Write-Error "The game did not finish the test" }
if ($code -ne 0) { Write-Error "The game returned $code" }
if ($bad.Count) { Write-Error "Frame generation failed: $($bad -join ', ')" }
