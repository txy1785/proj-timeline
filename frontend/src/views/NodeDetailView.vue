<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '../api/client'
import type { Attachment, NodeItem, NodeLog, NodeStatus, NoteRecord, Task, TaskStatus } from '../api/types'
import { useAuthStore } from '../stores/auth'
import { useProjectStore } from '../stores/project'
import { useAppStore } from '../stores/app'
import { canManageNode, canChangeTaskStatus, isNodeClosed, isProjectManager } from '../utils/permissions'
import { TASK_NEXT_ACTION, TASK_STATUSES, TASK_STATUS_LABELS, TASK_STATUS_TYPES } from '../utils/task'
import { hasWorkItemRisk, NODE_STATUS_LABELS, NODE_STATUS_TYPES, WORK_ITEM_TYPE_LABELS } from '../utils/workItem'
import { BUG_NEXT_ACTION, BUG_STATUS_LABELS } from '../utils/bug'
import { formatDateTime } from '../utils/format'
import TaskPlan from '../components/TaskPlan.vue'
import { daysBetween } from '../utils/date'
import { hasAssignableOwner } from '../utils/member'
import AttachmentPanel from '../components/AttachmentPanel.vue'
import DeliverablePanel from '../components/DeliverablePanel.vue'
import WorkItemFormDialog from '../components/WorkItemFormDialog.vue'
import BugReportDialog from '../components/BugReportDialog.vue'
import NoteRecords from '../components/NoteRecords.vue'
import WorkItemCorrectionDialog from '../components/WorkItemCorrectionDialog.vue'
import { useNoteDraft } from '../composables/useNoteDraft'

type CorrectionMode = 'delivery' | 'reopen' | 'dates' | 'move'
const UNDO_WINDOW_MS = 60_000
const LOG_FIELD_LABELS: Record<string, string> = {
  status: '状态', actualStart: '实际开始', actualEnd: '实际完成', moduleId: '模块', moduleName: '模块',
  ownerId: '负责人', ownerName: '负责人', name: '名称', reason: '原因',
  deliverables: '交付要求快照', requirements: '交付要求快照', requirementSnapshot: '交付要求快照'
}

const props = withDefaults(defineProps<{ initialView?: 'list' | 'kanban' }>(), { initialView: 'list' })
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const context = useProjectStore()
const app = useAppStore()
const id = computed(() => Number(route.params.id))
const node = ref<NodeItem>()
const loading = ref(true)
const error = ref('')
const activeTab = ref('records')
const descriptionOpen = ref(route.query.tab==='description')
const bugDialog = ref(false)
const bugStatus = ref<TaskStatus | 'ALL'>('ALL')
const statusFilter = ref<TaskStatus | 'ALL' | 'OPEN'>('ALL')
const workItemDialog = ref(false)
const openSchedule = ref(false)
function editItem(schedule = false) { openSchedule.value = schedule; workItemDialog.value = true }
const busyTaskId = ref(0)
const busyNode = ref(false)
const planning = ref(false)
const riskDialog = ref(false)
const riskMode = ref<'block' | 'overdue'>('block')
const riskReason = ref('')
const riskBaseline = ref('')
const savingRisk = ref(false)
const records = ref<InstanceType<typeof NoteRecords>>()
const noteCount = ref(0)
const noteDraft = useNoteDraft()
const noteFiles = ref<Attachment[]>([])
const filesVersion = ref(0)
const correctionDialog = ref(false)
const correctionMode = ref<CorrectionMode>('reopen')
const undoNodeId = ref(0)
let undoTimer: ReturnType<typeof setTimeout> | undefined
let generation = 0

const project = computed(() => context.project?.id === node.value?.projectId ? context.project : undefined)
const members = computed(() => context.projectId === node.value?.projectId ? context.members : [])
const archived = computed(() => node.value?.projectStatus === 'ARCHIVED')
const closed = computed(() => isNodeClosed(node.value))
const manager = computed(() => !loading.value && !error.value && canManageNode(auth.user, members.value, node.value))
const canMutateNode = computed(() => manager.value && !closed.value)
const activeProject = computed(() => !archived.value && node.value?.projectStatus === 'ACTIVE')
const pm = computed(() => !loading.value && !error.value && isProjectManager(auth.user, members.value))
const canReopen = computed(() => pm.value && activeProject.value && node.value?.status === 'DONE')
const canCorrectDates = computed(() => pm.value && activeProject.value && ['IN_PROGRESS', 'DONE'].includes(node.value?.status || ''))
const canMove = computed(() => manager.value && activeProject.value && node.value?.status !== 'CANCELLED')
const canEditDoneInfo = computed(() => manager.value && !archived.value && node.value?.status === 'DONE')
const nodeActionsBusy = computed(() => planning.value || savingRisk.value || busyNode.value || !!busyTaskId.value || notesBusy.value)
const canStart = computed(() => node.value?.status === 'NOT_STARTED' && !blocked.value
  && hasAssignableOwner(node.value.ownerId, members.value))
