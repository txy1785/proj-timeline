<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '../api/client'
import type { ChangeRequest, NodeItem } from '../api/types'
import { useAuthStore } from '../stores/auth'
import { useProjectContext } from '../composables/useProjectContext'
import { canEditModule, isNodeClosed } from '../utils/permissions'
import { NODE_STATUS_LABELS, NODE_STATUS_TYPES, hasWorkItemRisk, taskGroupLabels, workItemCounts } from '../utils/workItem'
import { compareOptionalDates } from '../utils/date'
import { useTaskEntryGuard } from '../composables/useTaskEntryGuard'
import TaskPlan from '../components/TaskPlan.vue'
import TaskActions from '../components/TaskActions.vue'
import TaskQuickAdd from '../components/TaskQuickAdd.vue'
import LatestProgress from '../components/LatestProgress.vue'
import AttachmentPanel from '../components/AttachmentPanel.vue'
import ModuleFormDialog from '../components/ModuleFormDialog.vue'
import ChangeRequestDialog from '../components/ChangeRequestDialog.vue'
import WorkItemFormDialog from '../components/WorkItemFormDialog.vue'

const route = useRoute()
const projectId = Number(route.params.projectId)
const moduleId = Number(route.params.moduleId)
const router = useRouter()
const auth = useAuthStore()
const { project, members, loading, error, businessDate, isPm, refresh } = useProjectContext(projectId)
const module = computed(() => project.value?.modules.find(item => item.id === moduleId))
const groupName = computed(() => taskGroupLabels(project.value?.modules || []).get(moduleId))
const active = computed(() => project.value?.status === 'ACTIVE')
const groupList = `/projects/${projectId}/work-items?group=module`
const tasks = computed(() => module.value?.nodes || [])
const deliveryCounts = computed(() => workItemCounts(tasks.value))
const openTasks = computed(() => tasks.value.filter(node => !isNodeClosed(node))
  .sort((a, b) => compareOptionalDates(a.planEnd,b.planEnd) || b.id - a.id))
const closedTasks = computed(() => tasks.value.filter(isNodeClosed)
  .sort((a, b) => (b.actualEnd || '').localeCompare(a.actualEnd || '') || b.id - a.id))
const target = computed(() => module.value ? [{ value: String(moduleId), label: module.value.name, ownerId: module.value.ownerId }] : [])
const quickSaving = ref(false)
const deleting = ref(false)
useTaskEntryGuard(() => quickSaving.value || deleting.value)
const canManage = computed(() => !!module.value && active.value && canEditModule(auth.user, members.value, module.value))
const canRequest = computed(() => !!module.value && active.value && !auth.isViewer && !canManage.value)
const moduleDialog = ref(false)
const workItemDialog = ref(false)
const requestDialog = ref(false)
const pendingRequest = ref<ChangeRequest>()
let requestVersion = 0
watch([() => module.value?.id, canRequest], async () => {
  const current = ++requestVersion
  pendingRequest.value = undefined
  if (!canRequest.value) return
  try {
    const rows = await api<ChangeRequest[]>('GET', `/projects/${projectId}/change-requests`, undefined, { status: 'PENDING' })
    if (current === requestVersion) pendingRequest.value = rows.find(item => item.moduleId === moduleId && item.requestedBy === auth.user?.id)
  } catch (e) { if (current === requestVersion) ElMessage.error((e as Error).message) }
}, { immediate: true })
function created(node: NodeItem, options?: { continue?: boolean }) {
  void refresh()
  if (!options?.continue) void router.push(`/nodes/${node.id}`)
}
async function removeModule() {
  if (!module.value || !isPm.value || !active.value || tasks.value.length || deleting.value) return
  try {
    await ElMessageBox.confirm(`删除「${groupName.value}」后，组内文件和变更申请也会被移除。此操作无法撤销。`, '删除分组', {
      type: 'warning', confirmButtonText: '删除分组', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger'
    })
  } catch { return }
  deleting.value = true
  moduleDialog.value = false
  try {
    await api('DELETE', `/modules/${moduleId}`)
    await refresh()
    ElMessage.success('分组已删除')
  } catch (e) {
    ElMessage.error((e as Error).message)
    await refresh()
    return
  } finally { deleting.value = false }
  await router.replace(groupList)
}
</script>

