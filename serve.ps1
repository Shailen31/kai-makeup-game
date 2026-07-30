<#
  Local dev server for Kairo's Make up Extravaganza.
  ES modules need http:// (file:// is blocked by CORS), so run this and
  open the printed URL on your phone over the same Wi-Fi.

  Usage:  .\serve.ps1            # port 8080
          .\serve.ps1 -Port 9000
#>
param([int]$Port = 8080)

$root = $PSScriptRoot
$ip = (Get-NetIPAddress -AddressFamily IPv4 |
       Where-Object { $_.IPAddress -notlike '127.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
       Select-Object -First 1).IPAddress

Write-Host ""
Write-Host "  Kairo's Make up Extravaganza serving $root" -ForegroundColor Magenta
Write-Host "  this machine : http://localhost:$Port" -ForegroundColor Cyan
if ($ip) { Write-Host "  your phone   : http://${ip}:$Port" -ForegroundColor Cyan }
Write-Host "  Ctrl+C to stop"
Write-Host ""

# dev/serve.py sends no-store on everything; plain http.server lets browsers
# reuse stale ES modules across a reload, which looks like a fix not applying
python "$root\dev\serve.py" --port $Port --dir "$root"
