<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import type { NodeItem, StageTarget } from '../api/types'
import { useProjectContext } from '../composables/useProjectContext'
import { useAuthStore } from '../stores/auth'
import { compareOptionalDates, daysBetween, weekday } from '../utils/date'
import { NODE_STATUS_LABELS, hasWorkItemRisk } from '../utils/workItem'
import { scheduleProgress } from '../utils/progress'
import { canManageNode, isNodeClosed } from '../utils/permissions'
import TimelineHistory from '../components/TimelineHistory.vue'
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
// 跨日后刷新服务端风险标记。写入中的任务在保存结束时统一刷新。
watch(businessDate, date => {
  if (date && project.value && !planning.value) void refresh()
})
const canManageTargets = computed(() => isPm.value && project.value?.status === 'ACTIVE')
const workDialog = ref(false)
const allowedModules = computed(() => (project.value?.modules || []).filter(module => isPm.value || module.ownerId===auth.user?.id))
const pmId = computed(() => members.value.find(member => member.projectRole === 'PM')?.id || 0)
function toggleGoals(){
  void router.replace({query:{...route.query,targets:targetsOpen.value?undefined:'open'}})
}
const nodes = computed(() => [
  ...(project.value?.modules.flatMap(module => module.nodes || []) || []),
  ...(project.value?.projectWorkItems || [])
])
const progress = computed(() => scheduleProgress(nodes.value,businessDate.value,project.value))
const doing = computed(() => nodes.value.filter(node => node.status==='IN_PROGRESS').length)
const remaining = computed(() => progress.value.total-progress.value.done)
// 仅对重名任务补充归属，同时区分标题、改期按钮与读屏提示。保留项目上下文中的原名。
const rows = computed(() => {
  const counts = new Map<string,number>()
  const locations = new Map<string,number>()
  const key = (node:NodeItem) => JSON.stringify([node.name,node.moduleName])
  for (const node of nodes.value) {
    counts.set(node.name,(counts.get(node.name) || 0)+1)
    locations.set(key(node),(locations.get(key(node)) || 0)+1)
  }
  return nodes.value.map<NodeItem & { planNode?:NodeItem }>(node => {
    if (counts.get(node.name)===1) return node
    const suffix = locations.get(key(node))===1 ? '' : ' #'+node.id
    const name=node.name+' · '+(node.moduleName || '项目任务')+suffix
    return {...node,name:node.name+suffix,planNode:{...node,name}}
  })
})

