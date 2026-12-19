param(
    [ValidateSet('Prepare', 'Start', 'Stop', 'Check', 'Rehearse')]
    [string]$Mode = 'Start'
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$root = (Get-Location).Path
$state = Join-Path $root '.defense'
$tools = Join-Path $state 'tools'
$work = Join-Path $state 'runtime'
$local = Join-Path $work 'supabase'
$cli = Join-Path $tools 'supabase.exe'
$network = 'splitflow-defense-offline'
$endpoint = 'http://127.0.0.1:55421'
$env:DO_NOT_TRACK = '1'
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:SPLITFLOW_DEFENSE = '1'

function Assert-NativeSuccess([string]$message) {
    if ($LASTEXITCODE -ne 0) { throw $message }
}

function Initialize-Tools {
    if (!(Test-Path -LiteralPath $cli)) {
        New-Item -ItemType Directory -Force -Path $tools | Out-Null
        $zip = Join-Path $tools 'supabase_3.7.0_windows_amd64.zip'
        Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/supabase/cli/releases/download/v3.7.0/supabase_3.7.0_windows_amd64.zip' -OutFile $zip
        if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne '5f3bb0b416ef19ac8a8eb29b7dae003cf2cf71c5636689d209d56d6690c59621') {
            throw 'Unexpected Supabase CLI archive SHA-256.'
        }
        Expand-Archive -LiteralPath $zip -DestinationPath $tools -Force
    }
    npm.cmd ci
    Assert-NativeSuccess 'npm ci failed.'
}

function Start-Database {
    if (!(Test-Path -LiteralPath $cli)) { throw 'Run Prepare once while online.' }
    docker version --format '{{.Server.Version}}' | Out-Null
    Assert-NativeSuccess 'Open Docker Desktop and wait for its Linux engine.'
    # Docker Desktop can publish on all Windows interfaces even with the bridge bind option.
    # Verify the explicit owner-created narrow firewall rule before starting any containers.
    $firewall = (netsh advfirewall firewall show rule name='SplitFlow Defense Local Ports' verbose) -join "`n"
    if ($LASTEXITCODE -ne 0 -or $firewall -notmatch 'Enabled:\s+Yes' -or
        $firewall -notmatch 'Direction:\s+In' -or $firewall -notmatch 'Action:\s+Block' -or
        $firewall -notmatch 'LocalPort:\s+55421,55422,55424' -or
        $firewall -notmatch 'InterfaceTypes:\s+LAN,RAS,Wireless') {
        throw 'Configure the scoped Windows Firewall rule as described in docs/DEFENSE.md before starting.'
    }
    if (@(Get-NetFirewallProfile | Where-Object { !$_.Enabled }).Count) {
        throw 'Windows Firewall must be enabled for the local port protection.'
    }
    $settings = docker network inspect $network --format '{{.Internal}} {{index .Options "com.docker.network.bridge.host_binding_ipv4"}} {{index .Options "com.docker.network.bridge.enable_ip_masquerade"}}' 2>$null
    if ($LASTEXITCODE -ne 0) {
        docker network create --driver bridge --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 --opt com.docker.network.bridge.enable_ip_masquerade=false $network | Out-Null
        Assert-NativeSuccess 'Could not create the isolated defense network.'
        $settings = docker network inspect $network --format '{{.Internal}} {{index .Options "com.docker.network.bridge.host_binding_ipv4"}} {{index .Options "com.docker.network.bridge.enable_ip_masquerade"}}'
    }
    if ($settings -ne 'false 127.0.0.1 false') { throw 'Unexpected defense network settings.' }
    New-Item -ItemType Directory -Force -Path (Join-Path $local 'migrations') | Out-Null
    Copy-Item -LiteralPath 'supabase/config.jsonc' -Destination (Join-Path $local 'config.jsonc') -Force
    $source = Get-ChildItem 'supabase/migrations' -Filter '*.sql'
    foreach ($old in (Get-ChildItem (Join-Path $local 'migrations') -Filter '*.sql')) {
        if ($old.Name -notin $source.Name) { throw "Stale defense migration copy: $($old.Name). Review local migration history." }
    }
    foreach ($migration in $source) {
        Copy-Item -LiteralPath $migration.FullName -Destination (Join-Path $local 'migrations') -Force
    }

    $log = Join-Path $state 'start.log'
    & $cli start --workdir $work --network-id $network -x realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor 2> $log | Out-Null
    Assert-NativeSuccess 'Supabase start failed. Inspect the ignored .defense/start.log locally.'
}

