import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { trayIconFile } from '../../src/main/shell/tray-icon'
import { installerName } from '../../src/main/update/release'

const root = join(__dirname, '../..')
const file = (rel: string): string => join(root, rel)
const builderConfig = readFileSync(file('electron-builder.yml'), 'utf8')
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** 读 .ico 的目录项：边长（目录里的 0 表示 256）和对应的图像数据 */
function icoEntries(rel: string): { size: number; length: number; data: Buffer }[] {
  const buf = readFileSync(file(rel))
  expect([buf.readUInt16LE(0), buf.readUInt16LE(2)]).toEqual([0, 1]) // 保留位 0，类型 1 表示图标
  return Array.from({ length: buf.readUInt16LE(4) }, (_, i) => {
    const at = 6 + 16 * i
    const length = buf.readUInt32LE(at + 8)
    const offset = buf.readUInt32LE(at + 12)
    return { size: buf[at] || 256, length, data: buf.subarray(offset, offset + length) }
  })
}

describe('打包配置', () => {
  it('electron-builder.yml 引用的仓库内文件都存在', () => {
    const froms = [...builderConfig.matchAll(/^\s*(?:-\s+)?from:\s*(\S+)/gm)].map((m) => m[1]!)
    expect(froms.length).toBeGreaterThan(5)
    // node_modules 里的（Electron 自带的许可证）要装完依赖、下载 Electron 之后才有，这里不查
    for (const from of froms.filter((f) => !f.startsWith('node_modules/'))) {
      expect(existsSync(file(from)), from).toBe(true)
    }
  })

  it('托盘图标：代码里取的文件名，和打包配置复制到 Resources 的文件名一致', () => {
    const copiedTo = [...builderConfig.matchAll(/^\s*to:\s*(\S+)/gm)].map((m) => m[1])
    expect(copiedTo).toContain(trayIconFile('darwin'))
    expect(copiedTo).toContain(trayIconFile('win32'))
    // 彩色 .ico 只给 Windows 包用，不要混进 macOS 的包
    expect(builderConfig.slice(builderConfig.indexOf('\nwin:'))).toContain('to: tray.ico')
  })

  it('Windows 只出 x64 的安装包和 zip，产物名带版本号', () => {
    const win = builderConfig.slice(builderConfig.indexOf('\nwin:'))
    expect(win).toMatch(/target: nsis\s+arch: x64/)
    expect(win).toMatch(/target: zip\s+arch: x64/)
    expect(win).toContain('win-x64-setup.${ext}')
    expect(win).toContain('win-x64.${ext}')
  })
})

describe('Windows 图标', () => {
  const cases = [
    ['build/icon.ico', [16, 32, 48, 256]], // electron-builder 要求应用图标至少有 256 像素
    ['resources/tray.ico', [16, 32]]
  ] as const
  for (const [rel, mustHave] of cases) {
    it(`${rel} 是有效的 .ico，且含 ${mustHave.join('/')} 像素`, () => {
      const entries = icoEntries(rel)
      expect(entries.map((e) => e.size)).toEqual(expect.arrayContaining([...mustHave]))
      for (const e of entries) {
        expect(e.data.length).toBe(e.length)
        expect(e.data.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true)
        // PNG 头里的宽高要和目录项一致
        expect([e.data.readUInt32BE(16), e.data.readUInt32BE(20)]).toEqual([e.size, e.size])
      }
    })
  }
})

describe('Windows 打包脚本', () => {
  it('build-win.ps1 带 UTF-8 BOM：没有 BOM 时 Windows PowerShell 5.1 按系统代码页读，中文会乱码甚至解析失败', () => {
    const head = readFileSync(file('scripts/build-win.ps1')).subarray(0, 3)
    expect([...head]).toEqual([0xef, 0xbb, 0xbf])
  })

  it('build-win.ps1 里没有 PowerShell 会当成引号或短横线的字符（弯引号、长破折号）', () => {
    const text = readFileSync(file('scripts/build-win.ps1'), 'utf8')
    expect(text.match(/[\u2010-\u2015\u2018-\u201f]/g)).toBeNull()
  })

  it('build-win.ps1 把仓库复制到本机时，不复制 node_modules、dist 和带凭据的文件', () => {
    const text = readFileSync(file('scripts/build-win.ps1'), 'utf8')
    const line = text.split(/\r?\n/).find((l) => l.trimStart().startsWith('robocopy '))
    expect(line).toBeDefined()
    // 取出某个开关（/XD 排除目录、/XF 排除文件）后面跟着的名字，直到下一个开关
    const after = (flag: string): string[] => {
      const words = line!.trim().split(/\s+/)
      const rest = words.slice(words.indexOf(flag) + 1)
      const end = rest.findIndex((w) => w.startsWith('/'))
      return (end < 0 ? rest : rest.slice(0, end)).map((w) => w.replace(/^'|'$/g, ''))
    }
    expect(after('/XD')).toEqual(expect.arrayContaining(['node_modules', 'dist', '.git']))
    // *.Apifox.json 和 .env* 是 .gitignore 里标明的凭据文件
    const secrets = ['*.Apifox.json', '.env', '.env.*']
    expect(after('/XF')).toEqual(expect.arrayContaining(secrets))
    const ignored = readFileSync(file('.gitignore'), 'utf8').split(/\r?\n/)
    for (const name of secrets) expect(ignored).toContain(name)
  })

  it('build-win.bat 只含 ASCII：cmd 按系统代码页读文件，非 ASCII 字符可能被错误解析', () => {
    const bat = readFileSync(file('scripts/build-win.bat'))
    expect(bat.every((b) => b < 0x80)).toBe(true)
  })
})
describe('更新提示里“直接下载”挑的文件名，要和打包配置产出的一致', () => {
  const fill = (tpl: string, ext: string): string => tpl.replace('${version}', '0.2.4').replace('${ext}', ext)
  it('Windows：nsis 的 artifactName 就是 StudyWord-<版本>-win-x64-setup.exe', () => {
    const tpl = /^nsis:[\s\S]*?^\s+artifactName:\s*(\S+)/m.exec(builderConfig)?.[1]
    expect(tpl).toBeTruthy()
    expect(installerName('0.2.4', { os: 'win32', arch: 'x64' })).toBe(fill(tpl!, 'exe'))
  })
  it('macOS：dmg 只出 arm64，没有自定义文件名，所以是默认的 <产品名>-<版本>-arm64.dmg', () => {
    const product = /^productName:\s*(\S+)/m.exec(builderConfig)?.[1]
    const mac = /^mac:[\s\S]*?(?=^\S)/m.exec(builderConfig)?.[0] ?? ''
    expect(mac).toMatch(/target:\s*dmg\s+arch:\s*arm64/)
    expect(mac).not.toContain('artifactName')
    expect(/^dmg:[\s\S]*?(?=^\S)/m.exec(builderConfig)?.[0] ?? '').not.toContain('artifactName')
    expect(installerName('0.2.4', { os: 'darwin', arch: 'arm64' })).toBe(`${product}-0.2.4-arm64.dmg`)
  })
})
