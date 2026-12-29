# Export the public author surface from the Windows build, never the player's profile.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$launcher = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$repo = (Resolve-Path -LiteralPath (Join-Path $launcher '../..')).Path
$output = Join-Path $launcher '.temp/installers'
$binary = Join-Path $output 'win-unpacked/rezics-launcher-host.exe'
$version = (Get-Content -LiteralPath (Join-Path $launcher 'package.json') -Raw | ConvertFrom-Json).version
if ($version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+$') { throw 'Expected a stable Launcher package version.' }
$target = Join-Path $output "rezics-launcher-author-$version-win-x64.zip"
$entries = [ordered]@{
    'rezics-launcher-host.exe' = $binary
    'Launcher Host Notices.md' = Join-Path $launcher 'THIRD_PARTY_NOTICES.md'
    'README.txt' = Join-Path $PSScriptRoot 'author-kit.txt'
}
# Keep the source layout for relative links. Avoid wildcards in authors' example folders.
$public = @(
    'packages/launcher-contract/extension.schema.json',
    'examples/launcher/agent-sdk/sdk.ts',
    'examples/launcher/agent-sdk/diorama/manifest.json',
    'examples/launcher/agent-sdk/diorama/fixture.json',
    'examples/launcher/agent-sdk/diorama/pack.json',
    'examples/launcher/extensions/README.md',
    'examples/launcher/extensions/sunday/manifest.json',
    'examples/launcher/extensions/sunday/fixture.json',
    'examples/launcher/github/publish-extension.yml'
)
foreach ($name in @('minecraft-info','minecraft-workspace','novel-workspace','shelves','starlight','starlight-folders','starlight-loader','starlight-workspace')) {
    $public += "examples/launcher/extensions/$name/manifest.json"
}
foreach ($name in @('agent-sdk','commands','command-palette','extension-sdk','extension-dependencies','extension-trust','github-releases','mod-providers','minecraft-models','marketplace','plugin-architecture','workbench')) {
    $public += "docs/capabilities/launcher/$name.md"
}
foreach ($path in $public) { $entries[$path] = Join-Path $repo $path }
foreach ($path in $entries.Values) {
    $item = Get-Item -LiteralPath $path
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or !$item.Length) {
        throw "Expected a regular nonempty file at $path."
    }
}

$staging = Join-Path $output ([Guid]::NewGuid().ToString() + '.zip')
try {
    $archive = [System.IO.Compression.ZipFile]::Open($staging, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($entry in $entries.GetEnumerator()) {
            [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $archive, $entry.Value, $entry.Key, [System.IO.Compression.CompressionLevel]::Optimal)
        }
    } finally {
        $archive.Dispose()
    }
    Move-Item -LiteralPath $staging -Destination $target -Force
} finally {
    if (Test-Path -LiteralPath $staging -PathType Leaf) { Remove-Item -LiteralPath $staging }
}
Get-FileHash -LiteralPath $target -Algorithm SHA256 | Format-List Hash, Path
