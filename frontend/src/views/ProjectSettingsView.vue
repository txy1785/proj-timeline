<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, ApiError } from '../api/client'
import type { ChangeRequest, ChangeRequestStatus, User } from '../api/types'
import { useAuthStore } from '../stores/auth'
import { useProjectContext } from '../composables/useProjectContext'
import { distinctLabels, formatDateTime } from '../utils/format'
import { memberTasks } from '../utils/member'
import StageTargetsPanel from '../components/StageTargetsPanel.vue'

const route = useRoute()
const id = Number(route.params.id)
const router = useRouter()
const auth = useAuthStore()
const { project, members, loading, error, isPm, refresh } = useProjectContext(id)
const memberNames = computed(() => distinctLabels(members.value, ['全部负责人']))
const tab = ref('basic')
const available = ref<User[]>([])
const requests = ref<ChangeRequest[]>([])
const requestScope = ref('ALL')
const auxiliaryError = ref('')
const auxLoading = ref(false)
const busy = ref(false)
const requestDrawer = ref(false)
const selectedRequestId = ref(0)
const projectForm = reactive({ name: '', code: '', description: '', planStart: '', planEnd: '' })
const baseline = ref('')
let initializedProject = 0
let generation = 0
const active = computed(() => project.value?.status === 'ACTIVE')
const canWrite = computed(() => isPm.value && active.value && !loading.value)
const basicDirty = computed(() => initializedProject === id && JSON.stringify(projectForm) !== baseline.value)
const selectedRequest = computed(() => requests.value.find(row => row.id === selectedRequestId.value))
const visibleRequests = computed(() => requestScope.value === 'ALL' ? requests.value : requests.value.filter(row => row.status === requestScope.value))
const requestedId = computed(() => Number(route.query.requestId) || 0)
const missingRequest = computed(() => requestedId.value > 0 && !auxLoading.value && !requests.value.some(row => row.id === requestedId.value))
const STATUS_LABELS: Record<ChangeRequestStatus, string> = { PENDING: '待审批', APPROVED: '已通过', REJECTED: '已驳回', CANCELLED: '已撤回' }
const STATUS_TYPES: Record<ChangeRequestStatus, 'warning' | 'success' | 'danger' | 'info'> = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'danger', CANCELLED: 'info' }
const GLOBAL_LABELS = { ADMIN: '管理员', USER: '普通账号', VIEWER: '只读观察者' }
const requestComparison = computed(() => {
  const item = selectedRequest.value
  const module = project.value?.modules.find(value => value.id === item?.moduleId)
  if (!item) return []
  return [
    { label: '分组名称', current: module?.name || '当前分组不可用', requested: item.name },
    { label: '分组描述', current: module?.description || '未填写', requested: item.description || '未填写' },
    { label: '负责人', current: module?.ownerName || '未记录', requested: item.ownerName || '未记录' }
  ]
})

watch(() => [route.query.tab, route.query.requestId], () => {
  const value = String(route.query.tab || '')
  tab.value = requestedId.value ? 'requests' : ['basic', 'members', 'targets', 'requests'].includes(value) ? value : 'basic'
  if (requestedId.value && requests.value.some(item => item.id === requestedId.value)) {
    selectedRequestId.value = requestedId.value; requestDrawer.value = true
  }
}, { immediate: true })

function changeTab(value: string | number) {
  const next = String(value)
  router.replace({ path: route.path, query: { ...route.query, tab: next, requestId: next === 'requests' ? route.query.requestId : undefined } })
}
watch(requestDrawer, open => {
  if (!open && requestedId.value) router.replace({ path: route.path, query: { ...route.query, requestId: undefined } })
})

async function loadAuxiliary() {
  const current = ++generation
  auxLoading.value = true
  auxiliaryError.value = ''
  available.value = []
  try {
    const [rows, people] = await Promise.all([
      api<ChangeRequest[]>('GET', `/projects/${id}/change-requests`),
      canWrite.value ? api<User[]>('GET', `/projects/${id}/users`, undefined, { scope: 'available' }) : Promise.resolve([])
    ])
    if (current !== generation) return
    requests.value = rows
    available.value = people
    if (requestedId.value && rows.some(item => item.id === requestedId.value)) {
      selectedRequestId.value = requestedId.value; requestDrawer.value = true
    }
  } catch (e) { if (current === generation) auxiliaryError.value = (e as Error).message }
  finally { if (current === generation) auxLoading.value = false }
}

