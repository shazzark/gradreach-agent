# Run after deploying the beta build. Changes Fly secrets and restarts the app.
param([string]$AppName = 'gradreach-agent', [string]$Model = 'deepseek-v4-flash')
$ErrorActionPreference = 'Stop'
$fly = "$env:USERPROFILE\.fly\bin\fly.exe"
if (!(Test-Path $fly)) { $fly = (Get-Command fly).Source }
if ($Model -cnotmatch '^deepseek-[a-z0-9.-]{1,90}$') { throw 'Check your DeepSeek model ID.' }
& $fly ssh console -a $AppName -C 'test -f dist/interfaces/check-beta.js'
if ($LASTEXITCODE -ne 0) { throw 'Check Fly access and deploy the updated build first.' }
function Read-ProviderSecret([string]$Label) {
  $secret = Read-Host $Label -AsSecureString
  try {
    $value = [System.Net.NetworkCredential]::new('', $secret).Password.Trim()
    if ($value -cnotmatch '^[a-zA-Z0-9_.-]{12,256}$') { throw 'Check the key format.' }
    return $value
  } finally { $secret.Dispose() }
}
try {
  $ai = Read-ProviderSecret 'DeepSeek API key'
  $web = Read-ProviderSecret 'Brave Search API key'
  if ($ai -ceq $web) { throw 'Use separate provider keys.' }
  @("GRADREACH_AI_PROVIDER=deepseek", "DEEPSEEK_MODEL=$Model", "DEEPSEEK_API_KEY=$ai", "SEARCH_PROVIDER_API_KEY=$web") |
    & $fly secrets import -a $AppName
  if ($LASTEXITCODE -ne 0) { throw 'Fly secret import failed.' }
} finally {
  Remove-Variable ai,web -ErrorAction SilentlyContinue
}
& $fly ssh console -a $AppName -C 'node dist/interfaces/check-beta.js'
if ($LASTEXITCODE -ne 0) { throw 'Configuration check failed. See docs/web-beta.md.' }