const canUndoDone = computed(() => canReopen.value && undoNodeId.value === node.value?.id)
const businessDate = computed(() => app.businessDate)
const modules = computed(() => project.value?.modules || [])
/** 记录可写不随重新加载闪断，避免编辑器在上传中被卸载；只在出错或失去权限时收起。 */
const canWriteNotes = computed(() => !error.value && !archived.value && canManageNode(auth.user, members.value, node.value))
const notesBusy = computed(() => !!records.value && (records.value.saving || records.value.deleting > 0 || records.value.uploading > 0))
const bugs = computed(() => node.value?.bugs || (node.value?.tasks || []).filter(task => task.kind === 'BUG'))
const openBugs = computed(() => bugs.value.filter(bug => bug.status !== 'DONE').length)
const legacyTasks = computed(() => (node.value?.tasks || []).filter(task => task.kind !== 'BUG'))
const mode = computed(() => route.path.endsWith('/kanban') || props.initialView === 'kanban' ? 'kanban' : 'list')
const filteredTasks = computed(() => legacyTasks.value.filter(task => statusFilter.value === 'ALL' || (statusFilter.value === 'OPEN' ? task.status !== 'DONE' : task.status === statusFilter.value)))
const filteredBugs = computed(() => bugs.value.filter(task => bugStatus.value === 'ALL' || task.status === bugStatus.value))
const columns = computed(() => TASK_STATUSES.map(status => ({ status, label: TASK_STATUS_LABELS[status], tasks: filteredTasks.value.filter(task => task.status === status) })))
const canReportBug = computed(() => !loading.value && !error.value && !auth.isViewer && node.value?.projectStatus === 'ACTIVE' && node.value.status !== 'CANCELLED')
const logs = computed(() => node.value?.logs || [])

async function load(refreshContext = false) {
  const current = ++generation
  loading.value = true; error.value = ''
  try {
    const value = await api<NodeItem>('GET', '/nodes/' + id.value)
    if (current !== generation) return
    await context.load(value.projectId, refreshContext)
    if (current !== generation) return
    if (context.error || context.project?.id !== value.projectId) throw new Error(context.error || '项目上下文暂时不可用')
    node.value = value
    const legacyTaskId = Number(route.query.task)
    if (Number.isSafeInteger(legacyTaskId) && legacyTaskId > 0) {
      const selected = [...(value.tasks || []), ...(value.bugs || [])].find(task => task.id === legacyTaskId)
      const query = { ...route.query }; delete query.task
      await router.replace({ path: `/nodes/${selected?.nodeId || value.id}/tasks/${legacyTaskId}`, query })
      return
    }
    if (mode.value === 'kanban' && !route.query.tab) activeTab.value = legacyTasks.value.length ? 'history' : 'bugs'
  } catch (e) {
    if (current === generation) { error.value = (e as Error).message; node.value = undefined }
  } finally { if (current === generation) loading.value = false }
}
watch(id, () => { node.value = undefined; activeTab.value = 'records'; noteCount.value = 0; noteDraft.reset(); void load(); void loadNoteFiles() }, { immediate: true })
watch(() => [route.query.tab, route.query.kind, route.query.status], () => {
  if (['description', 'records', 'materials', 'bugs', 'activity', 'history'].includes(String(route.query.tab))) activeTab.value = String(route.query.tab)
  else if (route.query.kind === 'BUG') activeTab.value = 'bugs'
  else activeTab.value = 'records'
  const status = String(route.query.status || 'ALL') as TaskStatus | 'ALL' | 'OPEN'
  statusFilter.value = status === 'OPEN' || TASK_STATUSES.includes(status as TaskStatus) ? status : 'ALL'
}, { immediate: true })
watch(activeTab, (tab, previous) => { if (previous === 'materials' && tab !== previous) void loadNoteFiles() })
onBeforeUnmount(() => { generation++; clearUndo(); window.removeEventListener('beforeunload', beforeUnload) })
onMounted(() => window.addEventListener('beforeunload', beforeUnload))
function beforeUnload(event: BeforeUnloadEvent) {
  if (noteDraft.hasDraft.value || nodeActionsBusy.value || riskDialog.value && riskReason.value !== riskBaseline.value) { event.preventDefault(); event.returnValue = '' }
}
/** 记录正文里的 attachment:{id} 解析自本工作项附件；读取失败只影响图片与链接显示。 */
async function loadNoteFiles() {
  const current = id.value
  try {
    const files = await api<Attachment[]>('GET', '/attachments', undefined, { ownerType: 'NODE', ownerId: current })
    if (current === id.value) noteFiles.value = files
  } catch { if (current === id.value) noteFiles.value = [] }
}
function onNoteUploaded(file: Attachment) { noteFiles.value = [file, ...noteFiles.value]; filesVersion.value++ }
function onNoteFileRemoved(attachmentId: number) { noteFiles.value = noteFiles.value.filter(file => file.id !== attachmentId); filesVersion.value++ }
function canManageNote(note: NoteRecord) {
  return !error.value && !archived.value && !auth.isViewer && !!auth.user && auth.user.active !== false
    && (canWriteNotes.value || note.authorId === auth.user.id)
}
function leaveNotes() {
  if (planning.value || busyNode.value || busyTaskId.value) { ElMessage.info('正在保存，请稍候'); return false }
  return noteDraft.allowLeave(records.value, canWriteNotes.value)
}

