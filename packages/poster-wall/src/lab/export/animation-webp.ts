/**
 * Lab WebP 导出的浏览器侧 helper（同源附件下载）。
 */

/** 下载用的默认文件名。 */
export const EXPORT_WEBP_FILENAME = 'entrance-lab.webp'

/**
 * 触发同源附件下载（`/api/lab/export-webp/:id/file`）。
 *
 * @param fileUrl 同源文件 URL
 * @param filename 下载名
 */
export const downloadWebpFromUrl = (
  fileUrl: string,
  filename = EXPORT_WEBP_FILENAME,
): void => {
  const anchor = document.createElement('a')
  anchor.href = fileUrl
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}
