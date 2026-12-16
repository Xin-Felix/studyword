import { LATEST_RELEASE_URL, LINK_URLS } from '../../shared/about'

/**
 * 把设置页传来的链接名换成真正的网址。不在表里的一律返回 null，
 * 所以页面（哪怕被注入了脚本）也没法让应用去打开任意地址。
 * latestUrl 是“有新版本时它的发布页”，主进程自己校验过；没有就用兜底的最新发布页。
 * downloadUrl 是“有新版本时适合这台电脑的安装包”，同样是主进程校验过的；没有就退回发布页。
 */
export function resolveLink(key: unknown, latestUrl: string | null, downloadUrl: string | null = null): string | null {
  if (key === 'download') return downloadUrl ?? latestUrl ?? LATEST_RELEASE_URL
  if (key === 'latest') return latestUrl ?? LATEST_RELEASE_URL
  if (typeof key === 'string' && Object.prototype.hasOwnProperty.call(LINK_URLS, key)) {
    return LINK_URLS[key as keyof typeof LINK_URLS]
  }
  return null
}
