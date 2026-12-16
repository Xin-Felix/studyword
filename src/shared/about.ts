/** “关于”页的固定信息。想换名字或仓库地址，只改这里 */
export const ABOUT = {
  name: 'StudyWord',
  /** 制作人，和 LICENSE 里的版权人一致 */
  author: 'huangxin',
  authorGithub: 'Xin-Felix',
  /** GitHub 仓库（owner/name）。“检查更新”读的就是这个仓库的最新发布 */
  repo: 'Xin-Felix/studyword',
  license: 'MIT'
} as const

const repoUrl = `https://github.com/${ABOUT.repo}`

/** 设置页上能点开的链接。页面只传名字，网址只在主进程里查这张表，页面没法让应用打开任意地址 */
export const LINK_URLS = {
  repo: repoUrl,
  releases: `${repoUrl}/releases`,
  issues: `${repoUrl}/issues`,
  license: `${repoUrl}/blob/main/LICENSE`,
  notices: `${repoUrl}/blob/main/THIRD_PARTY_NOTICES.md`,
  author: `https://github.com/${ABOUT.authorGithub}`
} as const

/** 最新发布页的兜底地址：接口没给出可信的地址时用它，GitHub 会自己跳到最新的那个发布 */
export const LATEST_RELEASE_URL = `${repoUrl}/releases/latest`

/** 发布页地址的固定前缀，接口返回的地址必须以它开头才会被打开 */
export const RELEASE_URL_PREFIX = `${repoUrl}/releases/`

/** 发布里安装包的下载地址的固定前缀，接口返回的地址必须以它开头才会被打开 */
export const RELEASE_DOWNLOAD_PREFIX = `${repoUrl}/releases/download/`
/** `latest` 指“有新版本时，那个发布的页面”；`download` 指“适合这台电脑的安装包”（没有就退回发布页） */
export type LinkKey = keyof typeof LINK_URLS | 'latest' | 'download'
