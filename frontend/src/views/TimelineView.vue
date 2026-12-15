<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import type { NodeItem, StageTarget } from '../api/types'
import { useProjectContext } from '../composables/useProjectContext'
import { useAuthStore } from '../stores/auth'
import { compareOptionalDates, daysBetween } from '../utils/date'
import type { GanttItem, TimelineTask } from '../utils/gantt'
import { hasWorkItemRisk } from '../utils/workItem'
import { scheduleProgress } from '../utils/progress'
import { isNodeClosed } from '../utils/permissions'
import TimelineHistory from '../components/TimelineHistory.vue'
import WorkItemFormDialog from '../components/WorkItemFormDialog.vue'
import TimelineGantt from '../components/TimelineGantt.vue'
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
  return nodes.value.map<TimelineTask>(node => {
    if (counts.get(node.name)===1) return node
    const suffix = locations.get(key(node))===1 ? '' : ' #'+node.id
    const name=node.name+' · '+(node.moduleName || '项目任务')+suffix
    return {...node,name:node.name+suffix,planNode:{...node,name}}
  })
})

type Day = { date:string; goals:StageTarget[]; tasks:TimelineTask[] }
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
const ganttItems=computed(() => {
  const items:GanttItem[]=[]
  for (const part of ['upcoming','late','waiting'] as const) {
    for (const group of agenda.value[part]) {
      for (const goal of group.goals) items.push({goal,part:'upcoming'})
      for (const node of group.tasks) items.push({node,part,startsNext:startsNext(node)})
    }
  }
  for (const node of rows.value) {
    if (node.status==='DONE') items.push({node,part:'done',startsNext:false})
  }
  for (const goal of project.value?.stageTargets || []) {
    if (goal.targetDate<businessDate.value) items.push({goal,part:'past'})
  }
  return items
})
function dayTitle(date:string) {
  const year = date.slice(0,4)===businessDate.value.slice(0,4) ? '' : date.slice(0,4)+'年'
  return year+Number(date.slice(5,7))+'月'+Number(date.slice(8))+'日'
}
function relativeDay(date:string) {
  if (!businessDate.value) return ''
  const offset=daysBetween(businessDate.value,date)
  if (offset<0) return '逾期 '+(-offset)+' 天'
  if (offset===0) return '今天'
  if (offset===1) return '明天'
  return ''
}
const nextStep = computed(() => {
  if (!businessDate.value) return {label:'业务日期暂不可用'}
  const next=agenda.value.upcoming[0]
  if (next) {
    const when=relativeDay(next.date) || dayTitle(next.date)
    if (next.tasks.length+next.goals.length===1) {
      const task=next.tasks[0]
      if (!task) return {label:when+'阶段目标',name:next.goals[0].name}
      return {label:when+(startsNext(task)?'开始':'截止'),name:task.planNode?.name || task.name}
    }
    const starts=next.tasks.filter(startsNext).length
    const due=next.tasks.length-starts
    const parts=[due && due+' 项到期',starts && starts+' 项开始',next.goals.length && next.goals.length+' 个阶段目标']
    return {label:when+' · '+parts.filter(Boolean).join('，')}
  }
  return {label:remaining.value ? '暂无后续排期' : '全部任务已交付'}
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
        <button class="goals" :disabled="planning" :aria-expanded="targetsOpen" @click="toggleGoals">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0"/></svg>
          {{targetsOpen ? '收起阶段目标' : '阶段目标'}}
        </button>
        <el-button v-if="canCreateWorkItem" :disabled="planning" type="primary" @click="workDialog=true">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg>
          新建任务
        </el-button>
      </div>
    </header>
    <section v-if="progress.total" class="overview" aria-label="项目进度">
      <div class="completion">
        <span class="total">已交付 {{progress.done}} / {{progress.total}} 项</span>
        <div class="track" role="progressbar" aria-label="已交付比例" :aria-valuenow="progress.donePercent">
          <span :style="{width:progress.donePercent+'%'}"/>
        </div>
        <strong>{{progress.donePercent}}%</strong>
        <div class="legend">
          <span><i class="ongoing"/>进行中 <b>{{doing}}</b></span>
          <span><i/>未开始 <b>{{remaining-doing}}</b></span>
        </div>
      </div>
      <div class="next" aria-live="polite">
        <strong :class="{named:nextStep.name}">{{nextStep.label}}<template v-if="nextStep.name"> · {{nextStep.name}}</template></strong>
        <div v-if="progress.behind || progress.blocked || progress.unscheduled" class="risks">
          <RouterLink v-if="progress.behind" class="danger" :to="'/projects/'+id+'/work-items?risk=overdue'">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4v-.3"/></svg>
            逾期未交 {{progress.behind}} 项 →
          </RouterLink>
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
    <TimelineGantt
      :items="ganttItems" :business-date="businessDate" :members="members" :project-id="id"
      :disabled="planning" @busy="savingDate=$event" @changed="rescheduled"/>
    <TimelineHistory :nodes="rows" :goals="project.stageTargets.filter(goal=>goal.targetDate<businessDate)" :project-id="id"/>
    <WorkItemFormDialog v-model="workDialog" :project-id="id" :members="members" :modules="allowedModules" :can-create-project-level="isPm" :business-date="businessDate" :default-owner-id="pmId" :default-plan-start="project.planStart" @saved="saved"/>
  </div>
</template>

<style scoped>
/* 进度和排期共用一个白色工作区，避免摘要和图表被拆成多个大卡片。 */
:global(.content:has(> .timeline)){background:white;min-height:100vh;--blue:#5057c9;--line:#e6e7ec}
:global(.content:has(> .timeline) .project-tabs){margin-bottom:24px}
:global(.content:has(> .timeline) .project-tabs a){border-bottom-width:2px}
.timeline{
  --ink:#20232e;--quiet:#667083;--rule:#e7e9ee;--accent:#535ad4;--late:#c4464d;--ok:#168066;
  display:grid;grid-template-columns:minmax(0,1fr);gap:17px;font-size:14px;overflow-wrap:anywhere;color:var(--ink);
  font-variant-numeric:tabular-nums
}
.timeline>.surface:not(.gantt){box-shadow:none;border-color:var(--rule);border-radius:10px}
.schedule-title,.schedule-actions,.overview,.completion,.legend,.risks,.legend span,.risks a,.goals{display:flex;align-items:center}
.schedule-title,.overview{justify-content:space-between;flex-wrap:wrap;gap:12px}
.schedule-title h1{margin:0;font-size:24px;letter-spacing:-.03em;line-height:1.35}
.schedule-actions{gap:9px}
.goals,.schedule-actions .el-button{min-height:34px;font:inherit;gap:6px;border-radius:7px;padding:0 13px;cursor:pointer;box-shadow:0 1px 2px #121a3908}
.goals{color:#424957;background:white;border:1px solid #dbdde5}
.goals:hover,.goals[aria-expanded=true]{color:var(--accent);background:#f7f8ff;border-color:#cfd3f1}
.goals:disabled{cursor:wait}
.schedule-actions .el-button{--el-button-bg-color:var(--accent);--el-button-border-color:var(--accent);--el-button-hover-bg-color:#4249bc;--el-button-hover-border-color:#4249bc}
.schedule-actions .el-button :deep(span){gap:6px}
.schedule-actions svg,.risks svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.overview{color:#4d5668;padding-bottom:4px}
.completion{gap:12px}
.completion strong{color:var(--ink);font-size:14px;font-weight:600}
.total{white-space:nowrap;color:var(--ink);font-weight:500}
.track{overflow:hidden;border-radius:8px;height:7px;background:#e9ebf1;width:clamp(80px,8.5vw,155px)}
.track span{display:block;height:100%;background:#199276;border-radius:inherit}
.legend{gap:20px;border-left:1px solid #dedfe6;padding-left:22px;margin-left:8px;line-height:18px}
.legend span{white-space:nowrap;gap:6px}
.legend b{color:var(--ink);font-weight:600}
.legend i{width:13px;height:13px;border:1.5px solid #929ba9;border-radius:50%}
.legend .ongoing{border-color:var(--accent);background:linear-gradient(90deg,var(--accent) 50%,transparent 50%);box-shadow:inset 0 0 0 1.5px white}
.next,.risks{display:flex;align-items:center;flex-wrap:wrap;gap:6px 16px}
.next{min-width:0}
.next strong{font-weight:500;color:#373e51;max-width:100%;text-wrap:pretty}
.next strong.named{max-width:min(38ch,100%);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.risks{font-size:13px;color:var(--accent)}
.risks a{min-height:28px;gap:5px}
.risks .danger{color:var(--late);font-weight:500}
.risks a:hover{text-decoration:underline;text-underline-offset:3px}
.risks .danger svg{width:15px;height:15px}
@media(max-width:850px){
  .schedule-title h1{font-size:22px}
  .schedule-actions .el-button,.schedule-actions .goals,.risks a{min-height:44px}
  .timeline{gap:13px}
  .overview{gap:6px;font-size:13px}
}
@media(max-width:620px){
  .schedule-title{gap:6px}
  .schedule-title h1{font-size:20px}
  .schedule-actions{gap:6px;font-size:13px}
  .schedule-actions .el-button,.goals{padding:0 9px}
  .completion,.overview,.next,.legend{flex-wrap:wrap}
  .completion{width:100%;gap:8px}
  .track{flex:1;max-width:110px;width:auto;min-width:25px}
  .legend{gap:10px;padding:0;border:none;margin:0 0 0 auto}
  .legend span{gap:4px}
  .legend i{width:11px;height:11px}
  .next,.risks{gap:3px 10px}
  .overview{padding:0}
}
@media(max-width:365px){
  .goals svg{display:none}
  .schedule-actions .el-button,.goals{padding-inline:6px}
  .legend{font-size:12px;gap:7px}
  .legend i{display:none}
}
</style>
