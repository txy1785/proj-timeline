import type { User } from '../api/types'
import type { LocationQuery } from 'vue-router'

/** 名单和个人页共用同一组可展开的统计项。逾期是否高亮与明细筛选保持一致。 */
export const memberMetrics = [
  { key:'deliveryOpenCount', label:'待交付', overdue:false },
  { key:'deliveryDoingCount', label:'进行中', overdue:false },
  { key:'deliveryOverdueCount', label:'逾期未交', overdue:true },
  { key:'deliveryWeekDueCount', label:'本周计划交付', overdue:false },
  { key:'openBugCount', label:'待处理 Bug', overdue:false },
  { key:'overdueBugCount', label:'逾期 Bug', overdue:true }
] as const
export type MemberMetric = typeof memberMetrics[number]

/** 只有缺省才表示全部。空值、重复参数或非法编号不能扩大为全员视图。 */
export function memberFilter(query: LocationQuery) {
  if (query.ownerId === undefined) return 'all'
  return typeof query.ownerId === 'string' && /^[1-9]\d*$/.test(query.ownerId) ? query.ownerId : 'invalid'
}

/** 从项目成员和跨项目进度跳回同一位负责人的项目任务。 */
export function memberTasks(projectId: number, ownerId: number, status?: 'DONE') {
  return { path: `/projects/${projectId}/work-items`, query: { ownerId, status } }
}

/**
 * 可作为负责人/执行人的项目成员：有效且非 VIEWER。
 * 口径只有一份（`requireAssignable` 在服务端同样拒绝停用与 VIEWER），页面不要各写一份 filter。
 */
export function selectableMembers(members: User[]): User[] {
  return members.filter((item) => item.active && item.globalRole !== 'VIEWER')
}

/** 任务详情和清单按同一候选集判断能否开工；我的任务只传本人。 */
export function hasAssignableOwner(ownerId: number | null | undefined, members: User[]): boolean {
  return !!ownerId && selectableMembers(members).some(member => member.id === ownerId)
}