watch(project, value => {
  if (!value) return
  if (initializedProject !== id || !basicDirty.value) {
    Object.assign(projectForm, { name: value.name, code: value.code, description: value.description || '', planStart: value.planStart, planEnd: value.planEnd || '' })
    initializedProject = id
    baseline.value = JSON.stringify(projectForm)
  }
  void loadAuxiliary()
}, { immediate: true })

onBeforeRouteLeave(async () => {
  if (busy.value) return false
  if (!basicDirty.value) return true
  try { await ElMessageBox.confirm('项目信息有未保存的修改，离开后将放弃本次修改。', '未保存的项目信息', { confirmButtonText: '放弃修改并离开', cancelButtonText: '继续编辑', type: 'warning' }); return true }
  catch { return false }
})

async function reload() { await refresh(); if (project.value) await loadAuxiliary() }
async function perform(action: () => Promise<unknown>, success: string) {
  if (busy.value) return false
  busy.value = true
  try { await action(); ElMessage.success(success); await reload(); return true }
  catch (e) {
    ElMessage.error((e as Error).message)
    if (e instanceof ApiError && [403, 409].includes(e.status || 0)) await reload()
    return false
  }
  finally { busy.value = false }
}
async function saveProject() {
  if (!canWrite.value || busy.value) return
  if (!projectForm.name.trim() || !projectForm.code.trim() || !projectForm.planStart) { ElMessage.warning('请填写项目名称、代号和开始日期'); return }
  if (projectForm.planEnd && projectForm.planEnd < projectForm.planStart) { ElMessage.warning('完成日期不能早于开始日期'); return }
  busy.value = true
  try {
    await api('PUT', `/projects/${id}`, { ...projectForm, name: projectForm.name.trim(), code: projectForm.code.trim() })
    baseline.value = JSON.stringify(projectForm)
    ElMessage.success('项目信息已保存')
    await reload()
  } catch (e) { ElMessage.error((e as Error).message) } finally { busy.value = false }
}
async function addMember(userId: number) { if (canWrite.value) await perform(() => api('POST', `/projects/${id}/members`, { userId }), '成员已加入项目') }
async function removeMember(user: User) {
  if (!canWrite.value) return
  try { await ElMessageBox.confirm(`确认移出 ${user.name}？请先交接此人负责的分组和任务。`, '移出项目成员', { type: 'warning' }) } catch { return }
  await perform(() => api('DELETE', `/projects/${id}/members/${user.id}`), '成员已移出')
}
async function transfer(user: User) {
  if (!canWrite.value || user.globalRole === 'VIEWER' || !user.active) return
  try { await ElMessageBox.confirm(`确认将项目经理转交给 ${user.name}？转交后将按新的项目职务显示管理操作。`, '转交项目经理', { type: 'warning' }) } catch { return }
  await perform(() => api('PUT', `/projects/${id}/pm`, { userId: user.id }), '项目经理已转交')
}
async function changeArchive() {
  if (!isPm.value || !project.value || busy.value) return
  const restore = !active.value
  try { await ElMessageBox.confirm(restore ? '恢复后，项目成员可按各自权限继续维护业务内容。' : '归档后保留项目历史，工作项、任务、文件、周报与审批均只读。', restore ? '恢复项目' : '归档项目', { type: restore ? 'info' : 'warning', confirmButtonText: restore ? '恢复项目' : '确认归档' }) } catch { return }
  await perform(() => api('POST', `/projects/${id}/${restore ? 'unarchive' : 'archive'}`), restore ? '项目已恢复' : '项目已归档')
}
function openRequest(row: ChangeRequest) {
  selectedRequestId.value = row.id
  requestDrawer.value = true
  router.replace({ path: route.path, query: { ...route.query, tab: 'requests', requestId: row.id } })
}
async function decide(approved: boolean) {
  const item = selectedRequest.value
  if (!item || !canWrite.value || item.status !== 'PENDING' || busy.value) return
  let remark = ''
  if (approved) {
    try { await ElMessageBox.confirm('通过后将立即更新该分组的名称、描述和负责人。请确认当前内容与申请内容的差异。', '通过并生效', { confirmButtonText: '通过并生效', cancelButtonText: '继续检查' }) } catch { return }
  } else {
    try { const result = await ElMessageBox.prompt('驳回原因会展示给申请人。', '驳回申请', { inputType: 'textarea', inputPlaceholder: '请填写驳回原因', inputValidator: value => !!value?.trim() || '驳回必须填写原因' }); remark = result.value.trim() } catch { return }
  }
  await perform(async () => {
    const updated = await api<ChangeRequest>('PUT', `/change-requests/${item.id}/decision`, { approved, remark: remark || undefined })
    requests.value = requests.value.map(row => row.id === updated.id ? updated : row)
  }, approved ? '已通过并更新分组' : '申请已驳回')
}
async function withdraw(row: ChangeRequest) {
  if (!active.value || auth.isViewer || row.requestedBy !== auth.user?.id || row.status !== 'PENDING') return
  try { await ElMessageBox.confirm('确认撤回这条待审批申请？', '撤回申请') } catch { return }
  await perform(() => api('POST', `/change-requests/${row.id}/cancel`), '申请已撤回')
}
</script>

