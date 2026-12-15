<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter, type LocationQuery, type LocationQueryRaw } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import { api } from '../api/client'
import { errorText, isDefiniteFailure, UNKNOWN_HINT, useTaskEntryGuard } from '../composables/useTaskEntryGuard'
import TaskQuickAdd from '../components/TaskQuickAdd.vue'
import type { ModuleItem, NodeItem, NodeStatus } from '../api/types'
import { useAuthStore } from '../stores/auth'
import { useProjectContext } from '../composables/useProjectContext'
import { canEditModule, isWorkItemManager, taskGroupTargets } from '../utils/permissions'
import { NODE_STATUS_LABELS, NODE_STATUS_TYPES, hasWorkItemRisk, taskGroupLabels, workItemCounts } from '../utils/workItem'
import { compareOptionalDates } from '../utils/date'
import { scheduleProgress } from '../utils/progress'
import { memberFilter, selectableMembers as assignable } from '../utils/member'
import TaskActions from '../components/TaskActions.vue'
import TaskPlan from '../components/TaskPlan.vue'
import LatestProgress from '../components/LatestProgress.vue'
import ModuleFormDialog from '../components/ModuleFormDialog.vue'
import ProjectOverviewView from './ProjectOverviewView.vue'
import WorkItemFormDialog from '../components/WorkItemFormDialog.vue'
import BugReportDialog from '../components/BugReportDialog.vue'

const route = useRoute()
const id = Number(route.params.id)
const router = useRouter()
const auth = useAuthStore()
const { project, members, loading, error, businessDate, isPm, canCreateWorkItem, refresh } = useProjectContext(id)
const RISKS = ['exception', 'overdue', 'blocked', 'near']
const PENDINGS = ['unscheduled', 'unassigned', 'today']
const BATCH_LIMIT = 50
const defaultFilters = () => ({ q: '', module: 'all', owner: 'all', status: 'OPEN', risk: '', pending: '', mine: false })
const grouped = ref(false)
const moduleDialog = ref(false)
const workItemDialog = ref(false)
const bugDialog = ref(false)
const selectedModuleId = ref<number | null>()
const quickAdd = ref<InstanceType<typeof TaskQuickAdd>>()
const filters = reactive(defaultFilters())
const collapsed = reactive<Record<string, boolean>>({})
const isOpen = (node: NodeItem) => ['NOT_STARTED', 'IN_PROGRESS'].includes(node.status)
const active = computed(() => project.value?.status === 'ACTIVE')
const pmId = computed(() => members.value.find(member => member.projectRole === 'PM')?.id || 0)
const allNodes = computed(() => [...(project.value?.modules.flatMap(module => module.nodes || []) || []), ...(project.value?.projectWorkItems || [])])
const hasManagement = computed(() => isPm.value || allNodes.value.some(node => isWorkItemManager(auth.user, members.value, node)) || project.value?.modules.some(module => canEditModule(auth.user, members.value, module)))
const canReportBug = computed(() => !auth.isViewer && active.value && allNodes.value.some(node => node.status !== 'CANCELLED'))
const filtersOpen = ref(false)
// 负责人决定整个页面的统计范围，状态、关键词和分组只筛选下方的任务。
const personal = computed(() => filters.owner !== 'all')
const ownerNodes = computed(() => personal.value
  ? allNodes.value.filter(node => String(node.ownerId) === filters.owner && !!node.ownerId)
  : allNodes.value)
const progress = computed(() => scheduleProgress(ownerNodes.value, businessDate.value, personal.value ? undefined : project.value))
const manager = computed(() => members.value.find(member => member.projectRole === 'PM'))
const dueToday = (node: NodeItem) => !!businessDate.value && isOpen(node) && node.planEnd === businessDate.value
const scopes = computed(() => {
  const tasks = ownerNodes.value
  const open = progress.value.total - progress.value.done
  const doing = tasks.filter(node => node.status === 'IN_PROGRESS').length
  return [
    { label: '未交付', count: open, patch: {} },
    ...(personal.value ? [
      { label: '进行中', count: doing, patch: {status:'IN_PROGRESS'} },
      { label: '未开始', count: open - doing, patch: {status:'NOT_STARTED'} }
    ] : []),
    { label: '逾期', count: progress.value.behind, patch: {risk:'overdue'} },
    { label: '受阻', count: progress.value.blocked || 0, patch: {risk:'blocked'} },
    { label: '今天到期', count: tasks.filter(dueToday).length, patch: {pending:'today'} },
    { label: '待排期', count: progress.value.unscheduled || 0, patch: {pending:'unscheduled'} },
    ...(!personal.value ? [{ label: '未分配', count: tasks.filter(n => isOpen(n) && !n.ownerId).length, patch: {pending:'unassigned'} }] : []),
    { label: '已交付', count: progress.value.done, patch: {status:'DONE'} }
  ]
})
function selected(patch: Partial<typeof filters>) {
  const expected = {...defaultFilters(), owner:filters.owner, ...patch}
  return (Object.keys(expected) as (keyof typeof filters)[]).every(k => filters[k] === expected[k])
}
const filtering = computed(() => !selected({}))
const advanced = computed(() => !scopes.value.some(s => selected(s.patch)))
function priority(node: NodeItem) {
  if (!isOpen(node)) return 4
  if (hasWorkItemRisk(node,'overdue') || hasWorkItemRisk(node,'blocked')) return 0
  if (dueToday(node)) return 1
  return node.planEnd ? 2 : 3
}
const filteredNodes = computed(() => ownerNodes.value.filter(node => {
  if (filters.q && !`${node.name} ${node.description || ''}`.toLowerCase().includes(filters.q.trim().toLowerCase())) return false
  if (filters.module !== 'all' && (filters.module === 'project' ? !!node.moduleId : node.moduleId !== Number(filters.module))) return false
  if (filters.status === 'OPEN' ? !isOpen(node) : filters.status === 'ALL' ? node.status === 'CANCELLED' : node.status !== filters.status) return false
  if (filters.mine && !isWorkItemManager(auth.user, members.value, node)) return false
  if (filters.risk && !['NOT_STARTED', 'IN_PROGRESS'].includes(node.status)) return false
  if (filters.risk === 'exception' && !node.flags?.overdue && !node.flags?.blocked) return false
  if (filters.risk === 'overdue' && !node.flags?.overdue) return false
  if (filters.risk === 'blocked' && !node.flags?.blocked) return false
  if (filters.risk === 'near' && !node.flags?.near) return false
  if (filters.pending && !isOpen(node)) return false
  if (filters.pending === 'today' && !dueToday(node)) return false
  if (filters.pending === 'unscheduled' && node.planEnd) return false
  if (filters.pending === 'unassigned' && node.ownerId) return false
  return true
}).sort((a,b) => priority(a) - priority(b) || (a.status === 'DONE' && b.status === 'DONE'
  ? (b.actualEnd || '').localeCompare(a.actualEnd || '') : compareOptionalDates(a.planEnd, b.planEnd)) || b.id - a.id))