function updateFilters() {
  const query: LocationQueryRaw = { ...route.query, tab: 'history' }
  if (statusFilter.value === 'ALL') delete query.status; else query.status = statusFilter.value
  void router.replace({ query })
}
function openTask(task: Task) { void router.push(`/nodes/${task.nodeId || id.value}/tasks/${task.id}`) }
function goView(view: 'list' | 'kanban') { void router.push({ path: '/nodes/' + id.value + (view === 'kanban' ? '/kanban' : ''), query: { ...route.query, tab: 'history' } }) }
function canChangeTask(task: Task) { return !loading.value && !error.value && canChangeTaskStatus(auth.user, members.value, node.value, task) }
async function quickStatus(task: Task) {
  if (busyTaskId.value || busyNode.value || notesBusy.value || !canChangeTask(task)) return
  const action = task.kind === 'BUG' ? BUG_NEXT_ACTION[task.status] : TASK_NEXT_ACTION[task.status]
  busyTaskId.value = task.id
  try {
    await api<Task>('PUT', '/tasks/' + task.id + '/status', { status: action.next, expectedStatus: task.status })
    await load(true); ElMessage.success(task.kind === 'BUG' ? 'Bug已设为' + BUG_STATUS_LABELS[action.next] : '历史任务已设为' + TASK_STATUS_LABELS[action.next])
  } catch (e) { ElMessage.error((e as Error).message); await load(true) }
  finally { busyTaskId.value = 0 }
}
async function setNodeStatus(status: NodeStatus) {
  if (!canMutateNode.value || nodeActionsBusy.value) return
  const current = node.value
  if (!current) return
  if (status === 'DONE') {
    const direct = current.status === 'NOT_STARTED'
    const warning = [
      direct ? '按今天交付，未登记的开工日会留空。' : '',
      pendingFiles.value ? '还有 ' + pendingFiles.value + ' 项资料待提供。' : '',
      openBugs.value ? '还有 ' + openBugs.value + ' 个未解决的 Bug，交付后仍可跟踪。' : ''
    ].join('')
    try { await ElMessageBox.confirm('确认「' + current.name + '」已达到交付要求？' + warning, '确认交付', { type: 'info', confirmButtonText: '确认已交付', cancelButtonText: '继续检查' }) }
    catch { return }
  }
  if (status === 'CANCELLED') {
    try {
      await ElMessageBox.confirm('取消后保留资料和历史记录，停止接收新的 Bug。', '取消任务', {
        type: 'warning', confirmButtonText: '确认取消任务', cancelButtonText: '保留任务'
      })
    } catch { return }
  }
  if (node.value !== current || !canMutateNode.value || nodeActionsBusy.value) return
  busyNode.value = true
  try {
    await api('POST', '/nodes/' + current.id + '/status', { status, expectedStatus: current.status })
    if (status === 'DONE' && pm.value) startUndo(id.value)
    await load(true); ElMessage.success('任务已设为' + NODE_STATUS_LABELS[status])
  }
  catch (e) { ElMessage.error((e as Error).message); await load(true) }
  finally { busyNode.value = false }
}
function startUndo(nodeId: number) {
  clearUndo()
  undoNodeId.value = nodeId
  undoTimer = setTimeout(clearUndo, UNDO_WINDOW_MS)
}
function clearUndo() {
  if (undoTimer) clearTimeout(undoTimer)
  undoTimer = undefined; undoNodeId.value = 0
}
/** 撤销复用重新打开对话框，仍须填写明确原因。 */
function undoDone() {
  if (!canUndoDone.value) return
  openCorrection('reopen')
}
function openCorrection(mode: CorrectionMode) {
  if (nodeActionsBusy.value) return
  correctionMode.value = mode; correctionDialog.value = true
}
function onCorrectionSaved() { clearUndo(); void load(true) }
const blocked = computed(() => !!node.value && hasWorkItemRisk(node.value,'blocked'))
const delayed = computed(() => !!node.value && hasWorkItemRisk(node.value,'overdue'))
const lateLabel = computed(() => {
  const end = node.value?.planEnd
  const days = end && businessDate.value ? daysBetween(end, businessDate.value) : 0
  return days > 0 ? '延期 ' + days + ' 天' : '已延期'
})
// 同一句话可同时是进展、延期和受阻原因，在当前页面只展示一份正文。
const reasons = computed(() => {
  const rows: { label: string; text: string; color: string }[] = []
  const block = blocked.value && node.value?.blockedReason
  const delay = delayed.value && node.value?.overdueReason
  if (block && block !== records.value?.latestText) {
    rows.push({label: block === delay ? '受阻与延期原因' : '受阻原因', text:block, color:'purple'})
  }
  if (delay && delay !== block && delay !== records.value?.latestText) {
    rows.push({label:'延期原因',text:delay,color:'danger'})
  }
  return rows
})
const pendingFiles = computed(() => Math.max(0, (node.value?.deliverableTotal || 0) - (node.value?.deliverableProvided || 0)))
const panelTitles = { materials:'交付资料', bugs:'问题与修复', history:'历史任务' }
type Panel = keyof typeof panelTitles
const panel = computed(() => {
  if (activeTab.value === 'history') return legacyTasks.value.length ? 'history' : ''
  if (activeTab.value === 'materials' || activeTab.value === 'bugs') return activeTab.value
  return ''
})
function viewPanel(key?:Panel) {
  const query = { ...route.query }
  delete query.kind
  delete query.status
  if (key) query.tab = key
  else delete query.tab
  const path = !key && mode.value === 'kanban' ? '/nodes/' + id.value : route.path
  void router.replace({ path, query })
}
function returnToList() {
  const path = '/projects/' + node.value?.projectId
  const previous = window.history.state?.back?.split('?')[0]
  if (['/work', path + '/work-items',path + '/timeline',path + '/overview'].includes(previous)) router.back()
  else void router.push(path + '/work-items')
}
function reportBug() { if (canReportBug.value && !nodeActionsBusy.value) bugDialog.value = true }
function bugSaved() {
  void load(true)
  viewPanel('bugs')
}
function onMoreCommand(command: CorrectionMode | 'cancel' | 'done' | 'edit' | 'block' | 'overdue') {
  if (nodeActionsBusy.value) return
  if (command === 'cancel') void setNodeStatus('CANCELLED')
  else if (command === 'done') void setNodeStatus('DONE')
  else if (command === 'edit') editItem()
  else if (command === 'block' || command === 'overdue') openRisk(command)
  else openCorrection(command)
}
function openRisk(mode: 'block' | 'overdue') {
  if (!canMutateNode.value) return
  riskMode.value = mode
  riskReason.value = (mode === 'block' ? node.value?.blockedReason : node.value?.overdueReason) || ''
  riskBaseline.value = riskReason.value
  riskDialog.value = true
}
async function allowRiskClose(): Promise<boolean> {
  if (savingRisk.value) return false
  if (!riskDialog.value || riskReason.value === riskBaseline.value) return true
  try {
    await ElMessageBox.confirm('风险说明尚未保存，是否放弃本次输入？', '未保存的风险说明', { confirmButtonText: '放弃并关闭', cancelButtonText: '继续编辑' })
    return true
  } catch { return false }
}
async function closeRisk(done?: () => void) { if (await allowRiskClose()) { if (done) done(); else riskDialog.value = false } }
onBeforeRouteLeave(async () => await allowRiskClose() && await leaveNotes())
onBeforeRouteUpdate(async (to, from) => to.path === from.path || (await allowRiskClose() && await leaveNotes()))
async function saveRisk() {
  if (!canMutateNode.value || savingRisk.value || notesBusy.value) return
  if (riskMode.value === 'overdue' && !node.value?.flags.overdue) { ElMessage.warning('工作项已不再延期，未保存的说明仍保留在窗口中'); return }
  const reason = riskReason.value.trim()
  if (!reason) { ElMessage.warning(riskMode.value === 'block' ? '请填写具体受阻原因' : '请填写延期说明'); return }
  savingRisk.value = true
  try {
    if (riskMode.value === 'block') await api('POST', '/nodes/' + id.value + '/block', { reason })
    else await api('PUT', '/nodes/' + id.value + '/overdue-reason', { reason })
    riskBaseline.value = riskReason.value; riskDialog.value = false
    await load(true)
    ElMessage.success(riskMode.value === 'block' ? '受阻原因已保存' : '延期说明已更新，延期状态仍按计划日期计算')
  } catch (e) { ElMessage.error((e as Error).message); await load(true) }
  finally { savingRisk.value = false }
}
async function unblock() {
  if (!canMutateNode.value || busyNode.value || notesBusy.value) return
  try { await ElMessageBox.confirm('确认当前阻塞问题已经解决？解除后仍保留历史记录。', '解除受阻', { confirmButtonText: '确认解除', cancelButtonText: '仍未解决' }) }
  catch { return }
  busyNode.value = true
  try { await api('POST', '/nodes/' + id.value + '/unblock'); await load(true); ElMessage.success('已解除受阻') }
  catch (e) { ElMessage.error((e as Error).message); await load(true) }
  finally { busyNode.value = false }
}
function logDetail(log: NodeLog) {
  let text = log.detail || log.summary || log.description || '工作项信息已更新'
  for (const [status, label] of Object.entries({ ...NODE_STATUS_LABELS, ...TASK_STATUS_LABELS })) text = text.replaceAll(status, label)
  return text
}
function parseLogValue(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) } catch { return value }
}
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function formatLogValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (key === 'status' && typeof value === 'string') return NODE_STATUS_LABELS[value as NodeStatus] || value
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value, null, 2)
}
/** 已知字段按中文标签逐项列出；无法识别的结构保留原文，避免丢失审计信息。 */
function logChanges(log: NodeLog) {
  const before = parseLogValue(log.beforeValue)
  const after = parseLogValue(log.afterValue)
  if (before === undefined && after === undefined) return { rows: [], raw: '' }
  if (!isPlainObject(before ?? {}) || !isPlainObject(after ?? {})) return { rows: [], raw: JSON.stringify({ before, after }, null, 2) }
  const from = (before || {}) as Record<string, unknown>
  const to = (after || {}) as Record<string, unknown>
  const keys = [...new Set([...Object.keys(from), ...Object.keys(to)])]
  const rows = keys.filter(key => LOG_FIELD_LABELS[key]).map(key => ({ key, label: LOG_FIELD_LABELS[key], before: formatLogValue(key, from[key]), after: formatLogValue(key, to[key]) }))
  const unknown = keys.filter(key => !LOG_FIELD_LABELS[key])
  const raw = unknown.length ? JSON.stringify({ before: pick(from, unknown), after: pick(to, unknown) }, null, 2) : ''
  return { rows, raw }
}
function pick(source: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(keys.filter(key => key in source).map(key => [key, source[key]]))
}
</script>

