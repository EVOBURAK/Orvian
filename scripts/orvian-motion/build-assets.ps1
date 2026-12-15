# Render the guide and four shortcuts. Requires Blender 5.2, FFmpeg and the
# dependencies in this directory (npm ci --legacy-peer-deps).
param(
    [string]$Blender = "blender",
    [string]$FFmpeg = "ffmpeg",
    [string]$Frames = (Join-Path ([IO.Path]::GetTempPath()) ("orvian-" + [guid]::NewGuid().ToString("N"))),
    [switch]$PackOnly
)
$ErrorActionPreference = "Stop"
$destination = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "../../assets/animations")).Path
if (!$PackOnly) {
    New-Item -ItemType Directory -Path $Frames -Force | Out-Null
    foreach ($scene in @("perform.py", "shortcuts.py")) {
        & $Blender --background --factory-startup --python-exit-code 1 --python (Join-Path $PSScriptRoot $scene) -- $Frames
        if ($LASTEXITCODE) { throw "Blender failed on $scene" }
    }
}
function Export-OrvianAtlas([string]$Name, [int]$Count, [int]$FPS, [string]$Filter, [int]$Quality, [string]$File) {
    for ($i=0; $i -lt $Count; $i++) {
        $frame = Join-Path $Frames ("{0}{1:00}.png" -f $Name, $i)
        if (!(Test-Path -LiteralPath $frame -PathType Leaf)) { throw "Missing animation frame $frame" }
    }
    $inputPattern = Join-Path $Frames ($Name + "%02d.png")
    & $FFmpeg -v error -y -framerate $FPS -i $inputPattern -vf $Filter -frames:v 1 -c:v libwebp -q:v $Quality (Join-Path $destination $File)
    if ($LASTEXITCODE) { throw "Could not encode $Name" }
}
$scenes = @("wave","lookout","flight","camera","compass","journal","summit","tools","launch","shield","luggage","surprise")
New-Item -ItemType Directory -Force -Path (Join-Path $destination 'guide') | Out-Null
foreach ($scene in $scenes) {
    # Keep both sides below 2048px so native decoders preserve the full resolution.
    for ($bank=0; $bank -lt 4; $bank++) {
        $start = $bank * 15
        for ($frame=$start; $frame -lt ($start+15); $frame++) {
            if (!(Test-Path -LiteralPath (Join-Path $Frames ("{0}{1:00}.png" -f $scene, $frame)))) { throw "Missing $scene $frame" }
        }
        & $FFmpeg -v error -y -start_number $start -i (Join-Path $Frames ($scene + "%02d.png")) -vf "trim=end_frame=15,tile=4x4:color=black@0" -frames:v 1 -c:v libwebp -q:v 91 (Join-Path $destination "guide/$scene-$bank.webp")
        if ($LASTEXITCODE) { throw "Could not encode $scene $bank" }
    }
    & $FFmpeg -v error -y -i (Join-Path $Frames ($scene + "00.png")) -frames:v 1 -c:v libwebp -q:v 92 (Join-Path $destination "guide/$scene-still.webp")
    if ($LASTEXITCODE) { throw "Could not encode $scene poster" }
}
foreach ($tile in @("nature","history","city","plan")) {
    Export-OrvianAtlas $tile 32 30 "scale=144:120:flags=lanczos,tile=8x4:color=black@0" 86 "shortcut-$tile.webp"
}
& node (Join-Path $PSScriptRoot "symbols.mjs")
if ($LASTEXITCODE) { throw "Could not render the navigation icons" }
Write-Output "Frame directory $Frames"
