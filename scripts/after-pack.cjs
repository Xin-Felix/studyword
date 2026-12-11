// electron-builder 打完包、做 dmg 之前执行：给 .app 做 ad-hoc 签名。
// Apple 芯片上的可执行文件必须带签名；没有开发者证书时用 ad-hoc（"-"）让整个包自洽。
// 注意：ad-hoc 签名没有稳定身份，每次重新打包后系统会把它当成“另一个应用”，
// 第一次读取钥匙串里的登录凭据时可能弹出授权框，点“始终允许”即可。
const { execFileSync } = require('node:child_process')
const path = require('node:path')

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' })
  console.log(`  • ad-hoc signed ${app}`)
}