<template>
  <div v-loading="loading" class="node-page">
    <section v-if="error" class="surface node-error" role="alert"><h1>工作项暂时不可用</h1><p>{{ error }}</p><template v-if="noteDraft.state.text.trim()"><p class="muted">未保存的记录草稿，可复制后保留：</p><el-input :model-value="noteDraft.state.text" type="textarea" :rows="4" readonly aria-label="未保存的记录草稿" /></template><div class="page-actions"><el-button @click="load(true)">重新加载</el-button><el-button @click="router.push('/projects')">返回项目</el-button></div></section>
    <template v-else-if="node">
      <header class="node-page-head">
        <div class="node-title">
          <button class="back-link" type="button" aria-label="返回列表" title="返回列表" @click="returnToList">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 5-7 7 7 7M3 12h18"/></svg>
          </button>
          <h1>{{ node.name }}</h1>
          <el-tag :type="NODE_STATUS_TYPES[node.status]">{{ NODE_STATUS_LABELS[node.status] }}</el-tag>
          <span v-if="blocked" class="status-label purple">受阻</span>
          <button v-if="delayed && canMutateNode && !noteDraft.state.editingId" class="status-label explain-delay danger" :disabled="nodeActionsBusy" title="写进展并说明延期" @click="records?.explain()">{{ lateLabel }}</button>
          <span v-else-if="delayed" class="status-label danger">{{ lateLabel }}</span>
        </div>
        <div v-if="canMutateNode || canEditDoneInfo || canReopen" class="task-commands">
          <el-button v-if="canUndoDone" plain :disabled="nodeActionsBusy" @click="undoDone">撤销交付</el-button>
          <el-button v-else-if="canMutateNode && blocked" type="primary" :disabled="nodeActionsBusy" @click="unblock">解除受阻</el-button>
          <el-button v-else-if="canMutateNode && canStart" type="primary" :disabled="nodeActionsBusy" @click="setNodeStatus('IN_PROGRESS')">开始工作</el-button>
          <el-button v-else-if="canMutateNode && node.status === 'IN_PROGRESS'" type="primary" :disabled="nodeActionsBusy" @click="setNodeStatus('DONE')">确认交付</el-button>
          <el-dropdown trigger="click" :disabled="nodeActionsBusy" @command="onMoreCommand">
            <el-button :disabled="nodeActionsBusy">更多操作 <svg class="chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="m2 4 4 4 4-4"/></svg></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-if="canMutateNode || canEditDoneInfo" command="edit">{{ canEditDoneInfo ? '编辑信息' : '编辑任务' }}</el-dropdown-item>
                <el-dropdown-item v-if="canMutateNode && canStart" command="done">今天已完成</el-dropdown-item>
                <el-dropdown-item v-if="canMutateNode && pm" command="delivery">补记交付</el-dropdown-item>
                <el-dropdown-item v-if="canReopen && !canUndoDone" command="reopen">重新打开</el-dropdown-item>
                <el-dropdown-item v-if="canMutateNode && blocked" command="block">修改受阻原因</el-dropdown-item>
                <el-dropdown-item v-if="canMutateNode && delayed && node.overdueReason" command="overdue">修改延期说明</el-dropdown-item>
                <el-dropdown-item v-if="canCorrectDates" command="dates">纠正实际日期</el-dropdown-item>
                <el-dropdown-item v-if="canMove" command="move">移动任务</el-dropdown-item>
                <el-dropdown-item v-if="canMutateNode" command="cancel" divided><span class="danger">取消任务</span></el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>
      <el-alert v-if="archived" title="项目已归档，仅可查看。" type="info" :closable="false" />
      <el-alert v-else-if="node.status === 'CANCELLED'" title="任务已取消，保留资料与历史记录。" type="info" :closable="false" />
      <div class="detail-grid">
        <section class="surface schedule-card" aria-label="任务安排">
          <div class="group-caption">
            <h2>任务安排</h2>
            <el-button v-if="canMutateNode" link type="primary" :disabled="nodeActionsBusy" @click="editItem(true)">调整计划</el-button>
          </div>
          <dl class="plan-fields">
            <div v-if="node.moduleId" class="module-field">
              <dt>模块</dt><dd><RouterLink :to="'/projects/'+node.projectId+'/modules/'+node.moduleId">{{ node.moduleName }}</RouterLink></dd>
            </div>
            <div v-if="node.type !== 'FEATURE'"><dt>类型</dt><dd>{{ WORK_ITEM_TYPE_LABELS[node.type] }}</dd></div>
            <div><dt>负责人</dt><dd>
              <TaskPlan field="owner" :node="node" :members="members" :disabled="nodeActionsBusy || loading" @busy="planning=$event" @changed="load(true)" />
              <small v-if="canMutateNode && node.status==='NOT_STARTED' && !blocked && !canStart" class="warning">{{ node.ownerId ? '负责人不可用，请改派' : '选定负责人即可开工' }}</small>
            </dd></div>
            <div v-if="node.planStart && node.planStart !== node.planEnd"><dt>计划开始</dt><dd>{{ node.planStart }}</dd></div>
            <div v-if="!closed || node.planEnd">
              <dt>截止日</dt>
              <dd v-if="closed">{{ node.planEnd }}</dd>
              <dd v-else><TaskPlan field="date" :node="node" :members="members" :disabled="nodeActionsBusy || loading" @busy="planning=$event" @changed="load(true)" /></dd>
            </div>
            <div v-if="node.actualStart"><dt>实际开始</dt><dd>{{ node.actualStart }}</dd></div>
            <div v-if="node.actualEnd"><dt>交付日期</dt><dd>{{ node.actualEnd }}</dd></div>
          </dl>
        </section>

        <section class="surface followup" aria-label="任务进展">
          <div v-if="node.description" class="brief">
            <div class="group-caption">
              <h2>任务说明</h2>
              <el-button v-if="node.description.length > 120" type="primary" link :aria-expanded="descriptionOpen" @click="descriptionOpen=!descriptionOpen">{{ descriptionOpen ? '收起' : '展开全文' }}</el-button>
            </div>
            <p :class="{clamped:!descriptionOpen && node.description.length>120}">{{ node.description }}</p>
          </div>
          <div v-for="reason in reasons" :key="reason.label" class="reason-line" :class="reason.color">
            <strong>{{ reason.label }}</strong>
            <details v-if="reason.text.length > 120 || reason.text.includes('\n')">
              <summary>查看原因</summary>{{ reason.text }}
            </details>
            <span v-else>{{ reason.text }}</span>
          </div>
          <div class="group-caption progress-heading">
            <h2 :aria-label="noteCount ? '进展记录 ' + noteCount : undefined">进展记录<span v-if="noteCount">{{ noteCount }}</span></h2>
          </div>
          <NoteRecords
            ref="records" owner-type="NODE" :owner-id="id" :node="node" :list-path="`/nodes/${id}/notes`"
            item-path="/node-notes" category="NODE_RECORD" title-prefix="进展记录" :attachments="noteFiles"
            :draft="noteDraft" :busy="busyNode || savingRisk || planning || loading" :can-write="canWriteNotes" :can-upload="canWriteNotes"
            :can-manage="canManageNote" read-only-hint="当前任务不可写入。"
            @uploaded="onNoteUploaded" @removed="onNoteFileRemoved" @count="noteCount = $event" @risk-change="load(true)" />
          <details v-if="logs.length" class="activity" :open="activeTab==='activity'">
            <summary>操作记录 · {{ logs.length }}</summary>
            <article v-for="log in logs" :key="log.id" class="node-log"><strong>{{ logDetail(log) }}</strong><p class="muted">{{ log.userName || '系统' }} · {{ formatDateTime(log.createdAt) }}</p><details v-if="logChanges(log).rows.length || logChanges(log).raw" class="log-changes"><summary>查看变更前后</summary><dl v-for="row in logChanges(log).rows" :key="row.key"><dt>{{ row.label }}</dt><dd><span class="log-before">{{ row.before }}</span><span aria-hidden="true"> → </span><span class="sr-only">变更为</span><span>{{ row.after }}</span></dd></dl><pre v-if="logChanges(log).raw">{{ logChanges(log).raw }}</pre></details></article>
          </details>
        </section>
        <nav class="surface related-links" aria-label="任务相关内容">
          <button type="button" @click="viewPanel('materials')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h7l2 3h9v11H3zM3 11h18"/></svg>
            交付资料
            <span v-if="pendingFiles" class="warning">{{ pendingFiles }} 项待提供</span>
            <span v-else-if="node.deliverableTotal">{{ node.deliverableTotal }} 项已提供</span>
          </button>
          <button v-if="bugs.length || canReportBug" type="button" :disabled="!bugs.length && nodeActionsBusy" @click="bugs.length ? viewPanel('bugs') : reportBug()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3v1"/></svg>
            {{ bugs.length ? 'Bug' : '报告 Bug' }}
            <span v-if="openBugs" class="danger">{{ openBugs }} 个待处理</span>
            <span v-else-if="bugs.length">全部解决</span>
          </button>
          <button v-if="legacyTasks.length" type="button" @click="viewPanel('history')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6l-3 3m0-5v5h5m4-2v6l4 2"/></svg>
            历史任务 <span>{{ legacyTasks.length }}</span>
          </button>
        </nav>
      </div>
      <el-drawer class="node-panel" :model-value="!!panel" :title="panel ? panelTitles[panel] : ''" size="min(920px, 100vw)" @close="panel && viewPanel()">
        <div v-if="panel==='materials'">
          <DeliverablePanel :node-id="id" :items="node.deliverables || []" :members="members" :can-manage="manager" :node-status="node.status" :archived="archived" @refresh="load(true)" @files-changed="filesVersion++" /><div class="material-files"><AttachmentPanel :key="`${id}-${filesVersion}`" owner-type="NODE" :owner-id="id" :can-manage="manager" :archived="archived" :show-category-nav="false" title="附件" /></div>
        </div>
        <div v-else-if="panel==='bugs'">
          <div v-if="canReportBug" class="section-heading"><el-button type="primary" @click="reportBug">报告 Bug</el-button></div><el-select v-if="bugs.length" v-model="bugStatus" class="status-filter" aria-label="Bug状态筛选"><el-option label="全部Bug" value="ALL"/><el-option v-for="status in TASK_STATUSES" :key="status" :label="BUG_STATUS_LABELS[status]" :value="status" /></el-select><div v-if="!filteredBugs.length" class="empty">{{ bugs.length ? '当前筛选下没有Bug' : '当前没有报告Bug' }}</div><article v-for="bug in filteredBugs" :key="bug.id" class="issue-row"><div><el-button link type="primary" class="issue-title" @click="openTask(bug)">{{ bug.name }}</el-button><p class="muted">负责人 {{ bug.assigneeName }} · 截止 {{ bug.dueDate || '未设置' }}</p></div><div class="page-actions"><el-tag :type="TASK_STATUS_TYPES[bug.status]">{{ BUG_STATUS_LABELS[bug.status] }}</el-tag><el-button v-if="canChangeTask(bug)" :loading="busyTaskId === bug.id" :disabled="!!busyTaskId || busyNode || notesBusy" @click="quickStatus(bug)">{{ BUG_NEXT_ACTION[bug.status].label }}</el-button></div></article>
        </div>
        <div v-else-if="panel==='history'">
          <el-alert title="保留此前创建的任务、记录与附件。功能交付由负责人确认，不再按历史任务完成率计算。" type="info" :closable="false" /><div class="section-heading"><el-button-group><el-button :type="mode === 'list' ? 'primary' : 'default'" plain @click="goView('list')">列表</el-button><el-button :type="mode === 'kanban' ? 'primary' : 'default'" plain @click="goView('kanban')">看板</el-button></el-button-group></div><el-select v-model="statusFilter" class="status-filter" aria-label="历史任务状态筛选" @change="updateFilters"><el-option label="全部状态" value="ALL"/><el-option label="未完成任务" value="OPEN"/><el-option v-for="status in TASK_STATUSES" :key="status" :label="TASK_STATUS_LABELS[status]" :value="status"/></el-select><template v-if="mode === 'list'"><article v-for="task in filteredTasks" :key="task.id" class="issue-row"><div><el-button link type="primary" class="issue-title" @click="openTask(task)">{{ task.name }}</el-button><p class="muted">{{ task.assigneeName }} · {{ task.dueDate || '未设截止日' }} · {{ task.noteCount || 0 }} 条记录</p></div><div class="page-actions"><el-tag :type="TASK_STATUS_TYPES[task.status]">{{ TASK_STATUS_LABELS[task.status] }}</el-tag><el-button v-if="canChangeTask(task)" :loading="busyTaskId === task.id" :disabled="!!busyTaskId || notesBusy" @click="quickStatus(task)">{{ TASK_NEXT_ACTION[task.status].label }}</el-button></div></article><div v-if="!filteredTasks.length" class="empty">当前筛选下没有历史任务</div></template><div v-else class="node-kanban"><section v-for="column in columns" :key="column.status" class="node-kanban-column"><h3>{{ column.label }} · {{ column.tasks.length }}</h3><article v-for="task in column.tasks" :key="task.id" class="node-kanban-card"><el-button link type="primary" class="issue-title" @click="openTask(task)">{{ task.name }}</el-button><p class="muted">{{ task.assigneeName }}</p><el-button v-if="canChangeTask(task)" :loading="busyTaskId === task.id" :disabled="!!busyTaskId || notesBusy" @click="quickStatus(task)">{{ TASK_NEXT_ACTION[task.status].label }}</el-button></article></section></div>
        </div>
      </el-drawer>
      <WorkItemFormDialog v-model="workItemDialog" :open-schedule="openSchedule" :project-id="node.projectId" :work-item="node" :members="members" @saved="load(true)" />
      <BugReportDialog v-model="bugDialog" :project-id="node.projectId" :node-id="node.id" @saved="bugSaved" />
      <WorkItemCorrectionDialog v-model="correctionDialog" :node="node" :members="members" :modules="modules" :business-date="businessDate" :mode="correctionMode" @saved="onCorrectionSaved" @refresh="load(true)" />
      <el-dialog :model-value="riskDialog" :title="riskMode === 'block' ? '更新受阻原因' : '更新延期说明'" width="min(560px, calc(100vw - 28px))" :close-on-click-modal="false" :before-close="closeRisk" @update:model-value="riskDialog = $event"><el-form label-position="top" :disabled="savingRisk"><el-form-item :label="riskMode === 'block' ? '受阻原因' : '延期说明'" required><el-input v-model="riskReason" type="textarea" :rows="5" /></el-form-item><p v-if="riskMode === 'overdue'" class="muted">更新说明不会自动调整计划日期。</p></el-form><template #footer><el-button :disabled="savingRisk" @click="closeRisk()">取消</el-button><el-button type="primary" :loading="savingRisk" :disabled="!canMutateNode || (riskMode === 'overdue' && !node.flags.overdue)" @click="saveRisk">{{ riskMode === 'block' ? '保存原因' : '保存说明' }}</el-button></template></el-dialog>
    </template>
    <div v-else-if="loading" class="surface empty">正在加载工作项…</div>
  </div>