const groupLabels = computed(() => taskGroupLabels(project.value?.modules || []))
// 分组进度按整组计算，筛选只影响下方列出的任务。
const groups = computed(() => {
  const visible = filteredNodes.value
  const includeEmpty = !filters.q.trim() && filters.owner === 'all' && ['ALL','OPEN'].includes(filters.status) && !filters.risk && !filters.pending && !filters.mine
  function group(key:string, tasks:NodeItem[], nodes:NodeItem[], module?:ModuleItem) {
    return {
      id:module?.id || 0, key, name:module ? groupLabels.value.get(module.id) : '未分组', ownerId:module?.ownerId, ownerName:module?.ownerName,
      counts:workItemCounts(tasks), overdue:tasks.filter(node=>hasWorkItemRisk(node,'overdue')).length,
      totalNodes:tasks.length, nodes
    }
  }
  const modules=project.value?.modules || []
  if ((!grouped.value && filters.module==='all') || !modules.length) {
    return visible.length ? [group('flat', allNodes.value, visible)] : []
  }
  const result=modules.map(module=>group('m'+module.id,module.nodes || [],visible.filter(node=>node.moduleId===module.id),module))
  const general=project.value?.projectWorkItems || []
  if (general.length) result.push(group('project',general,visible.filter(node=>!node.moduleId)))
  return result.filter(item=>item.nodes.length || (includeEmpty &&
    (filters.module==='all' || filters.module===(item.id?String(item.id):'project'))))
})
type Group = (typeof groups.value)[number]
const isCollapsed = (group: Group) => !!collapsed[group.key]
const expandable = computed(() => groups.value.filter(group => group.key !== 'flat' && group.nodes.length))
const anyCollapsed = computed(() => expandable.value.some(isCollapsed))
function toggleGroup(group: Group) { collapsed[group.key] = !isCollapsed(group) }
function toggleAll() {
  const collapse = !anyCollapsed.value
  expandable.value.forEach(group => { collapsed[group.key] = collapse })
}
// 仅同一条浏览历史返回时恢复，不能把上一次的筛选带到新的风险入口。
const storageKey = `tasks:${auth.user?.id}:${id}`
function saveState() {
  if (window.history.state?.current !== route.fullPath) return
  const saved = {path:route.fullPath, filters:{...filters}, filtersOpen:filtersOpen.value, collapsed:{...collapsed}, scrollY:window.scrollY}
  window.history.replaceState({...window.history.state, [storageKey]:saved}, '')
}
function clearCollapsed() { for (const key of Object.keys(collapsed)) delete collapsed[key] }
function applyQuery(query: LocationQuery) {
  Object.assign(filters, defaultFilters())
  clearCollapsed()
  grouped.value = query.group === 'module'
  if (RISKS.includes(String(query.risk))) filters.risk = String(query.risk)
  if (PENDINGS.includes(String(query.pending))) filters.pending = String(query.pending)
  filters.owner = memberFilter(query)
  if (personal.value && filters.pending === 'unassigned') filters.pending = ''
  if (query.moduleId) filters.module = String(query.moduleId)
  if (query.status === 'ALL' || query.status === 'DONE') filters.status = query.status
  filtersOpen.value = advanced.value
}
function restoreState() {
  const saved = window.history.state?.[storageKey]
  // router.replace 会沿用原历史项的数据，旧查询的快照不能覆盖新的筛选。
  if (!saved || saved.path !== route.fullPath) return false
  grouped.value = route.query.group === 'module'
  Object.assign(filters,saved.filters)
  clearCollapsed()
  Object.assign(collapsed,saved.collapsed)
  filtersOpen.value = saved.filtersOpen
  void nextTick(() => window.scrollTo(0,saved.scrollY))
  return true
}
if (!restoreState()) applyQuery(route.query)
watch(() => route.query, (query, previous) => {
  if (restoreState()) return
  // 切换展示方式或成员时，保留搜索、状态和筛选。已选具体成员时不再筛未分配。
  const changes = Object.keys({...previous,...query}).filter(key => query[key] !== previous[key])
  const leavingUnassigned = changes.includes('ownerId') && previous.pending === 'unassigned' && query.pending === undefined
  if (changes.length && changes.every(key => key === 'group' || key === 'ownerId' || (key === 'pending' && leavingUnassigned))) {
    grouped.value = query.group==='module'
    filters.owner = memberFilter(query)
    if (personal.value && filters.pending==='unassigned') filters.pending = ''
    clearCollapsed()
  } else applyQuery(query)
})
function setOwner(value: string) {
  const query: LocationQueryRaw = { ...route.query, ownerId: value === 'all' ? undefined : value }
  if (value !== 'all' && query.pending === 'unassigned') delete query.pending
  void router.replace({ query })
}
function setGrouped(value:boolean) {
  return router.replace({query:{...route.query,group:value?'module':undefined}})
}
// 同步清除旧折叠，避免排队的回调再清空刚从历史项恢复的折叠。
watch(filters, clearCollapsed, {flush:'sync'})
async function setScope(patch: Partial<typeof filters>) {
  const owner = filters.owner
  if (Object.keys(route.query).some(key => key !== 'group' && key !== 'ownerId')) {
    await router.replace({query:{ group:route.query.group, ownerId:route.query.ownerId }})
  }
  Object.assign(filters, defaultFilters(), { owner }, patch)
  clearCollapsed()
  filtersOpen.value = false
}
function resetFilters() { void setScope({}) }
function createWork(moduleId?: number | null) { selectedModuleId.value = moduleId; workItemDialog.value = true }
async function groupCreated(group:ModuleItem) {
  await refresh()
  if (error.value || !project.value?.modules.some(item=>item.id===group.id)) return
  await setGrouped(true)
  if (!groups.value.some(item=>item.id===group.id)) await setScope({})
  await nextTick()
  quickAdd.value?.prepareGroup(group.id)
  document.getElementById('task-group-'+group.id)?.scrollIntoView({block:'nearest'})
}
const justCreated = ref<NodeItem>()
async function created(node: NodeItem) {
  justCreated.value = undefined
  await refresh()
  clearCollapsed()
  if (!filteredNodes.value.some(n => n.id === node.id)) justCreated.value = node
}
watch(filters, () => { justCreated.value = undefined })
function onHeadAction(action: string) {
  if (action === 'bug') bugDialog.value = true
  else if (action === 'new') createWork(filters.module === 'all' ? undefined : filters.module === 'project' ? null : Number(filters.module))
  else if (action === 'batch') openBatch()
}

