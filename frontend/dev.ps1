# 启动识舟前端开发服务器
# 用法：右键「使用 PowerShell 运行」，或在终端执行  ./dev.ps1
# 说明：优先用系统里装好的 Node；找不到就退回本机 DSH 运行时自带的 Node。

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$port = 5173

function Find-Node {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }

  $fallback = 'C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
  if (Test-Path $fallback) { return $fallback }

  return $null
}

$node = Find-Node
if (-not $node) {
  Write-Host '没有找到 Node.js。' -ForegroundColor Red
  Write-Host '请先安装 Node.js LTS：https://nodejs.org/zh-cn/download' -ForegroundColor Yellow
  Write-Host '装完后重新运行本脚本即可。'
  Read-Host '按回车退出'
  exit 1
}

# 让子进程（vite 调用的 node）也能找到 node
$nodeDir = Split-Path $node -Parent
if ($env:PATH -notlike "*$nodeDir*") { $env:PATH = "$nodeDir;$env:PATH" }

$pnpmMjs = 'C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.mjs'

if (-not (Test-Path (Join-Path $PSScriptRoot 'node_modules'))) {
  Write-Host '首次运行，正在安装依赖…（约 30 秒）' -ForegroundColor Cyan
  if (Test-Path $pnpmMjs) {
    & $node $pnpmMjs install
  } else {
    & npm install
  }
}

Write-Host ''
Write-Host "  识舟 · 开发服务器" -ForegroundColor Yellow
Write-Host "  http://localhost:$port/" -ForegroundColor Green
Write-Host '  改代码会自动刷新；Ctrl+C 停止' -ForegroundColor DarkGray
Write-Host ''

if (Test-Path $pnpmMjs) {
  & $node $pnpmMjs dev --port $port --strictPort
} else {
  & npm run dev -- --port $port --strictPort
}
