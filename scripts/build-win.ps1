<#
.SYNOPSIS
  在 Windows 上打包 StudyWord：生成 NSIS 安装包和免安装 zip（x64）。

.DESCRIPTION
  依次：检查环境、安装依赖、下载 Electron、编译、用 electron-builder 打包，最后列出产物和 SHA-256。
  不会运行单元测试（个别用例断言了 macOS 的文件权限，在 Windows 上会失败）。

.PARAMETER NoMirror
  不使用国内镜像。默认会给 npm、Electron 和 electron-builder 的下载设置 npmmirror 镜像；
  你已经设置过的环境变量和 npm 源不会被覆盖。

.PARAMETER SkipInstall
  跳过 npm ci 和 Electron 下载（node_modules 已经装好时用）。

.PARAMETER DirOnly
  只生成免安装目录 dist\win-unpacked，不做安装包和 zip，排查问题时更快。

.EXAMPLE
  scripts\build-win.bat
  scripts\build-win.bat -DirOnly
#>
[CmdletBinding()]
param(
  [switch]$NoMirror,
  [switch]$SkipInstall,
  [switch]$DirOnly
)

$ErrorActionPreference = 'Stop'
$clock = [System.Diagnostics.Stopwatch]::StartNew()

# 字符串里的变量一律写成 ${name}：变量名后面紧跟汉字时，PowerShell 会把汉字当成变量名的一部分

function Show-Step([string]$text) {
  Write-Host ''
  Write-Host "==> ${text}" -ForegroundColor Cyan
}

function Stop-Build([string]$text) {
  Write-Host ''
  Write-Host "打包失败：${text}" -ForegroundColor Red
  exit 1
}

# 紧跟在 node、npm 这类外部命令后面调用：退出码不是 0 就停下
function Assert-Native([string]$what, [string]$hint = '') {
  if ($LASTEXITCODE -ne 0) {
    $msg = "${what} 没有成功（退出码 ${LASTEXITCODE}）。"
    if ($hint -ne '') { $msg = "${msg}`n${hint}" }
    Stop-Build $msg
  }
}

# 网络共享（\\主机\共享）或映射的网络盘。虚拟机里的「共享文件夹」（比如 Parallels 的 \\Mac\Home）也算
function Test-NetworkPath([string]$path) {
  if ($path.StartsWith('\\')) { return $true }
  try {
    $driveRoot = [System.IO.Path]::GetPathRoot($path)
    return ([System.IO.DriveInfo]$driveRoot).DriveType -eq [System.IO.DriveType]::Network
  } catch {
    return $false
  }
}

if ($env:OS -ne 'Windows_NT') { Stop-Build '这个脚本只能在 Windows 上运行。' }

# 脚本放在 scripts\ 下，上一级就是仓库根目录
$repoRoot = Split-Path -Parent $PSScriptRoot
$copiedFromShare = $false

# 仓库在网络共享或虚拟机共享文件夹里时（Parallels 的 \\Mac\Home、\\psf\Home，Windows 的桌面、下载、文档也在其中），不能直接在那里打包：
# npm ci 会先清空 node_modules，共享里那份通常是 Mac 装的，删到一半就失败，会把它弄坏；
# npm 起的 cmd.exe 又不支持把网络路径当工作目录，编译会找不到文件。
# 所以先把源码复制到本机再打，共享里的文件一个都不改。不复制 node_modules、dist 这些大目录，也不复制带凭据的文件。
if (Test-NetworkPath $PSScriptRoot) {
  $localBase = $env:LOCALAPPDATA
  if (-not $localBase) { $localBase = $env:TEMP }
  $work = Join-Path $localBase 'StudyWord-build'
  if (Test-NetworkPath $work) { Stop-Build "本机副本的位置也在网络共享上（${work}），没法用。" }
  Show-Step "仓库在网络共享上（${repoRoot}），先把源码复制到本机：${work}"
  robocopy $repoRoot $work /E /XD node_modules out dist .git .vite coverage /XF '*.Apifox.json' '.env' '.env.*' '.DS_Store' /NFL /NDL /NJH /NJS /NP
  # robocopy 的退出码 0 到 7 都是成功（复制了几个文件、有没有多余文件），8 以上才是出错
  if ($LASTEXITCODE -ge 8) { Stop-Build "复制源码失败（robocopy 退出码 ${LASTEXITCODE}）。" }
  $global:LASTEXITCODE = 0
  $repoRoot = $work
  $copiedFromShare = $true
}

Set-Location -LiteralPath $repoRoot
$root = (Get-Location).Path
if (-not (Test-Path -LiteralPath 'package.json')) { Stop-Build "在 ${root} 下没有找到 package.json。" }

