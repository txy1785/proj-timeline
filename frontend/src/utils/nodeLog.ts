import type { ModuleItem, NodeLog, User } from '../api/types'
import { BUG_STATUS_LABELS } from './bug'
import { TASK_KIND_LABELS, TASK_STATUS_LABELS } from './task'
import { NODE_STATUS_LABELS, WORK_ITEM_TYPE_LABELS } from './workItem'

type Snapshot = Record<string, unknown>
type Change = { label: string; before?: string; value: string }

// 只展示业务字段。旧日志可能是 JSON 字符串，改期日志的后值可能用写库参数名。
const fields: Record<string, string> = {
  name: '名称', type: '类型', kind: '类型', status: '状态', description: '说明',
  ownerId: '负责人', moduleId: '分组',
  planStart: '计划开始', planEnd: '截止日', actualStart: '实际开始', actualEnd: '实际交付',
  blocked: '受阻', historical: '历史补录', reason: '原因', remark: '备注', sortOrder: '排序',
  requirements: '交付要求', requirementBaseline: '交付要求', requirementSnapshot: '交付要求',
  deliverables: '交付要求', attachmentIds: '关联文件', attachmentId: '关联文件',
  assigneeId: '处理人', estimateDays: '预计人天', dueDate: '截止日', relatedNodeId: '关联任务',
  situation: '情况', handling: '处理方式', workDate: '工作日期', days: '人天'
}
const aliases: Record<string, string> = {
  start: 'planStart', end: 'planEnd', owner: 'ownerId', sort: 'sortOrder',
  due: 'dueDate', assignee: 'assigneeId', estimate: 'estimateDays', related: 'relatedNodeId'
}
const deliveryLabels = { WANTED: '待提供', PROVIDED: '已提供' }
const referenceNames: Record<string, string> = { ownerId: 'ownerName', assigneeId: 'assigneeName', moduleId: 'moduleName' }

function isRecord(value: unknown): value is Snapshot {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function snapshot(raw: unknown): Snapshot {
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw) } catch { return {} }
  }
  if (!isRecord(raw)) return {}
  const result = { ...raw }
  for (const [alias, key] of Object.entries(aliases)) {
    if (Object.hasOwn(result, alias) && !Object.hasOwn(result, key)) result[key] = result[alias]
  }
  return result
}
function labelFor(labels: Record<string, string>, value: unknown) {
  return typeof value === 'string' && Object.hasOwn(labels, value) ? labels[value] : ''
}

/** 前后快照仅用于生成可读的变更，绝不把未识别的字段或原始对象渲染到页面。 */
export function nodeActivity(log: NodeLog, members: User[], modules: ModuleItem[]) {
  const before = snapshot(log.beforeValue)
  const after = snapshot(log.afterValue)
  const detail = log.detail || log.summary || log.description || '任务信息已更新'
  const taskStatus = /bug|缺陷/i.test(detail) || (after.kind ?? before.kind) === 'BUG' ? BUG_STATUS_LABELS : TASK_STATUS_LABELS
  const statuses = log.action?.startsWith('TASK_') ? taskStatus : log.action?.startsWith('DELIVERABLE_') ? deliveryLabels : NODE_STATUS_LABELS
  const action = detail.replaceAll('项目级工作项', '未分组任务').replaceAll('工作项', '任务')
    .replace(/\b[A-Z_]+\b/g, word => labelFor(statuses, word) || word)
  const sameName = typeof after.name === 'string' && after.name && after.name === before.name
  const title = sameName && (log.action === 'DELIVERABLE_UPDATE' || log.action === 'TASK_UPDATE')
    ? action + '「' + after.name + '」' : action

  function format(key: string, value: unknown): string {
    if (value === null && key === 'moduleId') return '未分组'
    if (value === null && (key === 'ownerId' || key === 'assigneeId')) return '未分配'
    if (value == null || value === '') return ''
    if (key === 'type') return labelFor(WORK_ITEM_TYPE_LABELS, value)
    if (key === 'kind') return labelFor(TASK_KIND_LABELS, value)
    if (key === 'status') return labelFor(statuses, value)
    if (key === 'blocked' || key === 'historical') return value === true || value === 1 || value === '1' || value === 'true' ? '是' : '否'
    if (key.endsWith('Id') && !/^[1-9]\d*$/.test(String(value))) return ''
    if (key === 'ownerId' || key === 'assigneeId') return members.find(m => m.id === Number(value))?.name || '成员 #' + Number(value)
    if (key === 'moduleId') return modules.find(m => m.id === Number(value))?.name || '分组 #' + Number(value)
    if (key === 'attachmentId' || key === 'relatedNodeId') return '#' + Number(value)
    if (key === 'attachmentIds' && Array.isArray(value)) return value.filter(Number.isInteger).map(id => '#' + id).join('、')
    if (['requirements', 'requirementBaseline', 'deliverables', 'requirementSnapshot'].includes(key)) {
      if (typeof value === 'number') return value ? value + ' 项' : ''
      const items = Array.isArray(value) ? value : [value]
      return items.map(item => {
        if (typeof item === 'string') return item
        if (!isRecord(item)) return ''
        const owner = format('ownerId', item.ownerId)
        const files = format('attachmentIds', item.attachmentIds)
        return [format('name', item.name), labelFor(deliveryLabels, item.status), owner && '负责人 ' + owner,
          format('remark', item.remark), files && '文件 ' + files].filter(Boolean).join(' · ')
      }).filter(Boolean).join('\n')
    }
    if (Array.isArray(value) && value.length === 3 && value.every(Number.isInteger) && /Start$|End$|Date$/.test(key)) {
      return value.map(n => String(n).padStart(2, '0')).join('-')
    }
    return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
  }

  const changes: Change[] = []
  const deleted = log.action?.endsWith('_DELETE')
  for (const [key, label] of Object.entries(fields)) {
    const nameKey = referenceNames[key]
    const was = Object.hasOwn(before, key) || (nameKey && Object.hasOwn(before, nameKey))
    const now = Object.hasOwn(after, key) || (nameKey && Object.hasOwn(after, nameKey))
    // 部分写入时，缺失的键不等于清空。只有明确发来的空值才表示移除。
    if (!now && !(deleted && was)) continue
    if (key === 'requirements' && after.requirementBaseline) continue
    if (key === 'historical' && !was && !after.historical) continue
    const display = (record: Snapshot) => (nameKey && format(nameKey, record[nameKey])) || format(key, record[key])
    let previous = display(before)
    let current = display(after)
    // 同名成员或模块之间仍可改派、移动。优先保留日志当时的名称，仅在同名时补编号。
    if (nameKey && Object.hasOwn(before, key) && Object.hasOwn(after, key)) {
      if (String(before[key]) === String(after[key])) continue
      if (previous && previous === current) {
        if (before[key] != null) previous += ' #' + before[key]
        if (after[key] != null) current += ' #' + after[key]
      }
    }
    if (deleted && !now) {
      if (previous) changes.push({ label, value: previous })
    } else if (current !== previous && (current || after[key] == null || after[key] === '' || Array.isArray(after[key]))) {
      changes.push({ label, before: previous, value: current || '已清空' })
    }
  }
  return { title, changes }
}