const allowedTargets = computed(() => taskGroupTargets(auth.user, members.value, id, project.value?.modules || []))
const contextTarget = computed(() => {
  if (filters.module === 'all') return isPm.value ? 'project' : allowedTargets.value[0]?.value || ''
  return allowedTargets.value.find(target => target.value === filters.module)?.value || ''
})
const canQuickCreate = computed(() => canCreateWorkItem.value && !!contextTarget.value)
const quickSaving = ref(false)
type BatchState = 'pending' | 'saving' | 'success' | 'failed' | 'unknown'
type BatchMode = 'titles' | 'history'
type HistoryStatus = 'DONE' | 'IN_PROGRESS'
type BatchRow = { title: string; status?: HistoryStatus; actualStart?: string; actualEnd?: string; error?: string }
const BATCH_STATE_LABELS: Record<BatchState, string> = { pending: '待录入', saving: '录入中', success: '已录入', failed: '失败', unknown: '结果未知' }
const batchDialog = ref(false)
const batchText = ref('')
const batchTarget = ref('')
const batchMode = ref<BatchMode>('titles')
const batchOwnerId = ref<number>()
const batchSaving = ref(false)
const batchItems = ref<(BatchRow & { state: BatchState; payload: Readonly<Record<string, unknown>> })[]>([])
let batchRunTarget = ''
const batchTitles = computed(() => batchText.value.split('\n').map(line => line.trim()).filter(Boolean))
const selectableMembers = computed(() => assignable(members.value))
const batchOwnerValid = computed(() => selectableMembers.value.some(member => member.id === batchOwnerId.value))
const batchRows = computed<BatchRow[]>(() => batchMode.value === 'history'
  ? batchText.value.split('\n').filter(line => line.trim()).map(parseHistoryLine)
  : batchTitles.value.map(title => ({ title })))
const batchInvalid = computed(() => batchRows.value.filter(row => row.error).length)
const batchReady = computed(() => !!batchRows.value.length && batchRows.value.length <= BATCH_LIMIT && !batchInvalid.value
  && !!batchTarget.value && (batchMode.value === 'titles' || isPm.value))
const batchPreview = computed(() => batchItems.value.length ? batchItems.value : batchRows.value.map(row => ({ ...row, state: 'pending' as BatchState })))
const batchFailed = computed(() => batchItems.value.filter(item => item.state === 'failed').length)
const batchUnknown = computed(() => batchItems.value.filter(item => item.state === 'unknown').length)
function isCalendarDate(text: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const [year, month, day] = text.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}
function dateError(label: string, value: string) {
  if (!isCalendarDate(value)) return `${label}不是有效日期（YYYY-MM-DD）`
  if (!businessDate.value) return '业务日期未加载，无法校验'
  return value > businessDate.value ? `${label}晚于业务日期 ${businessDate.value}` : ''
}
function historyRowError(cells: string[], status: HistoryStatus) {
  const [title = '', actualStart = '', actualEnd = ''] = cells
  if (cells.length > 3) return '列数超过 3 列'
  if (!title) return '缺少标题'
  const dateIssue = (actualStart && dateError('实际开始', actualStart)) || (actualEnd && dateError('实际完成', actualEnd))
  if (dateIssue) return dateIssue
  if (actualStart && actualEnd && actualStart > actualEnd) return '实际开始晚于实际完成'
  if (status === 'IN_PROGRESS' && !actualStart) return '进行中需填写实际开始'
  if (status === 'IN_PROGRESS' && !batchOwnerValid.value) return '进行中需选择有效负责人'
  return ''
}
function parseHistoryLine(line: string): BatchRow {
  const cells = line.split('\t').map(cell => cell.trim())
  const [title = '', actualStart = '', actualEnd = ''] = cells
  const status: HistoryStatus = actualEnd ? 'DONE' : 'IN_PROGRESS'
  return { title, status, actualStart, actualEnd, error: historyRowError(cells, status) }
}
function defaultBatchOwner() { return selectableMembers.value.some(member => member.id === pmId.value) ? pmId.value : undefined }
function openBatch() {
  batchText.value = ''
  batchItems.value = []
  batchTarget.value = contextTarget.value
  batchMode.value = 'titles'
  batchOwnerId.value = defaultBatchOwner()
  batchDialog.value = true
}
async function runBatch(items: typeof batchItems.value) {
  batchSaving.value = true
  let succeeded = 0
  for (const item of items) {
    item.state = 'saving'
    try { await api<NodeItem>('POST', `/projects/${id}/nodes`, item.payload); item.state = 'success'; item.error = ''; succeeded++ } catch (err) {
      const definite = isDefiniteFailure(err)
      item.state = definite ? 'failed' : 'unknown'
      item.error = definite ? errorText(err) : UNKNOWN_HINT
    }
  }
  batchSaving.value = false
  if (succeeded) void refresh()
}
function batchPayload(row: BatchRow, moduleId: number | null) {
  const base = { name: row.title, moduleId }
  if (batchMode.value === 'titles') return Object.freeze(base)
  return Object.freeze({ ...base, historical: true, status: row.status, actualStart: row.actualStart || null,
    actualEnd: row.actualEnd || null, ownerId: batchOwnerValid.value ? batchOwnerId.value : null })
}
function startBatch() {
  if (batchSaving.value || batchItems.value.length || !batchReady.value) return
  batchRunTarget = batchTarget.value
  const moduleId = batchRunTarget === 'project' ? null : Number(batchRunTarget)
  batchItems.value = batchRows.value.map(row => ({ ...row, error: '', state: 'pending', payload: batchPayload(row, moduleId) }))
  void runBatch(batchItems.value)
}
function retryBatch() { if (!batchSaving.value && batchRunTarget) void runBatch(batchItems.value.filter(item => item.state === 'failed')) }
async function confirmBatchClose(message = '尚有未录入的标题，关闭后将丢失，确定关闭？', title = '关闭批量录入') {
  if (batchSaving.value) return false
  const dirty = (!batchItems.value.length && !!batchTitles.value.length) || batchFailed.value > 0 || batchUnknown.value > 0
  if (!dirty) return true
  try { await ElMessageBox.confirm(message, title, { type: 'warning' }); return true } catch { return false }
}
function beforeBatchClose(done: () => void) { void confirmBatchClose().then(ok => { if (ok) done() }) }
async function closeBatch() { if (await confirmBatchClose()) batchDialog.value = false }
async function newBatch() {
  if (!await confirmBatchClose('失败的条目尚未录入，开始新批次将丢弃，确定继续？', '开始新批次')) return
  batchText.value = ''
  batchItems.value = []
  batchRunTarget = ''
}
type EditAction = 'owner' | 'date' | 'status' | 'move'
const EDIT_ACTION_LABELS: Record<EditAction, string> = { owner: '调整负责人', date: '调整日期', status: '变更状态', move: '移动到分组' }
const EDIT_STATE_LABELS: Record<BatchState, string> = { pending: '待执行', saving: '执行中', success: '成功', failed: '失败', unknown: '结果未知' }
const NEXT_STATUSES: Record<string, string[]> = { NOT_STARTED: ['IN_PROGRESS', 'CANCELLED'], IN_PROGRESS: ['DONE', 'CANCELLED'] }
const canEditRow = (node: NodeItem) => active.value && !auth.isViewer && isOpen(node) && isWorkItemManager(auth.user, members.value, node)
const selectedIds = ref<number[]>([])
const visibleEditableIds = computed(() => new Set(groups.value.filter(group => !isCollapsed(group))
  .flatMap(group => group.nodes).filter(canEditRow).map(node => node.id)))
