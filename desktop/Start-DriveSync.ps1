param(
  [Parameter(Mandatory)][string]$LocalFolder,
  [Parameter(Mandatory)][string]$DriveFolder,
  [uri]$Server = "http://localhost:3030",
  [switch]$Once
)
$ErrorActionPreference = 'Stop'
if ($Server.Scheme -ne 'https' -and !($Server.Scheme -eq 'http' -and $Server.Host -in 'localhost','127.0.0.1')) {
  throw 'Use an HTTPS Drive URL or a local development server.'
}
$origin = $Server.GetLeftPart([System.UriPartial]::Authority)
$local = Get-Item -LiteralPath $LocalFolder
if (!$local.PSIsContainer -or $local.Parent -eq $null) { throw 'Choose a dedicated local folder.' }
$credential = Get-Credential -Message "Sign in to f0undr Drive at $origin with your email and password"
$login = @{ action='login'; email=$credential.UserName; password=$credential.GetNetworkCredential().Password } | ConvertTo-Json
$session = Invoke-RestMethod -Method Post -Uri "$origin/api/auth" -ContentType 'application/json' -Body $login -MaximumRedirection 0
$login = $null
$credential = $null
$headers = @{ Authorization = "Bearer " + $session.token }
$previous = @($env:DRIVE_TOKEN,$env:DRIVE_FOLDER_ID,$env:DRIVE_URL)
try {
  $listing = Invoke-RestMethod -Uri "$origin/api/items" -Headers $headers -MaximumRedirection 0
  $matchesFound = @($listing.folders | Where-Object { $_.name -ceq $DriveFolder -and $_.owner_id -eq $session.user.id })
  if ($matchesFound.Count -ne 1) { throw 'Choose a unique, existing top-level folder you own in My Drive.' }
  $env:DRIVE_TOKEN = $session.token
  $env:DRIVE_FOLDER_ID = $matchesFound[0].id
  $env:DRIVE_URL = $origin
  $options = @()
  if ($Once) { $options += '--once' }
  node (Join-Path $PSScriptRoot 'sync.mjs') $local.FullName @options
  if ($LASTEXITCODE -ne 0) { throw 'Sync stopped. Review the message above.' }
} finally {
  $env:DRIVE_TOKEN,$env:DRIVE_FOLDER_ID,$env:DRIVE_URL = $previous
  Invoke-RestMethod -Method Post -Uri "$origin/api/auth" -Headers $headers -ContentType 'application/json' -Body '{"action":"logout"}' -MaximumRedirection 0 | Out-Null
}