type Row = typeof rows.value[number]
type Day = { date:string; goals:StageTarget[]; tasks:Row[] }
type Part = 'upcoming' | 'late' | 'waiting'
const order = new Intl.Collator('zh-CN',{numeric:true})
// 任务只占一行。没开工且计划从今天或以后开始时，优先提示开始，同时保留截止日。
function startsNext(node:NodeItem) {
  return node.status==='NOT_STARTED' && !!businessDate.value && !!node.planStart
    && node.planStart>=businessDate.value && (!node.planEnd || node.planStart<node.planEnd)
}
const agenda = computed(() => {
  const groups = new Map<string,Day>()
  function day(date:string) {
    let group = groups.get(date)
    if (!group) {
      group={date,goals:[],tasks:[]}
      groups.set(date,group)
    }
    return group
  }
  for (const node of rows.value) {
    if (isNodeClosed(node)) continue
    const date = startsNext(node) ? node.planStart : node.planEnd
    day(date || '').tasks.push(node)
  }
  for (const target of project.value?.stageTargets || []) {
    if (target.targetDate>=businessDate.value) day(target.targetDate).goals.push(target)
  }
  const upcoming:Day[] = [], late:Day[] = [], waiting:Day[] = []
  for (const group of Array.from(groups.values()).sort((a,b)=>compareOptionalDates(a.date,b.date))) {
    group.tasks.sort((a,b) => Number(startsNext(a))-Number(startsNext(b))
      || Number(hasWorkItemRisk(b,'blocked'))-Number(hasWorkItemRisk(a,'blocked'))
      || Number(b.status==='IN_PROGRESS')-Number(a.status==='IN_PROGRESS')
      || compareOptionalDates(a.planEnd,b.planEnd) || order.compare(a.name,b.name))
    if (!group.date) waiting.push(group)
    else if (group.date<businessDate.value) late.push(group)
    else upcoming.push(group)
  }
  return {upcoming,late,waiting}
})
const sections = computed(() => {
  const parts:{key:Part;title:string}[] = [
    {key:'upcoming',title:businessDate.value?'接下来':'按计划日期'},
    {key:'late',title:'已延期'},
    {key:'waiting',title:'待安排'}
  ]
  return parts.map(part => {
    const days=agenda.value[part.key]
    return {...part,days,count:days.reduce((n,d)=>n+d.tasks.length+d.goals.length,0)}
  }).filter(part=>part.count)
})
function dayTitle(date:string) {
  const year = date.slice(0,4)===businessDate.value.slice(0,4) ? '' : date.slice(0,4)+'年'
  return year+Number(date.slice(5,7))+'月'+Number(date.slice(8))+'日'
}
function relativeDay(date:string) {
  if (!businessDate.value) return ''
  const offset=daysBetween(businessDate.value,date)
  if (offset<0) return '延期 '+(-offset)+' 天'
  if (offset===0) return '今天'
  if (offset===1) return '明天'
  return ''
}
const nextStep = computed(() => {
  if (!businessDate.value) return '业务日期暂不可用'
  const next=agenda.value.upcoming[0]
  if (next) {
    const starts=next.tasks.filter(startsNext).length
    const due=next.tasks.length-starts
    const parts=[due && due+' 项到期',starts && starts+' 项开始',next.goals.length && next.goals.length+' 个阶段目标']
    return (relativeDay(next.date) || dayTitle(next.date))+' · '+parts.filter(Boolean).join('，')
  }
  return remaining.value ? '' : '全部任务已交付'
})
const timeline = ref<HTMLElement>()
async function rescheduled(nodeId:number) {
  await refresh()
  await nextTick()
  timeline.value?.querySelector('[data-task="'+nodeId+'"]')?.scrollIntoView({block:'nearest'})
}
async function saved(node?:NodeItem,options?:{continue?:boolean}) {
  await refresh()
  if (!options?.continue && node?.id) void router.push('/nodes/'+node.id)
}
</script>