const selectedRows = computed(() => allNodes.value.filter(node => selectedIds.value.includes(node.id) && visibleEditableIds.value.has(node.id)))
watch(visibleEditableIds, ids => {
  const kept = selectedIds.value.filter(rowId => ids.has(rowId))
  if (kept.length !== selectedIds.value.length) selectedIds.value = kept
})
function toggleRow(node: NodeItem, checked: boolean) {
  selectedIds.value = checked ? [...selectedIds.value, node.id] : selectedIds.value.filter(rowId => rowId !== node.id)
}
function statusOptionsFor(rows: NodeItem[]) {
  const first = rows[0] ? NEXT_STATUSES[rows[0].status] || [] : []
  return first.filter(status => rows.every(row => NEXT_STATUSES[row.status]?.includes(status)))
}
function moveTargetsFor(rows: NodeItem[]) { return taskGroupTargets(auth.user, members.value, id, project.value?.modules || [], rows) }

type DateMode = 'keep' | 'set' | 'clear'
type EditRequest = Readonly<{ method: string; url: string; body: Readonly<Record<string, unknown>> }>
const DATE_MODE_LABELS: Record<DateMode, string> = { keep: '保留', set: '设为', clear: '清空' }
const editDialog = ref(false)
const editAction = ref<EditAction>('owner')
const editSaving = ref(false)
const editStarted = ref(false)
const editItems = ref<{ node: NodeItem; state: BatchState; error?: string; request?: EditRequest }[]>([])
const blankEditForm = () => ({ ownerId: undefined as number | undefined, startMode: 'keep' as DateMode, planStart: '', endMode: 'keep' as DateMode, planEnd: '', status: '', moduleTarget: '', reason: '' })
const editForm = reactive(blankEditForm())
type EditForm = ReturnType<typeof blankEditForm>
let editRunForm: EditForm = { ...editForm }
const editRows = computed(() => editItems.value.map(item => item.node))
const editStatusOptions = computed(() => statusOptionsFor(editRows.value))
const editMoveTargets = computed(() => moveTargetsFor(editRows.value))
const editFailed = computed(() => editItems.value.filter(item => item.state === 'failed').length)
function nextDate(mode: DateMode, value: string, current?: string | null) { return mode === 'keep' ? current || '' : mode === 'set' ? value : '' }
function datesAfter(node: NodeItem, form: EditForm) {
  return { start: nextDate(form.startMode, form.planStart, node.planStart), end: nextDate(form.endMode, form.planEnd, node.planEnd) }
}
function dateRowError(node: NodeItem, form: EditForm) {
  const { start, end } = datesAfter(node, form)
  return start && end && start > end ? `调整后开始 ${start} 晚于完成 ${end}` : ''
}
const dateRange = (start?: string | null, end?: string | null) => `${start || '未设'} ~ ${end || '未设'}`
function dateAfterText(node: NodeItem) {
  const { start, end } = datesAfter(node, editStarted.value ? editRunForm : editForm)
  return dateRange(start, end)
}
const dateFormComplete = computed(() => (editForm.startMode !== 'keep' || editForm.endMode !== 'keep')
  && (editForm.startMode !== 'set' || !!editForm.planStart) && (editForm.endMode !== 'set' || !!editForm.planEnd))
const dateInvalidRows = computed(() => editRows.value.filter(node => dateRowError(node, editForm)).length)
const editReady = computed(() => {
  if (editAction.value === 'owner') return selectableMembers.value.some(member => member.id === editForm.ownerId)
  if (editAction.value === 'date') return dateFormComplete.value && !dateInvalidRows.value
  if (editAction.value === 'status') return editStatusOptions.value.includes(editForm.status)
  return editMoveTargets.value.some(target => target.value === editForm.moduleTarget) && !!editForm.reason.trim()
})
function dateModeText(label: string, mode: DateMode, value: string) { return `${label}${mode === 'set' ? '设为 ' + (value || '（未选日期）') : DATE_MODE_LABELS[mode]}` }
const editTargetLabel = computed(() => {
  if (editAction.value === 'owner') return members.value.find(member => member.id === editForm.ownerId)?.name || '未选择'
  if (editAction.value === 'date') {
    const text = `${dateModeText('开始', editForm.startMode, editForm.planStart)}；${dateModeText('完成', editForm.endMode, editForm.planEnd)}`
    return dateInvalidRows.value ? `${text}（${dateInvalidRows.value} 项日期顺序有误）` : text
  }
  if (editAction.value === 'status') return NODE_STATUS_LABELS[editForm.status as NodeStatus] || '未选择'
  const target = allowedTargets.value.find(item => item.value === editForm.moduleTarget)?.label
  return target ? `${target}${editForm.reason.trim() ? '；原因：' + editForm.reason.trim() : '（需填写原因）'}` : '未选择'
})
function openEdit(action: EditAction, rows: NodeItem[]) {
  editAction.value = action
  editItems.value = rows.map(node => ({ node, state: 'pending' }))
  editStarted.value = false
  Object.assign(editForm, blankEditForm())
  editDialog.value = true
}
function datePayload(form: EditForm) {
  const body: Record<string, string | null> = {}
  if (form.startMode !== 'keep') body.planStart = form.startMode === 'set' ? form.planStart : null
  if (form.endMode !== 'keep') body.planEnd = form.endMode === 'set' ? form.planEnd : null
  return body
}
function buildEditRequest(node: NodeItem, form: EditForm): EditRequest {
  const freeze = (method: string, url: string, body: Record<string, unknown>) => Object.freeze({ method, url, body: Object.freeze(body) })
  if (editAction.value === 'owner') return freeze('PUT', `/nodes/${node.id}`, { ownerId: form.ownerId })
  if (editAction.value === 'date') return freeze('PUT', `/nodes/${node.id}`, datePayload(form))
  if (editAction.value === 'status') return freeze('POST', `/nodes/${node.id}/status`, { status: form.status, expectedStatus: node.status })
  const moduleId = form.moduleTarget === 'project' ? null : Number(form.moduleTarget)
  return freeze('POST', `/nodes/${node.id}/move`, { moduleId, expectedModuleId: node.moduleId ?? null, reason: form.reason.trim() })
}
async function runEdit(items: typeof editItems.value) {
  editSaving.value = true
  editStarted.value = true
  const succeededIds: number[] = []
  for (const item of items) {
    if (!item.request) continue
    item.state = 'saving'
    try { await api<unknown>(item.request.method, item.request.url, item.request.body); item.state = 'success'; item.error = ''; succeededIds.push(item.node.id) } catch (err) { item.state = 'failed'; item.error = errorText(err) }
  }
  editSaving.value = false
  if (!succeededIds.length) return
  selectedIds.value = selectedIds.value.filter(rowId => !succeededIds.includes(rowId))
  void refresh()
}
function startEdit() {
  if (editSaving.value || editStarted.value || !editReady.value) return
  editRunForm = Object.freeze({ ...editForm })
  editItems.value.forEach(item => { item.request = buildEditRequest(item.node, editRunForm) })
  void runEdit(editItems.value)
}
function retryEdit() { if (!editSaving.value) void runEdit(editItems.value.filter(item => item.state === 'failed')) }
function beforeEditClose(done: () => void) { if (!editSaving.value) done() }
const anyRunning = () => quickSaving.value || batchSaving.value || editSaving.value
useTaskEntryGuard(anyRunning)
onBeforeRouteLeave(() => { saveState() })
onBeforeRouteUpdate(() => { saveState() })
</script>