function Set-LocalEnvironment {
    # Capture status silently: the CLI also returns local administrative credentials.
    $raw = & $cli status --workdir $work -o json 2> (Join-Path $state 'status.log')
    Assert-NativeSuccess 'The local Supabase stack is unavailable.'
    $settings = ($raw -join "`n") | ConvertFrom-Json
    if ($settings.API_URL -notin @($endpoint, 'http://localhost:55421')) { throw 'Refusing a non-defense Supabase URL.' }
    $publicKey = $settings.PUBLISHABLE_KEY
    if (!$publicKey) { $publicKey = $settings.ANON_KEY }
    $adminKey = $settings.SECRET_KEY
    if (!$adminKey) { $adminKey = $settings.SERVICE_ROLE_KEY }
    if (!$publicKey -or !$adminKey) { throw 'Local Supabase credentials were not returned.' }
    $env:NEXT_PUBLIC_SUPABASE_URL = $endpoint
    $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $publicKey
    $env:SPLITFLOW_LOCAL_ADMIN_KEY = $adminKey
    $env:APP_ORIGIN = 'http://127.0.0.1:3000'
    $env:REPORTING_TIME_ZONE = 'UTC'
    $env:AI_PROVIDER = 'mock'
    # Override any hosted AI configuration in .env.local before building or starting.
    $env:AI_RUNTIME_KEY = 'disabled'
    $env:AI_ALLOWED_GROUP_IDS = 'disabled'
    $env:GIGACHAT_AUTHORIZATION_KEY = 'disabled'
    $env:AI_API_KEY = 'disabled'
    # Node's built-in proxy support makes non-local HTTP(S) unavailable to the app.
    $env:NODE_USE_ENV_PROXY = '1'
    $env:HTTP_PROXY = 'http://127.0.0.1:1'
    $env:HTTPS_PROXY = 'http://127.0.0.1:1'
    $env:NO_PROXY = '127.0.0.1,localhost'
}

if ($Mode -eq 'Stop') {
    if (Test-Path -LiteralPath $cli) {
        & $cli stop --workdir $work | Out-Null
        Assert-NativeSuccess 'Could not stop the dedicated local stack.'
    }
    return
}

if ($Mode -eq 'Prepare') { Initialize-Tools }
Start-Database
Set-LocalEnvironment
node scripts/defense-data.mjs
Assert-NativeSuccess 'Demo seeding failed.'
Remove-Item Env:SPLITFLOW_LOCAL_ADMIN_KEY

if ($Mode -eq 'Check') {
    node tests/integration/defense.mjs
    Assert-NativeSuccess 'Local defense check failed.'
    return
}

npm.cmd run build
Assert-NativeSuccess 'Local production build failed.'
if ($Mode -eq 'Prepare') {
    Write-Host 'Preparation complete. Run scripts/defense.ps1 Start. Demo credentials: .defense/accounts.json'
    return
}
if ($Mode -eq 'Rehearse') {
    if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) {
        throw 'Stop the previous Next.js Start process before rehearsing.'
    }
    $startOptions = @{
        FilePath = (Get-Command node).Source
        ArgumentList = @('node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3000')
        WorkingDirectory = $root
        WindowStyle = 'Hidden'
        PassThru = $true
        RedirectStandardOutput = (Join-Path $state 'rehearsal-server.log')
        RedirectStandardError = (Join-Path $state 'rehearsal-server-errors.log')
    }
    $process = Start-Process @startOptions
    try {
        $ready = $false
        for ($i = 0; $i -lt 20; $i++) {
            try {
                if ((Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/' -TimeoutSec 2).StatusCode -eq 200) {
                    $ready = $true
                    break
                }
            } catch { Start-Sleep -Milliseconds 500 }
        }
        if (!$ready) { throw 'Local production server did not start.' }
        # Distinguish the app's local-only HTTP policy from actual host/container internet availability.
        $tcp = [System.Net.Sockets.TcpClient]::new()
        try {
            $connected = $tcp.ConnectAsync('1.1.1.1', 443).Wait(2000) -and $tcp.Connected
        } catch { $connected = $false } finally { $tcp.Dispose() }
        docker exec supabase_db_splitflow-defense curl --noproxy '*' --silent --connect-timeout 2 --max-time 4 https://1.1.1.1/ --output /dev/null
        $containerOnline = $LASTEXITCODE -eq 0
        Write-Host "External network probe: Windows reachable=$connected; PostgreSQL container reachable=$containerOnline"
        node tests/integration/defense.mjs
        Assert-NativeSuccess 'Local defense rehearsal failed.'
        Write-Host 'PASS cold production server rehearsal.'
    } finally {
        if (!$process.HasExited) { Stop-Process -Id $process.Id }
        & $cli stop --workdir $work | Out-Null
        Assert-NativeSuccess 'Could not stop the dedicated local stack.'
    }
    return
}
Write-Host 'SplitFlow local: http://127.0.0.1:3000'
Write-Host 'Demo credentials: .defense/accounts.json'
npm.cmd start -- --hostname 127.0.0.1 --port 3000
Assert-NativeSuccess 'Local Next.js server stopped unexpectedly.'