<template>
  <div v-loading="loading || deleting" class="group-page">
    <RouterLink class="back" :to="groupList"><span aria-hidden="true">←</span> 任务分组</RouterLink>
    <el-alert v-if="error" :title="error" type="error" :closable="false">
      <el-button link type="primary" @click="refresh">重新加载</el-button>
    </el-alert>
    <div v-else-if="!loading && project && !module" class="surface empty">
      <h2>找不到这个分组</h2><p>分组可能已删除，或不属于当前项目。</p>
    </div>
    <template v-if="module">
      <header class="group-head">
        <div class="heading">
          <h1>{{ groupName }}</h1>
          <el-button v-if="canManage" :disabled="quickSaving" @click="moduleDialog = true">编辑分组</el-button>
          <template v-else-if="canRequest">
            <RouterLink v-if="pendingRequest" :to="`/projects/${projectId}/settings?tab=requests&requestId=${pendingRequest.id}`">查看我的申请</RouterLink>
            <el-button v-else @click="requestDialog = true">申请修改分组</el-button>
          </template>
        </div>
        <div class="summary">
          <span>负责人 {{ module.ownerName || '未分配' }}</span>
          <template v-if="deliveryCounts.total">
            <span>已交付 {{ deliveryCounts.done }} / {{ deliveryCounts.total }}</span>
            <progress aria-label="分组交付进度" :max="deliveryCounts.total" :value="deliveryCounts.done" />
          </template>
          <span v-if="!active">已归档 · 只读</span>
          <span v-else-if="auth.isViewer">只读</span>
        </div>
        <p v-if="module.description" class="description">{{ module.description }}</p>
      </header>
      <section aria-label="分组任务" class="tasks">
        <div class="task-head">
          <h2>未交付 <span>{{ openTasks.length }}</span></h2>
          <el-button v-if="canManage" link type="primary" :disabled="quickSaving" @click="workItemDialog = true">新建任务（详细）</el-button>
        </div>
        <TaskQuickAdd
          v-if="canManage" :project-id="projectId" :targets="target" :default-target="String(moduleId)"
          :members="members" fixed :disabled="loading || !!error" :after-create="refresh" @busy="quickSaving=$event" @refresh="refresh" />
        <div v-if="openTasks.length" class="surface work-item-grid">
          <article v-for="item in openTasks" :key="item.id" class="work-item-card">
            <div class="task-name">
              <RouterLink class="title" :to="'/nodes/'+item.id">{{ item.name }}</RouterLink>
              <el-tag size="small" :type="NODE_STATUS_TYPES[item.status]">{{ NODE_STATUS_LABELS[item.status] }}</el-tag>
              <el-tag v-if="hasWorkItemRisk(item,'overdue')" type="danger" size="small">已逾期</el-tag>
              <el-tag v-if="hasWorkItemRisk(item,'blocked')" type="warning" size="small">受阻</el-tag>
              <small v-if="item.deliverableTotal">交付资料 {{ item.deliverableProvided || 0 }}/{{ item.deliverableTotal }}</small>
              <LatestProgress :node="item" />
            </div>
            <div class="field"><span>负责人</span>
              <TaskPlan field="owner" :node="item" :members="members" :disabled="quickSaving" @changed="refresh" />
            </div>
            <div class="field"><span>截止日</span>
              <TaskPlan field="date" :node="item" :members="members" date-action :disabled="quickSaving" @changed="refresh">
                {{ item.planEnd || '选择日期' }}
              </TaskPlan>
            </div>
            <TaskActions :node="item" :members="members" :disabled="quickSaving" @changed="refresh" />
          </article>
        </div>
        <p v-else-if="!tasks.length" class="empty-line">还没有任务</p>
        <details v-if="closedTasks.length" :open="!openTasks.length" class="history">
          <summary>{{ deliveryCounts.done === closedTasks.length ? '已交付' : deliveryCounts.done ? '已交付和已取消' : '已取消' }} {{ closedTasks.length }}</summary>
          <RouterLink v-for="item in closedTasks" :key="item.id" class="history-row" :to="'/nodes/'+item.id">
            <strong>{{ item.name }}</strong><span>{{ item.ownerName || '未分配' }}</span>
            <span>{{ item.status === 'CANCELLED' ? '已取消' : item.actualEnd ? item.actualEnd+' 交付' : '已交付' }}</span>
          </RouterLink>
        </details>
      </section>
      <AttachmentPanel
        owner-type="MODULE" :owner-id="moduleId" title="分组文件" embedded
        :can-manage="canManage" :archived="!active" :show-category-nav="false" />
      <ModuleFormDialog v-if="canManage" v-model="moduleDialog" :project-id="projectId" :module="module" :members="members" @saved="refresh">
        <template v-if="isPm && !tasks.length" #delete><el-button link type="danger" @click="removeModule">删除分组</el-button></template>
      </ModuleFormDialog>
      <WorkItemFormDialog
        v-model="workItemDialog" :project-id="projectId" :module-id="moduleId" :modules="project?.modules" :members="members"
        :default-owner-id="module.ownerId" :default-plan-start="project?.planStart" :business-date="businessDate" @saved="created" />
      <ChangeRequestDialog v-model="requestDialog" :module="module" :members="members" @saved="pendingRequest = $event" />
    </template>
  </div>
