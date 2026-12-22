# Register an unpacked REZICS Browser development build for this user.
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet('install', 'remove')]
    [string] $Action
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
    throw 'Use the Windows desktop to manage Start menu shortcuts.'
}

$programs = [Environment]::GetFolderPath([Environment+SpecialFolder]::Programs)
if (-not $programs) { throw 'The current user has no Start menu Programs folder.' }
$path = Join-Path $programs 'REZICS Browser (Development).lnk'
$browser = Join-Path $PSScriptRoot 'chrome.exe'
$icon = Join-Path $PSScriptRoot 'rezics-browser.ico'
$description = 'REZICS Browser local development build'
$shell = New-Object -ComObject WScript.Shell

if (Test-Path -LiteralPath $path) {
    $item = Get-Item -LiteralPath $path -Force
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Leaving an unrelated Start menu entry intact at $path"
    }
    $link = $shell.CreateShortcut($path)
    if ($link.TargetPath -ne $browser -or $link.Arguments -or $link.Hotkey -or
        $link.WorkingDirectory -ne $PSScriptRoot -or $link.Description -ne $description -or
        $link.WindowStyle -ne 1 -or $link.IconLocation -notin @("$icon, 0", "$icon,0")) {
        throw "Leaving a different or modified shortcut intact at $path"
    }
    if ($Action -eq 'remove') {
        Remove-Item -LiteralPath $path
        Write-Output "Removed the shortcut. Browser files and profile are unchanged."
    } else {
        Write-Output "Already registered at $path"
    }
    return
}
if ($Action -eq 'remove') { return }

foreach ($file in @($browser, $icon)) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
        throw 'Run desktop.ps1 from the unpacked browser archive.'
    }
}
# Publish without replacing another build's shortcut, even on concurrent installs.
$temporary = Join-Path $programs ([Guid]::NewGuid().ToString() + '.lnk')
try {
    $link = $shell.CreateShortcut($temporary)
    $link.TargetPath = $browser
    $link.WorkingDirectory = $PSScriptRoot
    $link.Description = $description
    $link.IconLocation = "$icon,0"
    $link.WindowStyle = 1
    $link.Save()
    [IO.File]::Move($temporary, $path)
} finally {
    if (Test-Path -LiteralPath $temporary -PathType Leaf) {
        Remove-Item -LiteralPath $temporary
    }
}
Write-Output "Start menu shortcut installed at $path"
