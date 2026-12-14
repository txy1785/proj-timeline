<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import type { NodeItem, StageTarget } from '../api/types'
import { useProjectContext } from '../composables/useProjectContext'
import { useAuthStore } from '../stores/auth'
import { compareOptionalDates, daysBetween, shortDate, weekday } from '../utils/date'
import { NODE_STATUS_LABELS, hasWorkItemRisk } from '../utils/workItem'
import { scheduleProgress } from '../utils/progress'
import { canManageNode, isNodeClosed } from '../utils/permissions'
import ScheduleChart from '../components/ScheduleChart.vue'
import WorkItemFormDialog from '../components/WorkItemFormDialog.vue'
import TaskPlan from '../components/TaskPlan.vue'
import StageTargetsPanel from '../components/StageTargetsPanel.vue'

const route = useRoute()
const id = Number(route.params.id)
const router = useRouter()
const auth = useAuthStore()
const {project,members,businessDate,isPm,canCreateWorkItem,refresh,loading} = useProjectContext(id)
const targetsOpen = computed(() => route.query.targets === 'open')
const savingDate = ref(false)
const planning = computed(() => savingDate.value || loading.value)
// 请求返回前保持 TaskPlan 挂载，确保刷新使用刚写入的日期。
onBeforeRouteUpdate(() => !savingDate.value)
const canManageTargets = computed(() => isPm.value && project.value?.status === 'ACTIVE')
const workDialog = ref(false)
const allowedModules = computed(() => (project.value?.modules || []).filter(module => isPm.value || module.ownerId===auth.user?.id))
const pmId = computed(() => members.value.find(member => member.projectRole === 'PM')?.id || 0)
const chart = computed(() => route.query.view === 'chart')
function switchView(toChart: boolean) {
  void router.replace({query:{...route.query,view:toChart?'chart':undefined}})
}
function toggleGoals(){
  void router.replace({query:{...route.query,targets:targetsOpen.value?undefined:'open'}})
}
const nodes = computed(() => [
  ...(project.value?.modules.flatMap(module => module.nodes || []) || []),
  ...(project.value?.projectWorkItems || [])
])
const progress = computed(() => scheduleProgress(nodes.value,businessDate.value,project.value))
const scope = ref('all')
const scopes = computed(() => {
  const {total,done,behind,blocked,unscheduled}=progress.value
  return [
    {key:'all',label:'全部',count:total},
    {key:'open',label:'未交付',count:total-done},
    {key:'overdue',label:'延期',count:behind},
    {key:'blocked',label:'受阻',count:blocked},
    {key:'unscheduled',label:'待排期',count:unscheduled},
    {key:'done',label:'已交付',count:done},
    {key:'cancelled',label:'已取消',count:nodes.value.length-total}
  ].filter(item => item.key==='all' || (item.count && (item.key!=='open' || done)))
})
watch(scopes,items => { if (!items.some(item => item.key===scope.value)) scope.value='all' })
function inScope(node:NodeItem) {
  switch (scope.value) {
    case 'open': return !isNodeClosed(node)
    case 'overdue': return hasWorkItemRisk(node,'overdue')
    case 'blocked': return hasWorkItemRisk(node,'blocked')
    case 'unscheduled': return !node.planEnd && !isNodeClosed(node)
    case 'done': return node.status==='DONE'
    case 'cancelled': return node.status==='CANCELLED'
    default: return node.status!=='CANCELLED'
  }
}
type Day = {date:string; goals:StageTarget[]; tasks:NodeItem[]}
const agenda = computed(() => {
  const groups = new Map<string, Day>()
  function day(date:string) {
    let group=groups.get(date)
    if (!group) {
      group={date,goals:[],tasks:[]}
      groups.set(date,group)
    }
    return group
  }
  for(const node of nodes.value) if(inScope(node)) day(node.planEnd || '').tasks.push(node)
  if(scope.value==='all') {
    for(const target of project.value?.stageTargets || []) day(target.targetDate).goals.push(target)
  }
  return Array.from(groups.values()).sort((a,b)=>compareOptionalDates(a.date,b.date)).map(group=>({
    ...group,
    overdue:group.tasks.filter(node=>hasWorkItemRisk(node,'overdue')).length,
    offset:businessDate.value && group.date ? daysBetween(businessDate.value,group.date) : null
  }))
})
function dayTitle(date:string){
  if (!date) return '未设截止日'
  return Number(date.slice(5,7))+'月'+Number(date.slice(8))+'日'
}
function canPlan(node:NodeItem) {
  return !isNodeClosed(node) && canManageNode(auth.user,members.value,node)
}
async function saved(node?:NodeItem,options?:{continue?:boolean}) {
  await refresh()
  if (!options?.continue && node?.id) void router.push('/nodes/'+node.id)
}
</script>