<template>
  <div v-loading="loading">
    <header class="page-head"><div><h1>{{ isPm ? '成员与设置' : '项目信息' }}</h1></div>
      <RouterLink v-if="project?.modules.length" class="group-settings" :to="`/projects/${id}/work-items?group=module`">任务分组 →</RouterLink>
    </header>
    <el-alert v-if="error" :title="error" type="error" :closable="false"><el-button link type="primary" @click="reload">重新加载项目</el-button></el-alert>
    <template v-if="project">
      <el-alert v-if="!isPm" title="项目信息、成员和阶段目标由项目经理维护。" type="info" :closable="false" class="section-gap" />
      <el-alert v-else-if="!active" title="项目已归档，内容只读。需要继续维护时，可在基本信息中恢复项目。" type="info" :closable="false" class="section-gap" />
      <el-tabs v-model="tab" class="settings-tabs" @tab-change="changeTab">
        <el-tab-pane label="基本信息" name="basic">
          <section class="surface settings-surface"><el-form label-position="top" :disabled="!canWrite || busy" @submit.prevent="saveProject"><div class="form-grid"><el-form-item label="项目名称" required><el-input v-model="projectForm.name" /></el-form-item><el-form-item label="项目代号" required><el-input v-model="projectForm.code" /></el-form-item></div><el-form-item label="项目说明"><el-input v-model="projectForm.description" type="textarea" :rows="3" placeholder="说明本项目要交付什么，项目概览会优先展示。" /></el-form-item><div class="form-grid"><el-form-item label="项目开始日期" required><el-date-picker v-model="projectForm.planStart" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item><el-form-item label="项目完成日期（可选）"><el-date-picker v-model="projectForm.planEnd" value-format="YYYY-MM-DD" clearable placeholder="完成日期可稍后确定" style="width:100%" /></el-form-item></div><div v-if="canWrite" class="page-actions"><el-button type="primary" :loading="busy" @click="saveProject">保存项目信息</el-button><small v-if="basicDirty" class="muted">有未保存的修改</small></div></el-form></section>
          <section class="surface state-section"><div><h2>项目状态 · {{ active ? '进行中' : '已归档' }}</h2><p>归档保留项目与文件历史，并将业务内容设为只读。</p></div><el-button v-if="isPm" :type="active ? 'danger' : 'primary'" plain :loading="busy" @click="changeArchive">{{ active ? '归档项目' : '恢复项目' }}</el-button></section>
        </el-tab-pane>
        <el-tab-pane label="项目成员" name="members">
          <section v-loading="auxLoading" class="surface"><div class="section-heading"><div><h2>项目成员</h2></div><el-dropdown v-if="canWrite && available.length" :disabled="busy" @command="addMember"><el-button type="primary">添加成员</el-button><template #dropdown><el-dropdown-menu><el-dropdown-item v-for="person in available" :key="person.id" :command="person.id">{{ person.name }} · {{ GLOBAL_LABELS[person.globalRole] }}</el-dropdown-item></el-dropdown-menu></template></el-dropdown><span v-else-if="canWrite && !auxLoading" class="muted">暂无可添加账号</span></div><el-alert v-if="auxiliaryError" :title="auxiliaryError" type="error" :closable="false"><el-button link type="primary" @click="loadAuxiliary">重试</el-button></el-alert>
            <el-table :data="members">
              <el-table-column prop="name" label="成员" min-width="182">
                <template #default="{ row }">
                  <div class="member-cell">
                    <span>{{ memberNames.get(row.id) }}</span>
                    <el-tag v-if="!row.active" size="small" type="info">已停用</el-tag>
                    <RouterLink :to="memberTasks(id, row.id)" :aria-label="'查看'+memberNames.get(row.id)+'的项目进度'">查看进度</RouterLink>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="账号类型" width="140"><template #default="scope">{{ GLOBAL_LABELS[scope.row.globalRole as User['globalRole']] }}</template></el-table-column><el-table-column label="项目职务" width="140"><template #default="scope">{{ scope.row.projectRole === 'PM' ? '项目经理' : '项目成员' }}</template></el-table-column><el-table-column v-if="canWrite" label="操作" min-width="190"><template #default="scope"><template v-if="scope.row.projectRole !== 'PM'"><el-button v-if="scope.row.active && scope.row.globalRole !== 'VIEWER'" link type="primary" :disabled="busy" @click="transfer(scope.row)">转交项目经理</el-button><el-button link type="danger" :disabled="busy" @click="removeMember(scope.row)">移出</el-button></template></template></el-table-column></el-table></section>
        </el-tab-pane>
        <el-tab-pane label="阶段目标" name="targets">
          <StageTargetsPanel :project="project" :can-manage="canWrite" @saved="reload" />
        </el-tab-pane>
        <el-tab-pane label="分组变更申请" name="requests">
          <section v-loading="auxLoading" class="surface"><div class="section-heading"><div><h2>{{ isPm ? '分组变更申请' : '我的分组变更申请' }}</h2></div><el-select v-model="requestScope" aria-label="申请状态" style="width:160px"><el-option label="全部申请" value="ALL" /><el-option v-for="(label, value) in STATUS_LABELS" :key="value" :label="label" :value="value" /></el-select></div><el-alert v-if="auxiliaryError" :title="auxiliaryError" type="error" :closable="false"><el-button link type="primary" @click="loadAuxiliary">重新加载申请</el-button></el-alert><el-alert v-else-if="missingRequest" title="这条申请已不可用或不在当前账号可查看范围内。" type="info" :closable="false" /><el-table :data="visibleRequests" empty-text="当前范围内没有分组申请" @row-click="openRequest"><el-table-column prop="moduleName" label="分组" min-width="160"><template #default="scope"><el-button link type="primary" @click.stop="openRequest(scope.row)">{{ scope.row.moduleName }}</el-button></template></el-table-column><el-table-column prop="requesterName" label="申请人" width="110" /><el-table-column label="状态" width="100"><template #default="scope"><el-tag size="small" :type="STATUS_TYPES[scope.row.status as ChangeRequestStatus]">{{ STATUS_LABELS[scope.row.status as ChangeRequestStatus] }}</el-tag></template></el-table-column><el-table-column prop="reason" label="申请说明" min-width="190" show-overflow-tooltip /><el-table-column label="提交时间" width="170"><template #default="scope">{{ formatDateTime(scope.row.createdAt) }}</template></el-table-column><el-table-column label="操作" width="110"><template #default="scope"><el-button link type="primary" @click.stop="openRequest(scope.row)">{{ scope.row.status === 'PENDING' && canWrite ? '查看并审批' : '查看详情' }}</el-button></template></el-table-column></el-table></section>
        </el-tab-pane>
      </el-tabs>
      <el-drawer v-model="requestDrawer" title="分组变更申请" size="min(680px, 100vw)"><template v-if="selectedRequest"><div class="request-meta"><strong>{{ selectedRequest.moduleName }}</strong><el-tag :type="STATUS_TYPES[selectedRequest.status]">{{ STATUS_LABELS[selectedRequest.status] }}</el-tag><p>申请人 {{ selectedRequest.requesterName }} · {{ formatDateTime(selectedRequest.createdAt) }}</p></div><h3>当前分组与申请内容</h3><p class="muted">申请获批后，分组信息才会更新。</p><el-table :data="requestComparison"><el-table-column prop="label" label="字段" width="105" /><el-table-column prop="current" label="当前内容" min-width="160" /><el-table-column label="申请内容" min-width="160"><template #default="scope"><span :class="{ 'changed-value': scope.row.current !== scope.row.requested }">{{ scope.row.requested }}</span><small v-if="scope.row.current === scope.row.requested" class="muted">（未变）</small></template></el-table-column></el-table><h3>申请说明</h3><p class="request-text">{{ selectedRequest.reason || '未填写' }}</p><template v-if="selectedRequest.status !== 'PENDING'"><h3>处理结果</h3><p>{{ STATUS_LABELS[selectedRequest.status] }}<template v-if="selectedRequest.deciderName"> · {{ selectedRequest.deciderName }}</template> <template v-if="selectedRequest.decidedAt">· {{ formatDateTime(selectedRequest.decidedAt) }}</template></p><p v-if="selectedRequest.decisionRemark" class="request-text">{{ selectedRequest.decisionRemark }}</p></template><el-alert v-if="!active" title="项目已归档，申请与审批只读。" type="info" :closable="false" /><div v-else-if="selectedRequest.status === 'PENDING'" class="drawer-actions"><template v-if="canWrite"><el-button type="primary" :loading="busy" @click="decide(true)">通过并生效</el-button><el-button :disabled="busy" @click="decide(false)">驳回</el-button></template><el-button v-if="!auth.isViewer && selectedRequest.requestedBy === auth.user?.id" :disabled="busy" @click="withdraw(selectedRequest)">撤回申请</el-button></div></template><div v-else class="empty">申请已不可用，请重新加载。</div></el-drawer>
    </template>
  </div>
