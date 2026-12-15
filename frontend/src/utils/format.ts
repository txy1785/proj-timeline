/** 后端 LocalDateTime 的 ISO 串转成 `YYYY-MM-DD HH:mm`，空值返回 `—`。 */
export function formatDateTime(value?: string): string {
  if (!value) return '—'
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(value)
  return match ? `${match[1]} ${match[2]}` : value
}

/** 列表只显示进展摘要，不解析附件归属或请求文件。摘要可能截断在附件编号中间。 */
export function formatProgressText(source: string) {
  const attachment = /(!?)\[((?:[^\]\\]|\\.)*)\]\(attachment:(?:\d+\)|\d*$)/g
  return source.replace(attachment, (_, image: string, label: string) =>
    image ? '［图片］' : '［附件］' + label.replace(/\\([\\[\]])/g, '$1'))
}

/** 同名成员、分组与系统选项只在有歧义时显示编号，业务值仍使用原 ID。 */
export function distinctLabels(items: {id:number; name:string}[], reserved: string[] = []) {
  const seen = new Set(reserved)
  const ambiguous = new Set<string>()
  for (const { name } of items) {
    if (seen.has(name)) ambiguous.add(name)
    seen.add(name)
  }
  const labels = new Map<number, string>()
  for (const { id, name } of items) {
    let label = name
    if (ambiguous.has(name)) {
      label = `${name} #${id}`
      // 有人可能直接把「姓名 #编号」作为原名，原名和系统选项都要避开。
      if (seen.has(label)) label = `${name}（编号 ${id}）`
      while (seen.has(label)) label += ` #${id}`
      seen.add(label)
    }
    labels.set(id, label)
  }
  return labels
}