<template>
  <div v-loading="loading">
    <el-alert v-if="error" :title="error" type="error" :closable="false"><el-button link type="primary" @click="refresh">重新加载</el-button></el-alert>
    <template v-if="project">
      <ProjectOverviewView
        :project="project" :manager="manager" :today="businessDate" :progress="progress" :can-manage="isPm && active"
        :members="members" :owner="filters.owner" :disabled="anyRunning()" @update:owner="setOwner" />
      <div class="work-toolbar">
        <div class="work-summary" role="group" aria-label="任务范围">
          <button v-for="scope in scopes" :key="scope.label" :aria-pressed="selected(scope.patch)" @click="setScope(scope.patch)">
            {{ scope.label }} <b :class="{danger:scope.label==='逾期' && scope.count, purple:scope.label==='受阻' && scope.count}">{{ scope.count }}</b>
          </button>
        </div>
        <div class="tools">
          <div v-if="project.modules.length" class="task-views" role="group" aria-label="任务视图">
            <button :aria-pressed="!grouped" :disabled="anyRunning()" @click="setGrouped(false)">列表</button>
            <button :aria-pressed="grouped" :disabled="anyRunning()" @click="setGrouped(true)">
              任务分组 <span aria-hidden="true">{{project.modules.length}}</span>
            </button>
          </div>
          <button v-if="isPm && active && (grouped || !project.modules.length)" class="new-group" :disabled="loading || anyRunning()" @click="moduleDialog=true">
            <span aria-hidden="true">＋</span>新建分组
          </button>
          <el-button :aria-expanded="filtersOpen" @click="filtersOpen=!filtersOpen">筛选{{ advanced ? ' · '+filteredNodes.length : '' }}</el-button>
          <el-dropdown v-if="canQuickCreate || canReportBug" trigger="click" @command="onHeadAction">
            <el-button>更多操作</el-button>
            <template #dropdown><el-dropdown-menu>
              <el-dropdown-item v-if="canQuickCreate" command="new">新建任务（详细）</el-dropdown-item>
              <el-dropdown-item v-if="canQuickCreate" command="batch">批量录入</el-dropdown-item>
              <el-dropdown-item v-if="canReportBug" command="bug">报告 Bug</el-dropdown-item>
            </el-dropdown-menu></template>
          </el-dropdown>
        </div>
      </div>
      <section v-if="filtersOpen" class="surface filters-panel">
          <el-input v-model="filters.q" clearable placeholder="搜索任务" aria-label="搜索任务" />
          <el-select v-if="project.modules.length || filters.module!=='all'" v-model="filters.module" aria-label="筛选分组">
            <el-option label="全部分组" value="all" />
            <el-option v-for="module in project.modules" :key="module.id" :label="groupLabels.get(module.id)" :value="String(module.id)" />
            <el-option label="未分组" value="project" />
          </el-select>
          <el-select v-model="filters.status" aria-label="任务状态"><el-option label="未交付" value="OPEN" /><el-option label="全部状态（不含已取消）" value="ALL" /><el-option v-for="(label, status) in NODE_STATUS_LABELS" :key="status" :label="label" :value="status" /></el-select>
          <el-select v-model="filters.risk" clearable placeholder="全部风险" aria-label="风险"><el-option label="逾期或受阻" value="exception" /><el-option label="已逾期" value="overdue" /><el-option label="受阻" value="blocked" /><el-option label="临近到期" value="near" /></el-select>
          <el-select v-model="filters.pending" clearable placeholder="全部待处理" aria-label="待处理"><el-option label="今天到期" value="today" /><el-option label="待排期" value="unscheduled" /><el-option v-if="!personal" label="未分配" value="unassigned" /></el-select>
          <el-checkbox v-if="hasManagement" v-model="filters.mine">我的管理范围</el-checkbox>

          <el-button link type="primary" @click="resetFilters">清除筛选</el-button>
      </section>
      <div v-else-if="advanced || filtering" class="active-filters" :class="{simple:!advanced}">
        <span v-if="advanced">筛选结果 {{ filteredNodes.length }} / {{ ownerNodes.length }} 项</span>
        <el-button link type="primary" @click="resetFilters">清除筛选</el-button>
      </div>
      <div v-if="active && !auth.isViewer && (allowedTargets.length || quickAdd?.hasDraft)" v-show="!!contextTarget || quickAdd?.needsTarget">
        <TaskQuickAdd
          ref="quickAdd"
          :project-id="id" :targets="allowedTargets" :scope="filters.module" :default-target="contextTarget"
          :members="members" :disabled="!canQuickCreate || batchSaving || editSaving"
          :after-create="created" @busy="quickSaving=$event" @refresh="refresh" />
      </div>
      <el-alert v-if="justCreated" type="success" :title="'已添加「'+justCreated.name+'」，不在当前范围内'" @close="justCreated=undefined">
        <RouterLink :to="'/nodes/'+justCreated.id">查看刚添加的任务 →</RouterLink>
      </el-alert>
      <section v-if="!groups.length" class="surface empty">
        <h2 v-if="personal && !members.some(member=>String(member.id)===filters.owner)">当前项目中找不到该成员</h2>
        <h2 v-else-if="personal && !filtering && !progress.total">该成员在本项目暂无有效任务</h2>
        <h2 v-else>{{ filtering ? '当前筛选下没有任务' : progress.total ? '已登记任务全部交付' : ownerNodes.length ? '现有任务均已取消' : '还没有任务' }}</h2>
        <p v-if="!personal && !filtering && active && !canCreateWorkItem && !auth.isViewer">可联系项目经理{{ manager?.name }}安排任务。</p>
        <el-button v-if="personal" @click="setOwner('all')">查看全部负责人</el-button>
        <el-button v-if="!filtering && progress.done" @click="setScope({status:'DONE'})">查看已交付任务</el-button>
        <RouterLink v-if="!allNodes.length && active && isPm" :to="'/projects/'+id+'/settings?tab=members'">添加成员</RouterLink>
      </section>
      <section v-if="groups.length" class="surface work-list">
        <div v-if="selectedRows.length || expandable.length > 1" class="list-tools">
          <div v-if="selectedRows.length" class="bulk-bar">
            <span>已选 {{ selectedRows.length }} 项</span>
            <el-button size="small" @click="openEdit('owner', selectedRows)">负责人</el-button>
            <el-button size="small" @click="openEdit('date', selectedRows)">日期</el-button>
            <el-button size="small" :disabled="!statusOptionsFor(selectedRows).length" @click="openEdit('status', selectedRows)">状态</el-button>
            <el-button v-if="moveTargetsFor(selectedRows).length" size="small" @click="openEdit('move', selectedRows)">移动到分组</el-button>
            <el-button link type="primary" @click="selectedIds = []">取消选择</el-button>
          </div>
          <el-button v-if="expandable.length > 1" link type="primary" @click="toggleAll">{{anyCollapsed?'展开全部':'收起全部'}}</el-button>
        </div>

        <table class="work-table">
          <thead><tr><th class="col-check"></th><th>任务 / 最新进展</th><th class="col-owner">负责人</th><th class="col-date">{{ filters.status === 'DONE' ? '实际交付' : '截止日' }}</th><th class="col-actions">下一步</th></tr></thead>
          <tbody v-for="group in groups" :key="group.key">
            <tr v-if="group.key !== 'flat'" :id="'task-group-'+group.id" class="group-row">
              <td colspan="5"><div class="group-cell">
                <button v-if="group.nodes.length" class="group-toggle" :aria-label="'展开或收起'+group.name" :aria-expanded="!isCollapsed(group)" @click="toggleGroup(group)">
                  <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m5 3 5 5-5 5"/></svg>
                </button>
                <span v-else class="group-spacer" aria-hidden="true"></span>
                <RouterLink v-if="group.id" class="group-name" :to="'/projects/'+id+'/modules/'+group.id">{{ group.name }}</RouterLink>
                <RouterLink v-else-if="filters.module!=='project'" class="group-name" :to="{path:'/projects/'+id+'/work-items',query:{moduleId:'project',status:'ALL',ownerId:route.query.ownerId}}">未分组</RouterLink>
                <span v-else>未分组</span>
                <span v-if="group.id" class="muted group-owner">负责人 {{ group.ownerName || '未分配' }}</span>
                <span v-if="group.counts.total" class="group-count">{{personal?'全组':''}}已交付 {{ group.counts.done }}/{{ group.counts.total }}</span>
                <span v-else-if="!group.nodes.length" class="group-count">{{ group.totalNodes ? '任务均已取消' : '还没有任务' }}</span>
                <span v-if="group.overdue" class="group-late">{{personal?'全组 ':''}}{{ group.overdue }} 项逾期</span>
                <el-button v-if="active && allowedTargets.some(target => target.value === (group.id ? String(group.id) : 'project'))" link type="primary" class="group-add" @click="createWork(group.id || null)">新建任务</el-button>
              </div></td>
            </tr>
            <template v-if="!isCollapsed(group)">
              <tr v-for="node in group.nodes" :key="node.id" class="node-row">
                <td class="check"><el-checkbox v-if="canEditRow(node)" :model-value="selectedIds.includes(node.id)" :aria-label="`选择 ${node.name}`" @change="toggleRow(node, !!$event)" /></td>
                <td class="task-content">
                  <div class="name-cell">
                    <RouterLink class="task-title" :to="'/nodes/'+node.id">{{ node.name }}</RouterLink>
                    <el-tag size="small" :type="NODE_STATUS_TYPES[node.status]">{{ NODE_STATUS_LABELS[node.status] }}</el-tag>
                    <el-tag v-if="hasWorkItemRisk(node,'overdue')" size="small" type="danger">已逾期</el-tag>
                    <el-tag v-if="hasWorkItemRisk(node,'blocked')" size="small" type="warning">受阻</el-tag>
                    <el-tag v-if="dueToday(node)" size="small" type="warning">今天到期</el-tag>
                    <RouterLink v-if="group.key==='flat' && node.moduleId" class="muted module-link" :to="'/projects/'+id+'/modules/'+node.moduleId">{{ groupLabels.get(node.moduleId) || node.moduleName }}</RouterLink>
                  </div>
                  <LatestProgress :node="node" />
                </td>
                <td class="owner-cell"><TaskPlan field="owner" :node="node" :members="members" :disabled="anyRunning()" @changed="refresh" /></td>
                <td class="date-cell"><TaskPlan field="date" :node="node" :members="members" :disabled="anyRunning()" @changed="refresh" /></td>
                <td class="action-cell">
                  <TaskActions v-if="canEditRow(node)" :node="node" :members="members" :disabled="anyRunning()" @changed="refresh" />
                  <RouterLink v-else :to="'/nodes/'+node.id">查看详情</RouterLink>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </section>
      <el-dialog v-model="batchDialog" title="批量录入任务" width="min(560px, calc(100vw - 24px))" :before-close="beforeBatchClose" :close-on-click-modal="!batchSaving" :close-on-press-escape="!batchSaving" :show-close="!batchSaving">
        <el-radio-group v-if="isPm" v-model="batchMode" :disabled="batchSaving || batchItems.length > 0" class="batch-target" aria-label="录入模式"><el-radio-button value="titles">普通标题</el-radio-button><el-radio-button value="history">历史成果</el-radio-button></el-radio-group>
        <el-select v-if="allowedTargets.length > 1" v-model="batchTarget" :disabled="batchSaving || batchItems.length > 0" aria-label="录入分组" class="batch-target"><el-option v-for="target in allowedTargets" :key="target.value" :label="target.label" :value="target.value" /></el-select>
        <el-select v-if="batchMode === 'history'" v-model="batchOwnerId" :disabled="batchSaving || batchItems.length > 0" clearable placeholder="选择负责人（进行中必填）" aria-label="历史成果负责人" class="batch-target"><el-option v-for="member in selectableMembers" :key="member.id" :label="member.name" :value="member.id" /></el-select>
        <el-input v-model="batchText" type="textarea" :rows="6" :disabled="batchItems.length > 0" :placeholder="batchMode === 'history' ? `每行：标题 TAB 实际开始 TAB 实际完成（YYYY-MM-DD），最多 ${BATCH_LIMIT} 行；有完成日期为已完成，否则为进行中` : `每行一个任务标题，最多 ${BATCH_LIMIT} 行；录入后不设日期`" aria-label="批量标题" />
        <p class="batch-hint" :class="{ danger: batchRows.length > BATCH_LIMIT || batchInvalid }">共 {{ batchRows.length }} 条<template v-if="batchRows.length > BATCH_LIMIT">，超过 {{ BATCH_LIMIT }} 条上限</template><template v-if="!batchItems.length && batchInvalid">，{{ batchInvalid }} 条有误需修正</template></p>
        <ol v-if="batchPreview.length" class="batch-preview">
          <li v-for="(item, index) in batchPreview" :key="index"><span class="batch-title">{{ item.title || '（无标题）' }}</span><template v-if="item.status"><el-tag size="small" :type="NODE_STATUS_TYPES[item.status]">{{ NODE_STATUS_LABELS[item.status] }}</el-tag><small class="muted">{{ item.actualStart || '—' }} ~ {{ item.actualEnd || '—' }}</small></template><el-tag size="small" :type="item.state === 'success' ? 'success' : item.state === 'failed' ? 'danger' : item.state === 'unknown' ? 'warning' : 'info'">{{ BATCH_STATE_LABELS[item.state] }}</el-tag><small v-if="item.error" class="danger">{{ item.error }}</small></li>
        </ol>
        <el-alert v-if="batchUnknown" type="warning" :closable="false" :title="`${batchUnknown} 条${UNKNOWN_HINT}，这些条目不会自动重试`">
          <el-button link type="primary" :disabled="batchSaving" @click="refresh">刷新</el-button>
        </el-alert>
        <template #footer>
          <el-button :disabled="batchSaving" @click="closeBatch">关闭</el-button>
          <el-button v-if="batchItems.length" :disabled="batchSaving" @click="newBatch">新批次</el-button>
          <el-button v-if="batchFailed" type="warning" :loading="batchSaving" @click="retryBatch">重试失败（{{ batchFailed }}）</el-button>
          <el-button v-if="!batchItems.length" type="primary" :loading="batchSaving" :disabled="!batchReady" @click="startBatch">开始录入</el-button>
        </template>
      </el-dialog>
      <el-dialog v-model="editDialog" :title="`${EDIT_ACTION_LABELS[editAction]}（${editItems.length} 项）`" width="min(560px, calc(100vw - 24px))" :before-close="beforeEditClose" :close-on-click-modal="!editSaving" :close-on-press-escape="!editSaving" :show-close="!editSaving">
        <div class="edit-form">
          <el-select v-if="editAction === 'owner'" v-model="editForm.ownerId" :disabled="editStarted" placeholder="选择负责人" aria-label="目标负责人"><el-option v-for="member in selectableMembers" :key="member.id" :label="member.name" :value="member.id" /></el-select>
          <template v-else-if="editAction === 'date'">
            <div class="date-field">
              <el-radio-group v-model="editForm.startMode" :disabled="editStarted" aria-label="计划开始调整方式"><el-radio-button v-for="(label, mode) in DATE_MODE_LABELS" :key="mode" :value="mode">{{ label }}开始</el-radio-button></el-radio-group>
              <el-date-picker v-if="editForm.startMode === 'set'" v-model="editForm.planStart" type="date" value-format="YYYY-MM-DD" :disabled="editStarted" placeholder="计划开始" aria-label="计划开始" />
            </div>
            <div class="date-field">
              <el-radio-group v-model="editForm.endMode" :disabled="editStarted" aria-label="计划完成调整方式"><el-radio-button v-for="(label, mode) in DATE_MODE_LABELS" :key="mode" :value="mode">{{ label }}完成</el-radio-button></el-radio-group>
              <el-date-picker v-if="editForm.endMode === 'set'" v-model="editForm.planEnd" type="date" value-format="YYYY-MM-DD" :disabled="editStarted" placeholder="计划完成" aria-label="计划完成" />
            </div>
          </template>
          <el-select v-else-if="editAction === 'status'" v-model="editForm.status" :disabled="editStarted" placeholder="选择目标状态" aria-label="目标状态"><el-option v-for="status in editStatusOptions" :key="status" :label="NODE_STATUS_LABELS[status as NodeStatus]" :value="status" /></el-select>
          <template v-else>
            <el-select v-model="editForm.moduleTarget" :disabled="editStarted" placeholder="选择目标分组" aria-label="目标分组"><el-option v-for="target in editMoveTargets" :key="target.value" :label="target.label" :value="target.value" /></el-select>
            <el-input v-model="editForm.reason" type="textarea" :rows="2" :disabled="editStarted" placeholder="移动原因（必填）" aria-label="移动原因" />
          </template>
        </div>
        <p class="batch-hint">目标：{{ editTargetLabel }}</p>
        <ol class="batch-preview">
          <li v-for="item in editItems" :key="item.node.id"><span class="batch-title">{{ item.node.name }}</span><small v-if="editAction === 'date'" class="date-diff" :class="{ danger: !editStarted && dateRowError(item.node, editForm) }">{{ dateRange(item.node.planStart, item.node.planEnd) }} → {{ dateAfterText(item.node) }}</small><el-tag size="small" :type="item.state === 'success' ? 'success' : item.state === 'failed' ? 'danger' : 'info'">{{ EDIT_STATE_LABELS[item.state] }}</el-tag><small v-if="item.error" class="danger">{{ item.error }}</small><small v-else-if="!editStarted && editAction === 'date' && dateRowError(item.node, editForm)" class="danger">{{ dateRowError(item.node, editForm) }}</small></li>
        </ol>
        <template #footer>
          <el-button :disabled="editSaving" @click="editDialog = false">关闭</el-button>
          <el-button v-if="editFailed" type="warning" :loading="editSaving" @click="retryEdit">重试失败（{{ editFailed }}）</el-button>
          <el-button v-if="!editStarted" type="primary" :loading="editSaving" :disabled="!editReady" @click="startEdit">确认执行</el-button>
        </template>
      </el-dialog>
      <ModuleFormDialog v-model="moduleDialog" :project-id="id" :members="members" :default-owner-id="pmId" @saved="groupCreated" />
      <WorkItemFormDialog v-model="workItemDialog" :project-id="id" :module-id="selectedModuleId" :modules="project.modules" :can-create-project-level="isPm" :members="members" :default-plan-start="project.planStart" :business-date="businessDate" @saved="created" />
      <BugReportDialog v-model="bugDialog" :project-id="id" @saved="refresh" />
    </template>
  </div>