Show-Step '检查环境'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Stop-Build '没有找到 Node.js。请先安装 Node.js 22.12 或更高版本：https://nodejs.org/'
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Stop-Build '没有找到 npm（它应该随 Node.js 一起安装）。'
}
$nodeVersion = (node -v | Out-String).Trim()
$nodeOk = $false
if ($nodeVersion -match '^v(\d+)\.(\d+)') {
  $major = [int]$Matches[1]
  $minor = [int]$Matches[2]
  $nodeOk = ($major -gt 22) -or ($major -eq 22 -and $minor -ge 12)
}
if (-not $nodeOk) { Stop-Build "Node.js 版本不符合（当前 ${nodeVersion}），需要 22.12 或更高。" }
Write-Host "Node.js ${nodeVersion}"

# 上一次打出来的免安装版如果还在运行，文件被占用，electron-builder 没法覆盖
$unpacked = Join-Path $root 'dist\win-unpacked'
if ((Test-Path -LiteralPath $unpacked) -and (Get-Process -Name StudyWord -ErrorAction SilentlyContinue)) {
  Write-Warning '检测到 StudyWord 正在运行。如果它是 dist\win-unpacked 里的那份，请先在托盘图标上右键选「退出 StudyWord」，否则文件被占用，打包会失败。'
}

if (-not $NoMirror) {
  if (-not $env:ELECTRON_MIRROR) { $env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/' }
  if (-not $env:ELECTRON_BUILDER_BINARIES_MIRROR) {
    $env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
  }
  Write-Host '下载走 npmmirror 镜像（加 -NoMirror 可以关掉）'
}

if ($SkipInstall) {
  Show-Step '跳过安装依赖'
  $ready = (Test-Path -LiteralPath 'node_modules\electron-builder\cli.js') -and
    (Test-Path -LiteralPath 'node_modules\electron\dist\electron.exe')
  if (-not $ready) { Stop-Build 'node_modules 里缺少 electron-builder 或 Windows 版 Electron，请去掉 -SkipInstall 再运行。' }
} else {
  Show-Step '安装依赖（npm ci，会先清空 node_modules）'
  # --ignore-scripts：不执行依赖包自带的安装脚本；下面单独下载 Electron
  $npmArgs = @('ci', '--ignore-scripts', '--no-audit', '--no-fund')
  if (-not $NoMirror) {
    # 只在 npm 源还是官方源时才换镜像；package-lock.json 里有校验和，镜像给错内容会直接报错
    $registry = (npm config get registry | Out-String).Trim()
    if ($registry -eq 'https://registry.npmjs.org/') { $npmArgs += '--registry=https://registry.npmmirror.com/' }
  }
  npm @npmArgs
  Assert-Native 'npm ci'

  Show-Step '下载 Electron（Windows x64）'
  # 固定成 x64：即使在 ARM 版 Windows 上，也只打 x64 的包
  $env:ELECTRON_INSTALL_PLATFORM = 'win32'
  $env:ELECTRON_INSTALL_ARCH = 'x64'
  node node_modules\electron\install.js
  Assert-Native '下载 Electron'
}

Show-Step '编译（electron-vite build）'
npm run build
Assert-Native '编译'

Show-Step '打包（electron-builder）'
$builderArgs = @('--win', '--x64', '--publish', 'never')
if ($DirOnly) { $builderArgs += '--dir' }
node node_modules\electron-builder\cli.js @builderArgs
Assert-Native 'electron-builder' ('常见原因：1) 下载超时，重试一次；2) 提示 Cannot create symbolic link，' +
  '请开启 Windows 的「开发者模式」，或用管理员身份重新运行；3) dist 目录里有文件被占用，先退出 StudyWord。')

Show-Step '产物'
$version = (node -p "require('./package.json').version" | Out-String).Trim()
Assert-Native '读取版本号'
if ($DirOnly) {
  if (-not (Test-Path -LiteralPath (Join-Path $unpacked 'StudyWord.exe'))) {
    Stop-Build "没有生成 ${unpacked}\StudyWord.exe，请往上翻 electron-builder 的输出。"
  }
  Write-Host "免安装目录：${unpacked}"
  Write-Host "直接运行：${unpacked}\StudyWord.exe"
} else {
  $files = @(Get-ChildItem -LiteralPath (Join-Path $root 'dist') -File |
    Where-Object { $_.Name -like "StudyWord-${version}-win-x64*" })
  if ($files.Count -eq 0) {
    Stop-Build "dist 里没有 StudyWord-${version}-win-x64* 这样的文件，请往上翻 electron-builder 的输出。"
  }
  foreach ($f in $files) {
    $hash = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLower()
    Write-Host ('{0}  {1:N1} MB' -f $f.Name, ($f.Length / 1MB))
    Write-Host "  SHA-256 ${hash}"
  }
}

$clock.Stop()
Write-Host ''
Write-Host ('完成，用时 {0:N0} 秒。' -f $clock.Elapsed.TotalSeconds) -ForegroundColor Green
if ($copiedFromShare) {
  Write-Host "这次是从共享文件夹复制源码到本机再打的，产物在 ${root}\dist ，共享里的仓库没有改动。"
}
if (-not $DirOnly) {
  Write-Host '安装包没有代码签名：第一次运行时 SmartScreen 会提示「Windows 已保护你的电脑」，点「更多信息」，再点「仍要运行」。'
}