<template>
  <div v-if="project" class="schedule" :class="{'chart-page':chart}">
    <header class="schedule-title">
      <h1>任务排期</h1>
      <div class="schedule-actions">
        <button class="goals" :disabled="planning" :aria-expanded="targetsOpen" @click="toggleGoals">{{targetsOpen ? '收起阶段目标' : '阶段目标'}}</button>
        <el-button v-if="canCreateWorkItem" :disabled="planning" type="primary" @click="workDialog=true">新建任务</el-button>
      </div>
    </header>
    <div v-if="targetsOpen" class="targets"><StageTargetsPanel :project="project" :can-manage="canManageTargets" @saved="refresh"/></div>
    <div class="schedule-toolbar">
      <div class="view-switch" role="group" aria-label="时间线视图">
        <button :disabled="planning" :aria-pressed="!chart" @click="switchView(false)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4m-9 7h2m3 0h2m-7 3h2"/></svg>
          按截止日
        </button>
        <button :disabled="planning" :aria-pressed="chart" @click="switchView(true)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3v18h17M8 6h6m-3 5h9m-6 5h4" /></svg>
          排期图
        </button>
      </div>
      <div v-if="!chart && nodes.length" class="scope" role="group" aria-label="排期筛选">
        <button v-for="item in scopes" :key="item.key" :disabled="planning" :aria-pressed="scope===item.key" @click="scope=item.key">
          {{item.label}} <b :class="{danger:item.key==='overdue',purple:item.key==='blocked'}">{{item.count}}</b>
        </button>
      </div>
      <div v-else-if="chart && nodes.length" class="chart-progress" role="region" aria-label="项目进度">
        <span>已交付 {{progress.done}} / {{progress.total}}</span>
        <RouterLink v-if="progress.behind" class="danger" :to="'/projects/'+id+'/work-items?risk=overdue'">延期 {{progress.behind}} 项 →</RouterLink>
      </div>
    </div>
    <ScheduleChart v-if="chart && (nodes.length || project.stageTargets.length)" :nodes="nodes" :goals="project.stageTargets" :business-date="businessDate" :members="members" :disabled="planning" @busy="savingDate=$event" @changed="refresh"/>
    <section v-else-if="agenda.length" class="surface agenda" aria-label="按截止日排列的任务">
      <article v-for="group in agenda" :key="group.date" class="date-group" :class="{late:group.overdue, today:group.offset===0}">
        <div class="axis">
          <span v-if="group.date" class="weekday">{{group.date.slice(0,4)}} 年 · {{weekday(group.date)}}</span>
          <h2>{{dayTitle(group.date)}}</h2>
          <span v-if="group.overdue" class="date-flag danger">{{group.offset!=null && group.offset<0 ? '延期 '+(-group.offset)+' 天' : '已延期'}}</span>
          <span v-else-if="group.offset===0" class="date-flag">今天</span>
          <span v-else-if="group.offset===1" class="date-flag">明天</span>
        </div>
        <div class="day-content">
          <RouterLink v-for="goal in group.goals" :key="'goal'+goal.id" :to="'/projects/'+id+'/settings?tab=targets'" class="day-goal">
            <span>◆ 阶段目标</span> {{goal.name}} <b v-if="goal.progress!=null">{{goal.progress}}%</b>
          </RouterLink>
          <div v-for="node in group.tasks" :key="node.id" class="agenda-task">
            <div class="task-title">
              <RouterLink class="task-name" :to="'/nodes/'+node.id">{{node.name}}</RouterLink>
              <div v-if="node.moduleId || node.planStart && node.planStart!==node.planEnd || node.deliverableTotal || node.actualEnd" class="task-info">
                <RouterLink v-if="node.moduleId" :to="'/projects/'+id+'/modules/'+node.moduleId">{{node.moduleName}}</RouterLink>
                <span v-if="node.planStart && node.planStart!==node.planEnd">{{shortDate(node.planStart)}} 开始</span>
                <span v-if="node.actualEnd">{{node.actualEnd}} 交付</span>
                <span v-if="node.deliverableTotal">资料 {{node.deliverableProvided || 0}}/{{node.deliverableTotal}}</span>
              </div>
            </div>
            <div class="assignee"><span v-if="node.ownerName" aria-hidden="true">{{node.ownerName.slice(0,1)}}</span>{{node.ownerName || '未分配'}}</div>
            <div class="status">
              <span class="state" :class="node.status">{{NODE_STATUS_LABELS[node.status]}}</span>
              <span v-if="hasWorkItemRisk(node,'overdue') && (group.overdue!==group.tasks.length || group.goals.length)" class="danger">已延期</span>
              <span v-if="hasWorkItemRisk(node,'near') && group.offset!==0 && group.offset!==1" class="warning">即将到期</span>
              <span v-if="hasWorkItemRisk(node,'blocked')" class="purple">受阻</span>
            </div>
            <div v-if="canPlan(node)" class="reschedule"><TaskPlan :node="node" :members="members" field="date" date-action :disabled="planning" @busy="savingDate=$event" @changed="refresh"/></div>
          </div>
        </div>
      </article>
    </section>
    <section v-else class="surface empty">
      <h2>{{nodes.length ? '当前没有符合条件的任务' : '还没有任务排期'}}</h2>
      <el-button v-if="nodes.length" @click="scope=scope==='all'?'cancelled':'all'">{{scope==='all'?'查看已取消任务':'查看全部任务'}}</el-button>
      <p v-else-if="canCreateWorkItem">新建任务并选好截止日，任务就会按日期排在这里。</p>
    </section>
    <WorkItemFormDialog v-model="workDialog" :project-id="id" :members="members" :modules="allowedModules" :can-create-project-level="isPm" :business-date="businessDate" :default-owner-id="pmId" :default-plan-start="project.planStart" @saved="saved"/>
  </div>