</template>

<style scoped>
.work-toolbar,.tools,.work-summary,.filters-panel,.group-cell,.bulk-bar,.list-tools,.name-cell,.active-filters{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.work-toolbar{justify-content:space-between;margin-bottom:14px}
.task-views{display:inline-flex;gap:2px;align-items:center;padding:3px;border-radius:8px;background:#e7ecf5}
.task-views button,.new-group{font:inherit;font-size:14px;border:0;background:none;color:#4b5d78;cursor:pointer;border-radius:6px;min-height:30px;padding:0 12px}
.task-views button[aria-pressed=true]{background:white;color:#214caa;font-weight:600;box-shadow:0 1px 3px #122c5919}
.task-views button:hover,.new-group{color:var(--blue)}
.task-views button span{font-size:12px;font-variant-numeric:tabular-nums;margin-left:3px}
.new-group{display:flex;align-items:center;padding-inline:4px;gap:2px}
.new-group:hover{background:#e9effd}
.tools .el-button+.el-button,.bulk-bar .el-button+.el-button{margin-left:0}
.work-summary{gap:4px}
.work-summary button,.group-toggle{font:inherit;background:none;cursor:pointer;border:0;border-radius:7px;padding:7px 10px;color:#445672}
.work-summary button:hover,.work-summary button[aria-pressed=true]{background:#e3ecff;color:var(--blue)}
.work-summary b{margin-left:4px;font-weight:600}
.filters-panel,.active-filters{margin-bottom:12px}
.filters-panel{padding:12px}.filters-panel>.el-select,.filters-panel>.el-input{width:165px}
.date-cell{--el-date-editor-width:100%}
.work-list{padding:6px 16px;overflow-wrap:anywhere}.list-tools{padding:12px 0}
.work-table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:14px}
.work-table td,.work-table th{padding:12px 6px;text-align:left}
.work-table th{font-size:13px;font-weight:500;color:#586a85}.work-table td{border-top:1px solid var(--line)}
.col-check{width:38px}.col-owner{width:120px}.col-date{width:152px}.col-actions{width:182px}
.work-table .col-actions,.action-cell>a{text-align:right}
.action-cell>a{display:block;color:var(--blue)}
.name-cell{gap:5px 8px}.task-title{font-size:15px;font-weight:600;color:var(--navy)}
.task-title:hover,.module-link:hover,.group-cell a:hover{color:var(--blue);text-decoration:underline}
.module-link{font-size:12px;color:#556684}
.group-cell{font-weight:600;gap:6px 14px}
.group-name{display:inline-flex;align-items:center;gap:4px;max-width:100%;min-width:0;color:#234b94;line-height:1.55}
.group-name::after{content:'';flex:none;width:6px;height:6px;border-top:1.5px solid #7085a5;border-right:1.5px solid #7085a5;transform:rotate(45deg)}
.group-count,.group-owner,.group-late{font-size:13px;font-weight:400;color:#55647b}
.group-count{font-variant-numeric:tabular-nums}
.group-late{color:var(--red,#bd3c49)}
.group-toggle{display:inline-grid;place-items:center;width:32px;height:32px;padding:0}
.group-toggle svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6}
.group-toggle[aria-expanded=true] svg{transform:rotate(90deg)}
.group-toggle:hover{background:#e5eafa}
.group-row{background:#f4f7fc;scroll-margin-block:24px}.group-row td{padding:6px 10px}
.group-spacer{width:32px}
.group-add{margin-left:auto}.bulk-bar{margin-right:auto}
.batch-target{width:100%;margin-bottom:10px}.batch-hint{margin:8px 0;color:var(--muted)}.batch-hint.danger,.batch-preview .danger{color:var(--el-color-danger)}.batch-preview{max-height:260px;overflow:auto;margin:0;padding-left:22px}.batch-preview li{display:flex;align-items:center;gap:8px;padding:4px 0}.batch-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bulk-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-right:auto}.bulk-bar .el-button+.el-button{margin-left:0}
.edit-form{display:flex;flex-direction:column;gap:10px}.edit-form>.el-select,.edit-form .el-date-editor{width:100%}
.date-field{display:flex;flex-direction:column;gap:6px}.date-diff{flex:none;color:var(--muted);white-space:nowrap}.date-diff.danger{color:var(--el-color-danger)}

@media(max-width:1100px){
  .col-owner{width:104px}.col-actions{width:172px}.work-list{padding:6px 10px}
}
@media(max-width:900px){
  .work-table,.work-table tbody,.work-table tr:not(.node-row),.work-table td{display:block;width:100%}
  .work-table td{border:0;padding:0;min-width:0}
  .work-table thead{display:none}
  .node-row{display:grid;grid-template-columns:28px 1fr 150px auto;gap:10px;align-items:center;padding:14px 0;border-top:1px solid var(--line)}
  .task-content{grid-column:2/-1}.owner-cell{grid-column:2}
  .work-list{padding:0 14px}.group-cell{padding:8px}
  .group-cell{gap:2px 10px}.group-row{margin-top:6px;border-radius:7px}
}
@media(max-width:650px){
  .work-summary button,.tools .el-button,.group-toggle,.group-add{min-height:44px}
  .group-name,.task-views button,.new-group{min-height:44px}
  .tools{gap:6px;max-width:100%}.task-views button{padding-inline:9px}.tools>.el-button{padding-inline:10px}
  .work-toolbar{gap:6px}.work-summary button{font-size:13px;padding-inline:5px}.work-summary{gap:2px}
  .active-filters.simple{display:none}
  .filters-panel>*{width:100%!important}
  .node-row{grid-template-columns:28px minmax(0,1fr) minmax(135px,1.2fr);gap:8px}
  .check{grid-column:1;grid-row:1}.task-content{grid-column:2/-1}
  .owner-cell{grid-column:1/3}.action-cell{grid-column:1/-1}
  .check :deep(.el-checkbox){min-width:32px;height:44px;justify-content:center}
  .tools :deep(.el-button){min-height:44px}
  .work-summary b{margin-left:1px}
  .task-title{display:block;padding:6px 0}
  .work-list{padding:0 12px}
  .date-cell :deep(.el-date-editor){height:44px}
}
</style>