</template>

<style scoped>
.node-page{min-height:220px}
.node-page-head,.node-title,.task-commands,.group-caption,.reason-line,.related-links button{display:flex;align-items:center}
.node-page-head{justify-content:space-between;flex-wrap:wrap;gap:12px;margin:4px 0 22px}
.node-title{gap:10px;flex:1 1 300px;min-width:0;flex-wrap:wrap}
.node-title h1{font-size:26px;line-height:1.35;letter-spacing:-.4px;margin:0;overflow-wrap:anywhere}
.node-title .el-tag{height:24px}
.task-commands{gap:8px;flex-shrink:0}
.explain-delay{padding:4px 0;border:0;background:none;cursor:pointer;text-decoration:underline dotted;text-underline-offset:4px}.explain-delay:hover{text-decoration-style:solid}
.chevron{width:12px;height:12px;margin-left:7px;stroke:currentColor;stroke-width:1.5;fill:none}
.back-link{background:none;border:0;display:grid;place-items:center;color:#506589;border-radius:7px;width:32px;height:36px;cursor:pointer}
.back-link:hover,.related-links button:hover{background:#eef4ff;color:var(--blue)}
.back-link svg,.related-links svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;flex:none}
.status-label{font-size:13px;font-weight:600;white-space:nowrap}
.node-page>.el-alert{margin-bottom:16px}
.detail-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(286px,29%);grid-template-areas:'main schedule' 'main links' 'main .';gap:14px 20px;grid-template-rows:auto auto 1fr;align-items:start}
.detail-grid>.surface{min-width:0;padding:20px 22px;box-shadow:0 2px 8px #20385f04;border-radius:12px}
.detail-grid>.schedule-card{grid-area:schedule;padding:18px}
.followup{grid-area:main;overflow-wrap:anywhere}
.group-caption{justify-content:space-between;gap:10px}
.group-caption h2{font-weight:600;font-size:16px;margin:0}
.group-caption h2 span{color:var(--muted);font-size:13px;font-weight:400;margin-left:5px}
.brief{border-bottom:1px solid var(--line);padding-bottom:16px;margin-bottom:18px}
.brief p{white-space:pre-wrap;line-height:1.75;color:#374e6b;margin:8px 0 0}
.brief .clamped{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.progress-heading{margin-bottom:12px}
.plan-fields{display:grid;gap:12px;margin:14px 0 0}
.plan-fields>div{display:grid;grid-template-columns:68px minmax(0,1fr);align-items:center;gap:10px;min-height:26px}
.plan-fields dt{color:var(--muted);font-size:13px}
.plan-fields dd{margin:0;min-width:0;overflow-wrap:anywhere;font-size:14px}
.plan-fields a{color:var(--blue)}
.reason-line{gap:10px;font-size:14px;border-left:3px solid currentColor;padding:4px 0 4px 12px;margin:0 0 16px;align-items:baseline}
.reason-line details{min-width:0;color:var(--navy);white-space:pre-wrap}
.reason-line summary{color:var(--blue);cursor:pointer}
.reason-line strong{font-weight:600;flex:none}.reason-line span{line-height:1.65;color:var(--navy);white-space:pre-wrap;min-width:0;flex:1}
.detail-grid>.related-links{grid-area:links;padding:5px 8px}
.related-links button{gap:10px;width:100%;min-height:46px;padding:10px 12px;cursor:pointer;border:none;border-radius:7px;background:none;color:var(--navy);font-weight:500;text-align:left}
.related-links button:disabled{opacity:.65;cursor:default}
.related-links svg{color:var(--muted)}
.related-links button::after{content:'';margin-left:auto;width:6px;height:6px;border-right:1.5px solid #75839d;border-top:1.5px solid #75839d;transform:rotate(45deg)}
.related-links span{margin-left:auto;font-size:13px;font-weight:400}
.related-links button:has(span)::after{margin-left:4px}
.activity{border-top:1px solid var(--line);margin-top:18px;padding-top:12px}
.activity>summary{font-size:13px;color:#506589;cursor:pointer;line-height:28px}
.node-panel{min-width:0;overflow-wrap:anywhere}
.node-panel :deep(.el-drawer__header){margin-bottom:0;color:var(--navy);font-weight:600}
.node-panel :deep(.el-drawer__body){padding-top:8px}
.node-panel :deep(.el-drawer__title){font-size:18px}
.node-panel :deep(.el-table){width:100%}
.node-log>strong{font-weight:500}
.node-log p{margin:5px 0}
.material-files{padding-top:28px;margin-top:28px;border-top:1px solid var(--line)}.section-heading{display:flex;align-items:center;justify-content:space-between;gap:18px;margin:14px 0 20px}.section-heading h2,.section-heading p{margin:0 0 8px}.status-filter{width:160px;margin-bottom:15px}.issue-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 0;border-bottom:1px solid var(--line)}.issue-row p{font-size:13px;margin:7px 0 0}.issue-title{height:auto;font-size:15px;white-space:normal;line-height:1.7;text-align:left}.issue-title :deep(span){white-space:normal;overflow-wrap:anywhere}
.node-log{padding:18px 0;border-bottom:1px solid var(--line)}.node-log p{font-size:13px}.log-changes{margin-top:8px;font-size:13px}.log-changes summary{cursor:pointer;color:var(--blue)}.log-changes dl{display:grid;grid-template-columns:7em minmax(0,1fr);gap:8px;margin:8px 0}.log-changes dt{color:var(--muted)}.log-changes dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.log-before{color:var(--muted);text-decoration:line-through}.log-changes pre{margin:8px 0 0;padding:10px;background:#f6f8fb;border-radius:6px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}.node-kanban{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.node-kanban-column{padding:16px;background:#f1f4f9;border-radius:10px;min-height:200px}.node-kanban-card{background:#fff;padding:16px;border:1px solid var(--line);border-radius:8px;margin-top:12px}
@media(max-width:1050px){
  .detail-grid{column-gap:12px}
  .detail-grid>.followup{padding:16px}
}
@media(max-width:900px){.section-heading,.issue-row{align-items:flex-start;flex-wrap:wrap}.issue-row>div:first-child{width:100%}.node-kanban{grid-template-columns:1fr}}
@media(max-width:850px){.node-title .explain-delay,.back-link,.task-commands :deep(.el-button),.group-caption .el-button,.reason-line .el-button{min-height:44px}}
@media(max-width:760px){
  .detail-grid>.related-links{display:flex;align-items:stretch;padding:0 4px}
  .related-links button{justify-content:center;flex:1;flex-wrap:wrap;padding:6px 3px;gap:2px 6px;font-size:13px}
  .related-links button::after{display:none}
  .related-links button+button{border-left:1px solid var(--line);border-radius:0}
  .related-links button span{width:100%;margin-left:0;font-size:12px;text-align:center}
  .related-links svg{width:15px;height:15px}
  .detail-grid{grid-template-areas:'schedule' 'links' 'main';grid-template-columns:minmax(0,1fr);gap:12px;grid-template-rows:auto}
  .node-page-head{gap:6px;margin:0 0 12px}
  .node-page-head .node-title{flex-basis:100%}
  .task-commands{width:100%;display:grid;grid-auto-flow:column;grid-auto-columns:1fr}
  .task-commands :deep(.el-button){width:100%}
  .node-title{gap:7px}.node-title h1{font-size:22px}
  .back-link{margin-left:-8px;width:36px;height:44px}
  .activity>summary{min-height:44px}
  .activity>summary{line-height:44px}

  .schedule-card .group-caption h2{font-size:15px}
  .detail-grid>.schedule-card{padding:4px 14px 14px}
  .plan-fields{grid-template-columns:minmax(0,1fr) minmax(142px,1fr);gap:8px;margin-top:0}
  .plan-fields>div{display:flex;flex-direction:column;align-items:stretch;gap:4px}
  .plan-fields>div:has(.task-plan){order:-1}
  .plan-fields :deep(.el-date-editor){height:44px}
  .plan-fields .module-field{order:2;grid-column:1/-1;flex-direction:row;align-items:center;gap:12px}
  .progress-heading{margin:0 0 8px}
  .detail-grid>.followup{padding:14px}
  .reason-line{flex-wrap:wrap;align-items:center;gap:4px 10px}
  .reason-line span{order:3;flex-basis:100%}
  .activity{padding-top:4px;margin-top:10px}
  .node-panel :deep(.el-drawer__body){padding:12px}
}
@media(max-width:370px){.related-links:has(button:nth-child(3)) svg{display:none}.plan-fields{grid-template-columns:minmax(0,1fr) 138px;gap:8px}.plan-fields :deep(.el-input__wrapper){padding:0 5px}}
</style>