</template>

<style scoped>
.schedule-title,.schedule-actions,.schedule-toolbar,.view-switch,.view-switch button,.scope,.chart-progress,.assignee,.status,.state,.task-info,.day-goal{display:flex;align-items:center}
.schedule-title,.schedule-toolbar{justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:18px}
.schedule-title h1{margin:0;font-size:25px;letter-spacing:-.02em}
.schedule-actions{gap:12px}
.targets{margin-bottom:20px}
.schedule :is(.schedule-title,.schedule-toolbar) button:not(.el-button){color:#43546e;font:inherit;font-size:14px;cursor:pointer;background:none;border:0;border-radius:6px;min-height:34px}
.schedule .schedule-title button.goals{color:var(--blue)}
.schedule .schedule-toolbar button:disabled{cursor:wait;opacity:.7}
.schedule-toolbar{gap:8px}
.view-switch{padding:3px;background:#e6ebf4;border-radius:9px;gap:2px}
.view-switch button{gap:7px;padding:0 14px}
.view-switch svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.schedule .schedule-toolbar .view-switch button[aria-pressed=true]{color:#174ebb;background:white;box-shadow:0 1px 4px #1732651c;font-weight:600}
.scope,.chart-progress{flex-wrap:wrap;gap:4px;font-size:14px}
.schedule .scope button{padding:0 12px}
.schedule .schedule-toolbar .scope button:hover,.schedule .schedule-toolbar .scope button[aria-pressed=true]{background:#e5edff;color:#174ebb}
.scope b{margin-left:2px}
.chart-progress{gap:16px;color:#475b78}
.chart-page{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:12px;align-items:center}
.chart-page>*{grid-column:1/-1;min-width:0}
.chart-page .schedule-title{grid-row:1;grid-column:2}
.chart-page h1{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.chart-page .schedule-toolbar{grid-row:1;grid-column:1;justify-content:flex-start;gap:12px 20px}
@media(max-width:720px){
  .chart-page .schedule-title{grid-row:1;grid-column:1/-1}
  .chart-page h1{position:static;clip-path:none;width:auto;height:auto}
  .chart-page .schedule-toolbar{grid-row:2;grid-column:1/-1}
}
.agenda{padding:0 26px;overflow-wrap:anywhere}
.date-group{display:grid;grid-template-columns:155px minmax(0,1fr);gap:32px;position:relative}
.date-group+.date-group{border-top:1px solid var(--line)}
.axis{position:relative;padding:25px 10px 25px 26px;display:flex;align-items:flex-start;flex-direction:column;gap:6px}
.axis::before,.axis::after{content:"";position:absolute}
.axis::before{background:#d9e3f2;width:2px;left:5px;inset-block:0}
.date-group:first-child .axis::before{top:54px}
.date-group:last-child .axis::before{bottom:21px}
.axis::after{width:12px;height:12px;box-sizing:border-box;top:54px;left:0;border-radius:50%;border:3px solid white;background:#537bc7;box-shadow:0 0 0 1px #a4bce9}
.late .axis::after{background:#d6394c;box-shadow:0 0 0 1px #f3a3b0}
.weekday{color:#566983;font-size:13px}
.axis h2{font-size:21px;line-height:1.25;margin:0;font-weight:650}
.date-flag{background:#eef4ff;color:#2058c7;border-radius:5px;padding:4px 7px;font-size:13px;font-weight:550}
.date-flag.danger{background:#fff0f1;color:#bb263a}
.day-content{min-width:0;padding:11px 0;align-self:center}
.day-goal{color:#204eaf;gap:14px;font-size:15px;background:#edf3ff;padding:12px;border-radius:7px}
.day-goal span{font-size:13px;white-space:nowrap}
.day-goal b{margin-left:auto}
.day-goal+.day-goal{margin-top:6px}
.agenda-task{display:grid;grid-template-columns:minmax(0,1fr) minmax(105px,.37fr) minmax(98px,.34fr) 96px;align-items:center;gap:16px;min-height:87px;padding:18px 0}
.agenda-task+.agenda-task{border-top:1px solid #e7ecf4}
.task-name{font-size:17px;font-weight:600;line-height:1.5}
.task-info{flex-wrap:wrap;gap:4px 14px;font-size:13px;color:#526682;margin-top:4px}
.task-title a:hover{text-decoration:underline;color:var(--blue)}
.assignee{font-size:14px;gap:8px;color:#40526d}
.assignee span{flex:none;display:grid;place-items:center;border-radius:50%;color:#38588a;background:#eaf0fc;width:30px;height:30px;font-size:13px}
.status{flex-wrap:wrap;gap:6px 10px;font-size:13px;font-weight:500}
.state{white-space:nowrap;color:#52617a;gap:7px;font-size:14px}
.state::before{content:"";height:8px;width:8px;border-radius:50%;background:#99a7bd}
.state.IN_PROGRESS{color:#1d59d2}
.state.DONE{color:#127556}
.state.IN_PROGRESS::before,.state.DONE::before{background:currentColor}
.reschedule{justify-self:end;text-align:right;max-width:158px;min-width:0;width:max-content}
.reschedule:has(.el-date-editor){width:158px;z-index:1;background:white}
@media(min-width:721px){.agenda-task:has(.el-date-editor){grid-template-columns:minmax(0,1fr) minmax(78px,.37fr) minmax(74px,.34fr) 158px}}
@media(max-width:980px){
  .agenda{padding:0 18px}.date-group{grid-template-columns:126px minmax(0,1fr);gap:18px}
  .agenda-task{gap:10px;grid-template-columns:minmax(0,1fr) 98px 80px 76px}
}
@media(max-width:720px){
  .schedule-title h1{font-size:22px}
  .schedule-title,.schedule-toolbar{margin-bottom:12px}
  .schedule-actions{gap:4px}
  .schedule-actions .el-button{padding:0 10px}
  .schedule :is(.schedule-title,.schedule-toolbar) button:not(.el-button),.schedule-actions .el-button{min-height:44px}
  .view-switch{width:100%}.view-switch button{flex:1;justify-content:center}
  .schedule .scope button{padding:0 8px}
  .date-group{grid-template-columns:minmax(0,1fr);gap:0}
  .agenda{padding:0 15px}
  .axis{flex-direction:row;flex-wrap:wrap;align-items:center;padding:16px 0 6px;gap:6px 10px}
  .axis::before,.axis::after{display:none}
  .axis h2{order:-1;font-size:18px}
  .date-flag{margin-left:auto}
  .day-content{padding:6px 0}
  .agenda-task{grid-template-columns:minmax(0,1fr) auto auto;gap:6px 12px;min-height:0;padding:12px 0}
  .task-title{grid-column:1/-1}
  .task-name{font-size:16px}
  .status{max-width:100px}
  .reschedule{grid-column:3}
  .agenda-task:has(.el-date-editor) .reschedule{grid-column:1/-1}
  .agenda-task:has(.el-date-editor) .status{grid-column:2/-1}
  .assignee span{width:25px;height:25px}
}
@media(max-width:400px){
  .axis .weekday{font-size:12px}
  .agenda-task{gap:6px}.assignee span{display:none}
  .schedule-actions .el-button{padding:0 8px}
}
</style>
