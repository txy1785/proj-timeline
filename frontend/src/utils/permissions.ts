import type { ModuleItem, NodeItem, Task, User } from '../api/types'
import { taskGroupLabels } from './workItem'

export function isProjectManager(user: User | null | undefined, members: User[]): boolean {
  return !!user && user.active !== false && user.globalRole !== 'VIEWER'
    && (user.globalRole === 'ADMIN' || members.some(member => member.id === user.id && member.projectRole === 'PM'))
}

export function isWorkItemManager(user: User | null | undefined, members: User[], node?: NodeItem | null): boolean {
  return !!user && !!node && user.active !== false && user.globalRole !== 'VIEWER'
    && (isProjectManager(user, members) || node.ownerId === user.id || node.moduleOwnerId === user.id)
}

export function canManageNode(user: User | null | undefined, members: User[], node?: NodeItem | null): boolean {
  return node?.projectStatus === 'ACTIVE' && isWorkItemManager(user, members, node)
}

export function canManageTask(user: User | null | undefined, members: User[], node: NodeItem | null | undefined, task: Task): boolean {
  return !!user && user.active !== false && user.globalRole !== 'VIEWER' && node?.projectStatus === 'ACTIVE'
    && (isWorkItemManager(user, members, taskWorkItemContext(node, task)) || task.assigneeId === user.id)
}

export function taskWorkItemContext(node: NodeItem | null | undefined, task: Task): NodeItem | undefined {
  if (!node) return undefined
  if (task.kind !== 'BUG' || !task.originNodeId) return node
  return { ...node, id: task.originNodeId, name: task.originNodeName || node.name,
    status: task.originNodeStatus || node.status, ownerId: task.originOwnerId ?? node.ownerId,
    moduleOwnerId: task.originModuleOwnerId ?? undefined }
}

export function canChangeTaskStatus(user: User | null | undefined, members: User[], node: NodeItem | null | undefined, task: Task): boolean {
  const origin = taskWorkItemContext(node, task)
  return canManageTask(user, members, node, task) && (task.kind === 'BUG' ? origin?.status !== 'CANCELLED' : !isNodeClosed(origin))
}

export function canEditTask(user: User | null | undefined, members: User[], node: NodeItem | null | undefined, task: Task): boolean {
  const origin = taskWorkItemContext(node, task)
  return canManageNode(user, members, origin) && (task.kind === 'BUG' ? origin?.status !== 'CANCELLED' : !isNodeClosed(origin))
}

export function canEditModule(user: User | null | undefined, members: User[], module: Pick<ModuleItem, 'ownerId'>): boolean {
  return !!user && user.active !== false && user.globalRole !== 'VIEWER'
    && (isProjectManager(user, members) || module.ownerId === user.id)
}

/** 新建与移动共用的可选分组。移动时排除全部来源，不替代对原任务及归档状态的授权。 */
export function taskGroupTargets(user: User | null | undefined, members: User[], projectId: number,
  modules: (Omit<ModuleItem, 'projectId'> & { projectId?: number | null })[], sources: NodeItem[] = []) {
  const excluded = new Set(sources.map(node => node.moduleId ?? null))
  const groups = modules.filter(item => item.projectId == null || item.projectId === projectId)
  const labels = taskGroupLabels(groups)
  const options = groups
    .filter(item => !excluded.has(item.id) && canEditModule(user, members, item))
    .map(item => ({ value: String(item.id), label: labels.get(item.id) || item.name, ownerId: item.ownerId, ownerName: item.ownerName }))
  if (isProjectManager(user, members) && !excluded.has(null)) {
    const pm = members.find(member => member.projectRole === 'PM')
    options.push({ value: 'project', label: '未分组', ownerId: pm?.id || 0, ownerName: pm?.name || '' })
  }
  return options
}

export function isNodeClosed(node: NodeItem | null | undefined): boolean {
  return node?.status === 'DONE' || node?.status === 'CANCELLED'
}
