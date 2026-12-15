import type { ModuleItem, NodeItem, NodeStatus, WorkItemType } from '../api/types'

/** 同名组和系统选项重名时才显示编号。过滤权限或排除移动来源前，先按整个项目计算。 */
export function taskGroupLabels(modules: Pick<ModuleItem, 'id' | 'name'>[]) {
  const seen = new Set(['未分组', '全部分组'])
  const ambiguous = new Set<string>()
  for (const { name } of modules) {
    if (seen.has(name)) ambiguous.add(name)
    seen.add(name)
  }
  return new Map(modules.map(({ id, name }) => [id, ambiguous.has(name) ? `${name} #${id}` : name]))
}

/** 工作项类型的中文标签，全站唯一来源。 */
export const WORK_ITEM_TYPE_LABELS: Record<WorkItemType, string> = {
  FEATURE: '功能开发',
  TEST: '测试',
  MAINTENANCE: '维护',
  BUGFIX: '缺陷修复',
  OTHER: '其他'
}

export const WORK_ITEM_TYPE_TYPES: Record<WorkItemType, 'primary' | 'success' | 'warning' | 'danger' | 'info'> = {
  FEATURE: 'primary',
  TEST: 'success',
  MAINTENANCE: 'warning',
  BUGFIX: 'danger',
  OTHER: 'info'
}

export const WORK_ITEM_TYPES: WorkItemType[] = ['FEATURE', 'TEST', 'MAINTENANCE', 'BUGFIX', 'OTHER']

export const NODE_STATUS_LABELS: Record<NodeStatus, string> = {
  NOT_STARTED: '未开始', IN_PROGRESS: '进行中', DONE: '已交付', CANCELLED: '已取消'
}
export const NODE_STATUS_TYPES: Record<NodeStatus, 'primary' | 'success' | 'info'> = {
  NOT_STARTED: 'info', IN_PROGRESS: 'primary', DONE: 'success', CANCELLED: 'info'
}

/** 功能交付计数；取消项不进入交付分母，资料/Bug/历史任务不参与。 */
export function workItemCounts(items: Pick<NodeItem, 'status'>[]) {
  const active = items.filter(item => item.status !== 'CANCELLED')
  return { total: active.length, done: active.filter(item => item.status === 'DONE').length }
}

/** Closed features keep their original flags as history; current risk badges only describe open work. */
export function hasWorkItemRisk(node: Pick<NodeItem, 'status' | 'flags'>, risk: keyof NodeItem['flags']): boolean {
  return (node.status === 'NOT_STARTED' || node.status === 'IN_PROGRESS') && !!node.flags?.[risk]
}
