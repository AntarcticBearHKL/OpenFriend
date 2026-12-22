# Create a desktop shortcut for the development build.
$root = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath("Desktop")
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut((Join-Path $desktop "OpenFriend.lnk"))
$shortcut.TargetPath = Join-Path $root "node_modules\electron\dist\electron.exe"
$shortcut.Arguments = "`"$root`""
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = Join-Path $root "assets\icon.ico"
$shortcut.Description = "OpenFriend desktop companion"
$shortcut.Save()
Write-Output "Shortcut written to $desktop\OpenFriend.lnk"