</template>

<style scoped>
.member-cell{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;overflow-wrap:anywhere}
.member-cell a{color:var(--blue);font-size:13px;min-height:36px;display:inline-flex;align-items:center}
.member-cell a:hover{text-decoration:underline}
@media(max-width:650px){.member-cell a{min-height:44px}}
.group-settings{color:var(--blue);font-size:14px}
.section-gap{margin-bottom:20px}.settings-surface{max-width:980px}.state-section{max-width:980px}.settings-surface h2{margin-top:0}.section-heading,.state-section{display:flex;justify-content:space-between;align-items:center;gap:20px}.section-heading{margin-bottom:20px}.section-heading h2,.state-section h2{margin:0}.section-heading p,.state-section p{line-height:1.7;margin:8px 0 0}.state-section{margin-top:20px}.state-section p{color:var(--muted)}.form-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}.request-meta{display:flex;align-items:center;gap:14px;flex-wrap:wrap}.request-meta strong{font-size:20px}.request-meta p{width:100%;color:var(--muted);margin:0 0 16px}.request-text{white-space:pre-wrap;line-height:1.8;padding:15px;background:var(--el-fill-color-light);border-radius:8px}.changed-value{color:var(--blue);font-weight:600}.drawer-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:28px}.settings-tabs :deep(.el-tabs__content){overflow:visible}.page-actions{align-items:center}
@media(max-width:600px){.form-grid{grid-template-columns:1fr;gap:0}.section-heading,.state-section{align-items:flex-start;flex-wrap:wrap}.section-heading>.el-select{width:100%!important}}
</style>