</template>

<style scoped>
.group-page{overflow-wrap:anywhere}
.back,.heading,.summary,.task-head,.task-name,.history-row{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap}
.back{width:fit-content;gap:6px;color:var(--muted);min-height:32px;margin-bottom:10px}
.back:hover,.title:hover,.history-row:hover strong{color:var(--blue)}
.heading,.task-head{justify-content:space-between}
.heading h1{margin:0;font-size:25px;line-height:1.4}
.summary{font-size:14px;color:#475b77;margin-top:10px}
.summary progress{width:112px;height:7px;border:0;border-radius:4px;background:#e1e7f0;overflow:hidden;accent-color:#218262}
.summary progress::-webkit-progress-bar{background:#e1e7f0}
.summary progress::-webkit-progress-value{background:#218262;border-radius:4px}
.description{margin:10px 0 0;max-width:68ch;white-space:pre-line;line-height:1.65;color:var(--muted);font-size:14px}
.tasks{margin:26px 0 18px}
.task-head{margin-bottom:12px}
.task-head h2{margin:0;font-size:17px}
.task-head h2 span,.task-name small,.field>span:first-child,.history-row span{font-size:13px;font-weight:400;color:var(--muted)}
.work-item-grid{padding:0 16px}
.work-item-card{display:grid;grid-template-columns:minmax(0,1fr) 122px 146px auto;align-items:center;gap:16px;position:relative;padding:16px 0}
.work-item-card+.work-item-card,.history-row{border-top:1px solid var(--line)}
.task-name{min-width:0;gap:6px 8px}
.task-name :deep(.latest-line){width:100%;margin:0;position:relative}
.title{font-size:16px;line-height:1.6;font-weight:600;color:var(--navy)}
.title::after{content:'';position:absolute;inset:0}
.field,.work-item-card :deep(.task-actions){position:relative;min-width:0}
.field{display:grid;gap:4px;justify-items:start;align-content:center}
.field :deep(.change-date){padding-inline:0}
.empty-line{color:var(--muted);margin:0;padding:14px 0}
.history{margin-top:14px}
.history summary{width:fit-content;cursor:pointer;line-height:40px;color:#475b77}
.history-row{padding:10px 0}
.history-row strong{margin-right:auto;font-weight:500}
@media(max-width:960px){
  .work-item-card{grid-template-columns:minmax(90px,138px) 146px auto;gap:10px}
  .task-name{grid-column:1/-1}
}
@media(max-width:650px){
  .heading h1{font-size:22px}
  .back,.history summary,.task-head .el-button,.heading .el-button{min-height:44px;line-height:44px}
  .work-item-grid{padding-inline:12px}
  .work-item-card{grid-template-columns:minmax(0,1fr) minmax(130px,1.2fr)}
  .work-item-card :deep(.task-actions){grid-column:1/-1}
  .history-row strong{width:100%}
  .field :deep(.el-date-editor){height:44px}
}
</style>