<template>
  <div v-if="project" ref="timeline" class="timeline">
    <header class="schedule-title">
      <h1>项目进度</h1>
      <div class="schedule-actions">
        <button class="goals" :disabled="planning" :aria-expanded="targetsOpen" @click="toggleGoals">{{targetsOpen ? '收起阶段目标' : '阶段目标'}}</button>
        <el-button v-if="canCreateWorkItem" :disabled="planning" type="primary" @click="workDialog=true">新建任务</el-button>
      </div>
    </header>
    <section v-if="progress.total" class="surface overview" aria-label="项目进度">
      <div class="completion">
        <strong>{{progress.donePercent}}%</strong>
        <div class="breakdown">
          <div class="track" role="progressbar" aria-label="已交付比例" :aria-valuenow="progress.donePercent">
            <span :style="{width:progress.donePercent+'%'}"/>
          </div>
          <div class="legend">
            <span>已交付 {{progress.done}} / {{progress.total}} 项</span>
            <span>进行中 {{doing}}</span>
            <span>未开始 {{remaining-doing}}</span>
          </div>
        </div>
      </div>
      <div class="next" aria-live="polite">
        <small v-if="businessDate">{{agenda.upcoming.length?'最近安排':remaining?'需要跟进':'交付情况'}}</small>
        <strong v-if="nextStep">{{nextStep}}</strong>
        <div v-if="progress.behind || progress.blocked || progress.unscheduled" class="risks" :class="{emphasis:!nextStep}">
          <RouterLink v-if="progress.behind" class="danger" :to="'/projects/'+id+'/work-items?risk=overdue'">延期 {{progress.behind}} 项 →</RouterLink>
          <RouterLink v-if="progress.blocked" class="purple" :to="'/projects/'+id+'/work-items?risk=blocked'">受阻 {{progress.blocked}} 项 →</RouterLink>
          <RouterLink v-if="progress.unscheduled" :to="'/projects/'+id+'/work-items?pending=unscheduled'">{{progress.unscheduled}} 项待定截止日 →</RouterLink>
        </div>
      </div>
    </section>
    <div v-if="targetsOpen"><StageTargetsPanel :project="project" :can-manage="canManageTargets" @saved="refresh"/></div>
    <section v-if="!progress.total" class="surface empty">
      <h2>{{nodes.length?'现有任务均已取消':'还没有任务'}}</h2>
      <p v-if="canCreateWorkItem">新建任务后，可以直接在这里安排日期。</p>
    </section>
    <section v-for="part in sections" :key="part.key" class="surface agenda" :class="part.key" :aria-label="part.title">
      <h2>{{part.title}} <span>{{part.count}}</span></h2>
      <article v-for="group in part.days" :key="group.date" class="date-group" :class="{today:group.date===businessDate}">
        <div v-if="group.date" class="axis">
          <time :datetime="group.date">{{dayTitle(group.date)}}</time>
          <span>{{weekday(group.date)}}</span>
          <b v-if="relativeDay(group.date)">{{relativeDay(group.date)}}</b>
        </div>
        <div class="day-content">
          <RouterLink v-for="goal in group.goals" :key="'goal'+goal.id" :to="'/projects/'+id+'/settings?tab=targets'" class="day-goal">
            <span>◆ 阶段目标</span> {{goal.name}} <b v-if="goal.progress!=null">{{goal.progress}}%</b>
          </RouterLink>
          <div v-for="node in group.tasks" :key="node.id" :data-task="node.id" class="agenda-task">
            <div class="task-title">
              <div class="task-heading">
                <span v-if="part.key==='upcoming'" class="event" :class="{start:startsNext(node)}">{{startsNext(node)?'开始':'截止'}}</span>
                <RouterLink class="task-name" :aria-label="node.planNode?.name" :to="'/nodes/'+node.id">{{node.name}}</RouterLink>
              </div>
              <div class="task-info">
                <span v-if="startsNext(node)">{{node.planEnd?dayTitle(node.planEnd)+'截止':'截止日未定'}}</span>
                <span v-else-if="node.planStart && node.planStart!==node.planEnd">计划{{dayTitle(node.planStart)}}开始</span>
                <RouterLink v-if="node.moduleId" :to="'/projects/'+id+'/modules/'+node.moduleId">{{node.moduleName}}</RouterLink>
                <span v-else-if="node.planNode">项目任务</span>
                <span v-if="node.deliverableTotal">资料 {{node.deliverableProvided || 0}}/{{node.deliverableTotal}}</span>
              </div>
            </div>
            <span class="assignee">{{node.ownerName || '未分配'}}</span>
            <div class="status">
              <span class="state" :class="node.status">{{NODE_STATUS_LABELS[node.status]}}</span>
              <span v-if="!businessDate && hasWorkItemRisk(node,'overdue')" class="danger">已延期</span>
              <span v-if="hasWorkItemRisk(node,'blocked')" class="purple">受阻</span>
            </div>
            <div v-if="canManageNode(auth.user,members,node)" class="reschedule">
              <TaskPlan :node="node.planNode || node" :members="members" field="date" date-action :disabled="planning" @busy="savingDate=$event" @changed="rescheduled(node.id)"/>
            </div>
          </div>
        </div>
      </article>
    </section>
    <TimelineHistory :nodes="rows" :goals="project.stageTargets.filter(goal=>goal.targetDate<businessDate)" :project-id="id"/>
    <WorkItemFormDialog v-model="workDialog" :project-id="id" :members="members" :modules="allowedModules" :can-create-project-level="isPm" :business-date="businessDate" :default-owner-id="pmId" :default-plan-start="project.planStart" @saved="saved"/>
  </div>
</template>

<style scoped>
.timeline{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;font-size:14px;overflow-wrap:anywhere}
.timeline>.surface{padding:18px 22px;box-shadow:0 3px 12px #233d6606;border-radius:11px}
.schedule-title,.schedule-actions,.completion,.legend,.risks,.agenda h2,.day-goal,.task-heading,.task-info,.status,.state{display:flex;align-items:center}
.schedule-title{justify-content:space-between;flex-wrap:wrap;gap:8px}
.schedule-title h1{margin:0;font-size:24px;letter-spacing:-.02em}
.schedule-actions{gap:12px}
.goals{cursor:pointer;background:none;color:var(--blue);border:0;font:inherit;min-height:36px}
.goals:disabled{cursor:wait}
.overview{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(260px,1fr);gap:4%;align-items:center;font-variant-numeric:tabular-nums}
.completion{gap:5%}
.completion strong{font-size:36px;line-height:1.15;color:var(--navy);letter-spacing:-.035em}
.breakdown{flex:1}
.track{overflow:hidden;border-radius:5px;height:11px;background:#e8edf4}
.track span{display:block;height:100%;background:#199276;border-radius:inherit}
.legend{margin-top:12px;gap:6px clamp(10px,1.8vw,26px);flex-wrap:wrap;color:#405574}
.legend span{white-space:nowrap}
.legend span:first-child{font-weight:600;color:#233b5d}
.next{border-left:1px solid var(--line);padding-left:clamp(20px,3vw,42px);display:grid;gap:6px;align-content:center;min-height:62px}
.next small,.task-info,.axis span{color:#586b86;font-size:13px}
.next strong{font-size:17px}
.risks{gap:3px 14px;flex-wrap:wrap;font-size:13px;color:#225bcc}
.risks.emphasis{font-size:16px;font-weight:600}
.risks .danger{color:#bf3443}
.timeline :is(a,.goals):hover{text-decoration:underline}
.agenda h2{margin:0 0 6px;gap:10px;font-size:18px;line-height:1.5}
.agenda h2 span{background:#edf2f9;color:#475e7d;border-radius:6px;padding:2px 7px;font-size:13px}
.late h2 span,.late .axis b{color:#b93443;background:#fff0f1}
.date-group{display:grid;grid-template-columns:160px minmax(0,1fr);gap:18px}
.waiting .date-group{display:block}
.axis{position:relative;display:flex;align-items:center;flex-wrap:wrap;align-content:flex-start;padding:18px 0 15px 24px;gap:5px 9px}
.axis::before,.axis::after{position:absolute;content:""}
.axis::before{width:2px;background:#dae4f5;left:5px;inset-block:0}
.date-group:first-of-type .axis::before{top:29px}
.date-group:last-child .axis::before{height:29px;bottom:auto}
.date-group:only-of-type .axis::before{display:none}
.axis::after{box-sizing:border-box;left:0;top:24px;width:12px;height:12px;background:#658bcf;box-shadow:0 0 0 1px #a3b9dc;border-radius:50%;border:2px solid white}
.axis time{font-size:17px;font-weight:650}
.axis b,.event{font-size:13px;line-height:1.5;padding:1px 6px;border-radius:5px;color:#2053ba;background:#edf3ff;font-weight:550;white-space:nowrap}
.today .axis time{color:#1e56cc}.today .axis::after{background:var(--blue);box-shadow:0 0 0 3px #dce9ff}
.late .axis::after{background:#dc4155;box-shadow:0 0 0 1px #f0aaba}
.day-content{min-width:0}
.date-group+.date-group .day-content,.agenda-task+.agenda-task{border-top:1px solid #e6ecf4}
.day-goal{margin:10px 0;gap:12px;padding:12px 14px;border-radius:7px;background:#f3f0ff;color:#5840a3;font-weight:600;font-size:15px}
.day-goal span{white-space:nowrap;font-size:13px}.day-goal b{margin-left:auto}
.agenda-task{display:grid;grid-template-columns:minmax(0,1fr) minmax(86px,.26fr) minmax(82px,.23fr) 106px;align-items:center;gap:14px;min-height:67px;padding:12px 0;scroll-margin:64px}
.agenda-task:last-child{padding-bottom:10px}
.agenda-task:has(.el-date-editor){grid-template-columns:minmax(0,1fr) 86px 82px 160px}
.task-heading{gap:8px;align-items:baseline}
.task-name{font-size:16px;font-weight:600;line-height:1.55}
.task-title a:hover{color:var(--blue)}
.event{color:#445a7a;background:#edf1f7;flex:none}
.event.start{color:#1e58ce;background:#ebf3ff}
.task-info{flex-wrap:wrap;gap:4px 12px;line-height:1.6}
.task-info:not(:empty){margin-top:3px}
.assignee,.status{color:#465978}
.status{flex-wrap:wrap;gap:4px 9px}
.state{gap:7px;white-space:nowrap}
.state::before{content:"";height:8px;width:8px;border-radius:50%;background:#9ba9be}
.state.IN_PROGRESS{color:#1d56c1}
.state.IN_PROGRESS::before{background:#4279f4}
.reschedule{justify-self:end;text-align:right;min-width:0}
.reschedule:has(.el-date-editor){width:160px}
.reschedule :deep(.change-date){border:1px solid #d3def4;padding:0 10px;white-space:nowrap}
@media(max-width:1050px){
  .overview{grid-template-columns:minmax(0,1.6fr) minmax(218px,1fr)}
  .date-group{grid-template-columns:128px minmax(0,1fr);gap:10px}
  .agenda-task{gap:10px;grid-template-columns:minmax(0,1fr) 80px 72px 96px}
  .reschedule :deep(.change-date){padding:0 8px}
}
@media(max-width:760px){
  .timeline{gap:12px}
  .timeline>.surface{padding:14px}
  .schedule-title h1{font-size:21px}.schedule-actions{gap:3px}
  .schedule-actions .el-button{padding:0 9px}
  .schedule-actions button,.reschedule :deep(.change-date){min-height:44px}
  .overview{grid-template-columns:minmax(0,1fr);gap:12px}
  .completion strong{font-size:30px}
  .legend{margin-top:6px;gap:4px 12px;font-size:13px}
  .next{padding:11px 0 0;border:0;border-top:1px solid var(--line);min-height:0;display:flex;align-items:baseline;flex-wrap:wrap;gap:5px 10px}
  .next strong{font-size:15px}.risks:not(.emphasis){flex-basis:100%}
  .agenda h2{font-size:17px}
  .date-group{grid-template-columns:minmax(0,1fr);gap:0}
  .axis{padding:13px 0 3px 20px;align-items:center}
  .axis::before{display:none}.axis::after{top:19px}
  .date-group+.date-group{border-top:1px solid var(--line)}
  .date-group+.date-group .day-content{border:0}
  .agenda-task,.agenda-task:has(.el-date-editor){grid-template-columns:minmax(0,1fr) auto auto;gap:6px 12px;min-height:0}
  .task-title{grid-column:1/-1}
  .assignee,.status{font-size:13px}.status{max-width:100px}
  .reschedule{grid-column:3}
  .agenda-task:has(.el-date-editor) .reschedule{grid-column:1/-1}
  .agenda-task:has(.el-date-editor) .status{grid-column:2/-1}
}
@media(max-width:510px){
  .completion{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 12px}
  .breakdown{display:contents}.legend{grid-column:1/-1}
  .track{height:9px}.legend{justify-content:space-between;gap:5px;margin:0}.risks.emphasis{font-size:14px}
}
</style>
