<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { NodeItem, StageTarget, User } from '../api/types'
import { useAuthStore } from '../stores/auth'
import { addDays, dateValue, daysBetween, shortDate, weekStart, weekday } from '../utils/date'
import { NODE_STATUS_LABELS, hasWorkItemRisk } from '../utils/workItem'
import { canManageNode, isNodeClosed } from '../utils/permissions'
import TaskPlan from './TaskPlan.vue'

const props = defineProps<{
  nodes: NodeItem[]
  goals: StageTarget[]
  members: User[]
  businessDate: string
  disabled: boolean
  history?: boolean
}>()
const emit = defineEmits<{ changed: []; busy: [value:boolean] }>()
const auth = useAuthStore()
const router = useRouter()
const businessDate = computed(() => props.businessDate)
const range = ref('ALL')
const zoom = ref('WEEK')
const scroll = ref<HTMLElement>()
const dates = new Map<number, { open: () => void }>()
function canPlan(node:NodeItem) {
  return !props.history && !isNodeClosed(node) && canManageNode(auth.user,props.members,node)
}
function editDate(node:NodeItem) {
  if(canPlan(node)) dates.get(node.id)?.open()
  else void router.push('/nodes/'+node.id)
}
function monthNext(value:string) {
  const dt=new Date(dateValue(value.slice(0,7)+'-01'))
  dt.setUTCMonth(dt.getUTCMonth()+1)
  return dt.toISOString().slice(0,10)
}
const bounds = computed(() => {
  const today = businessDate.value
  if(range.value==='MONTH' && today) {
    const start=today.slice(0,7)+'-01'
    return {start,end:addDays(monthNext(start),-1)}
  }
  if(range.value==='FOUR' && today) {
    const start=weekStart(addDays(today,-7))
    return {start,end:addDays(start,27)}
  }
  const values=[...props.nodes.flatMap(node=>[node.planStart,node.planEnd]),...props.goals.map(goal=>goal.targetDate)]
    .filter((value):value is string=>!!value&&Number.isFinite(dateValue(value))).sort()
  return {start:weekStart(values[0] || today),end:addDays(weekStart(values.at(-1) || today),6)}
})
const visibleNodes = computed(() => props.nodes.filter(node => node.planEnd && node.planEnd >= bounds.value.start
  && (node.planStart || node.planEnd) <= bounds.value.end))
const visibleGoals = computed(() => props.goals.filter(goal=>goal.targetDate>=bounds.value.start && goal.targetDate<=bounds.value.end))
const dateCaption = computed(() => {
  const {start,end}=bounds.value
  return start.slice(0,7)===end.slice(0,7)
    ? start.slice(0,4)+' 年 '+Number(start.slice(5,7))+' 月'
    : start.slice(0,7)+' 至 '+end.slice(0,7)
})
const dayCount=computed(()=>Math.max(1,daysBetween(bounds.value.start,bounds.value.end)+1))

const viewport = ref(0)
watch(scroll,(el,_,cleanup) => {
  if (!el) return
  const measure = () => {
    const fixed = el.querySelector('.schedule-fixed')?.getBoundingClientRect().width || 0
    viewport.value = Math.max(0,el.clientWidth - fixed)
  }
  const observer = new ResizeObserver(measure)
  observer.observe(el)
  cleanup(() => observer.disconnect())
  measure()
})
const daily = computed(() => dayCount.value <= 14)
const dayWidth = computed(() => Math.max(viewport.value / dayCount.value,
  daily.value ? 56 : dayCount.value > 730 ? 1.5 : zoom.value === 'MONTH' ? 8 : 30))
const plotWidth=computed(()=>dayCount.value*dayWidth.value)
function left(value:string){return daysBetween(bounds.value.start,value)*dayWidth.value}
const periods=computed(()=>{
  if(!bounds.value.start)return[]
  const result:{start:string;end:string;label:string;x:number;width:number}[]=[]

  if (daily.value) return Array.from({length:dayCount.value}, (_,index)=>{
    const start=addDays(bounds.value.start,index)
    return {start,end:start,label:shortDate(start),x:left(start),width:dayWidth.value}
  })
  const yearly=dayCount.value>730
  const monthly=yearly||zoom.value==='MONTH'
  let cursor=yearly?bounds.value.start.slice(0,4)+'-01-01':monthly?bounds.value.start.slice(0,7)+'-01':weekStart(bounds.value.start)
  while(cursor<=bounds.value.end){
    const next=yearly?String(Number(cursor.slice(0,4))+1).padStart(4,'0')+'-01-01':monthly?monthNext(cursor):addDays(cursor,7)
    const start=cursor<bounds.value.start?bounds.value.start:cursor
    const end=addDays(next,-1)>bounds.value.end?bounds.value.end:addDays(next,-1)
    result.push({start,end,label:yearly?cursor.slice(0,4)+'年':monthly?cursor.slice(0,7):shortDate(start)+' – '+shortDate(end),x:left(start),width:(daysBetween(start,end)+1)*dayWidth.value})
    cursor=next
  }
  return result
})

const todayVisible=computed(()=>!props.history&&!!businessDate.value&&businessDate.value>=bounds.value.start&&businessDate.value<=bounds.value.end)

const todayStyle=computed(()=>({left:(left(businessDate.value)+dayWidth.value/2)+'px'}))
function bar(node:NodeItem){
  if(!node.planStart||!node.planEnd)return undefined
  if(node.planEnd<bounds.value.start||node.planStart>bounds.value.end)return undefined
  const start=node.planStart<bounds.value.start?bounds.value.start:node.planStart
  const end=node.planEnd>bounds.value.end?bounds.value.end:node.planEnd
  const duration=(daysBetween(start,end)+1)*dayWidth.value
  const width=Math.max(6,duration-4)
  const x=Math.max(0,Math.min(plotWidth.value-width,left(start)+(duration-width)/2))
  return {left:x+'px',width:width+'px'}
}
function isWeekend(value:string){return [0,6].includes(new Date(dateValue(value)).getUTCDay())}
function caption(node:NodeItem) {
  const box=bar(node)
  if (!box) return ''
  const width=parseFloat(box.width)
  if(width >= (node.planStart===node.planEnd?50:117)) return ''
  return parseFloat(box.left)+width/2 < plotWidth.value/2 ? 'after' : 'before'
}
function barText(node:NodeItem){
  return node.planStart === node.planEnd ? shortDate(node.planEnd) : shortDate(node.planStart)+' – '+shortDate(node.planEnd)
}
// 仅有截止日时定位到当日中心，标签可让开边界，不虚构持续时间。
function marker(end:string){
  const day=left(end)+dayWidth.value/2
  const x=Math.max(0,Math.min(day-50,plotWidth.value-100))
  return{left:x+'px','--day-position':(day-x)+'px'}
}

function overdueLabel(node:NodeItem) {
  const days = businessDate.value && node.planEnd ? daysBetween(node.planEnd,businessDate.value) : 0
  return days>0 ? '延期 '+days+' 天' : '已延期'
}
function hint(node:NodeItem){
  const parts = [node.name, node.ownerName || '未分配', (node.planStart?node.planStart+' 至 ':'截止 ')+node.planEnd, NODE_STATUS_LABELS[node.status]]
  if (props.history && node.actualEnd) parts.push('实际交付 '+node.actualEnd)
  if (hasWorkItemRisk(node,'overdue')) parts.push(overdueLabel(node))
  if (hasWorkItemRisk(node,'blocked')) parts.push('受阻')
  parts.push(canPlan(node)?'改期':'查看任务')
  return parts.join(' · ')
}
function center(value:string) {
  if(scroll.value) scroll.value.scrollLeft = value ? Math.max(0,left(value)+dayWidth.value/2-viewport.value/2) : 0
}
async function locateToday() {
  if (!businessDate.value) return
  focusDate.value=''
  range.value='FOUR'
  await nextTick()
  center(businessDate.value)
}
// 定截止日后直接看到移动的任务。若新日期不在本月或近四周，解除范围限制。
const focusDate = ref('')
watch(()=>props.nodes,(nodes,previous)=>{
  if (props.history) return
  const before = new Map(previous.map(node=>[node.id,node.planEnd]))
  const changed = nodes.find(node=>node.planEnd && before.get(node.id)!==node.planEnd)
  focusDate.value = changed?.planEnd || ''
  if (!changed?.planEnd) return
  if (changed.planEnd<bounds.value.start || changed.planEnd>bounds.value.end) range.value='ALL'
})
// 缩放后优先显示今天或第一段有效排期。
watch([scroll,viewport,bounds,zoom,businessDate,focusDate],async()=>{
  await nextTick()
  const first=visibleNodes.value[0]
  const focus = todayVisible.value ? businessDate.value : first?.planStart || first?.planEnd || visibleGoals.value[0]?.targetDate || ''
  center(focusDate.value || focus)
},{immediate:true})
</script>

<template>
  <section class="schedule-grid-panel" :aria-label="history?'已交付任务的原排期':'任务排期图'">
    <div class="chart-tools">
      <strong>{{ dateCaption }}</strong>
      <div v-if="!history || dayCount>14" class="ranges">
        <el-select v-if="!history" v-model="range" :disabled="disabled" aria-label="排期范围" @change="focusDate=''">
          <el-option label="全部排期" value="ALL"/><el-option label="本月" value="MONTH"/><el-option label="近四周" value="FOUR"/>
        </el-select>
        <el-select v-if="!daily && dayCount<=730" v-model="zoom" :disabled="disabled" aria-label="时间线刻度">
          <el-option label="按周" value="WEEK"/><el-option label="按月" value="MONTH"/>
        </el-select>
        <el-button v-if="!history && businessDate" text type="primary" :disabled="disabled" @click="locateToday">今天</el-button>
      </div>
    </div>
    <div v-if="!visibleNodes.length && !visibleGoals.length" class="empty-period">
      这段时间没有排期 <el-button link type="primary" @click="range='ALL'">查看全部排期</el-button>
    </div>
    <div v-else ref="scroll" class="schedule-scroll" tabindex="0" aria-label="项目排期，可横向滚动">
      <div class="schedule-grid" :style="{'--plot-width':plotWidth+'px','--day-width':dayWidth+'px'}">
        <div class="schedule-line schedule-header">
          <div class="schedule-fixed schedule-column-head">任务 <span v-if="!history && visibleNodes.length">{{visibleNodes.length}} 项</span></div>
          <div class="schedule-track">
            <div
              v-for="period in periods" :key="period.start" class="schedule-period"
              :class="{today:daily && period.start===businessDate && todayVisible, weekend:daily && isWeekend(period.start)}"
              :style="{left:period.x+'px',width:period.width+'px'}">
              <strong v-if="daily">{{period.start===businessDate && todayVisible?'今天':weekday(period.start)}}</strong>
              <span v-if="period.width>=54">{{period.label}}</span>
            </div>
            <div v-if="!daily && todayVisible" class="today-line" :style="todayStyle"><span>今天 {{shortDate(businessDate)}}</span></div>
          </div>
        </div>
        <div v-for="goal in visibleGoals" :key="'goal'+goal.id" class="schedule-line schedule-goals">
          <div class="schedule-fixed">
            <RouterLink :to="'/projects/'+goal.projectId+'/settings?tab=targets'">{{goal.name}}</RouterLink>
            <small>阶段目标<template v-if="goal.progress!=null"> · {{goal.progress}}%</template></small>
          </div>
          <div class="schedule-track">
            <div v-if="todayVisible" class="today-line" :style="todayStyle"/>
            <RouterLink class="deadline-marker goal" :to="'/projects/'+goal.projectId+'/settings?tab=targets'" :style="marker(goal.targetDate)">{{shortDate(goal.targetDate)}}</RouterLink>
          </div>
        </div>
        <div v-for="node in visibleNodes" :key="node.id" class="schedule-line schedule-work-item">
          <div class="schedule-fixed schedule-node-label">
            <div>
              <RouterLink :to="'/nodes/'+node.id">{{node.name}}</RouterLink>
              <small>
                {{node.ownerName || '未分配'}}
                <template v-if="!history"> · {{NODE_STATUS_LABELS[node.status]}}</template>
                <span v-if="hasWorkItemRisk(node,'overdue')" class="danger">{{overdueLabel(node)}}</span>
                <span v-if="hasWorkItemRisk(node,'near')" class="warning">即将到期</span>
                <span v-if="hasWorkItemRisk(node,'blocked')" class="purple">受阻</span>
              </small>
            </div>
            <TaskPlan
              v-if="canPlan(node)" :ref="el=>{ if(el) dates.set(node.id,el as InstanceType<typeof TaskPlan>); else dates.delete(node.id) }"
              field="date" date-action :node="node" :members="members" :disabled="disabled" @busy="emit('busy',$event)" @changed="emit('changed')"/>
          </div>
          <div class="schedule-track">
            <div v-if="todayVisible" class="today-line" :style="todayStyle"/>
            <el-tooltip v-if="node.planStart" :content="hint(node)" placement="top">
              <button class="date-bar" :class="[node.status,{overdue:hasWorkItemRisk(node,'overdue')}]" :style="bar(node)" :aria-label="hint(node)" :disabled="disabled" @click="editDate(node)">
                <span :class="caption(node)">{{barText(node)}}</span>
              </button>
            </el-tooltip>
            <button v-else-if="node.planEnd" class="deadline-marker" :class="{overdue:hasWorkItemRisk(node,'overdue')}" :style="marker(node.planEnd)" :aria-label="hint(node)" :disabled="disabled" @click="editDate(node)">截止 {{ shortDate(node.planEnd) }}</button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.schedule-grid-panel{min-width:0}
.chart-tools,.ranges{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.chart-tools{justify-content:space-between;padding:12px 20px;color:var(--navy);font-size:16px}
.ranges .el-select{width:116px}
.empty-period{padding:25px 14px;text-align:center;color:var(--muted)}
.schedule-scroll{overflow:auto;border-top:1px solid var(--line);--fixed:clamp(310px,32vw,410px);max-height:max(230px,calc(100vh - 230px))}
.schedule-grid{width:calc(var(--fixed) + var(--plot-width))}
.schedule-line{display:grid;grid-template-columns:var(--fixed) var(--plot-width);min-height:64px}
.schedule-line+.schedule-line{border-top:1px solid #e8edf4}
.schedule-fixed{position:sticky;left:0;z-index:2;background:white;min-width:0;padding:11px 20px;border-right:1px solid var(--line);overflow-wrap:anywhere}
.schedule-fixed a{font-weight:550;font-size:15px;line-height:1.5}
.schedule-fixed a:hover{color:var(--blue)}
.schedule-fixed small{display:block;color:#566783;font-size:13px;margin-top:3px;line-height:1.5}
.schedule-fixed small span{display:inline-block;margin-left:8px}
.schedule-node-label{display:flex;align-items:center;justify-content:space-between;gap:6px 10px}
.schedule-node-label>div:first-child{min-width:0}
.schedule-node-label:has(.el-date-editor){flex-wrap:wrap}
.schedule-node-label :deep(.change-date){flex:none;font-size:13px}
.schedule-node-label :deep(.change-date svg){display:none}
.schedule-track{position:relative;min-width:0;background:linear-gradient(90deg,#edf0f6 1px,transparent 1px) 0 0/var(--day-width) 100%}
.schedule-header{position:sticky;top:0;z-index:5;background:#f7f9fc;min-height:56px}
.schedule-column-head{display:flex;align-items:center;gap:8px;color:#4a607e;font-size:14px;background:#f7f9fc;font-weight:600}
.schedule-column-head span{font-weight:400;font-size:13px}
.schedule-period{position:absolute;inset-block:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-left:1px solid var(--line);background:#f7f9fc;font-size:14px;font-weight:600;color:#384963;white-space:nowrap}
.schedule-period strong{font-weight:400;font-size:12px}
.schedule-period.weekend{background:#edf1f7;color:#5b6b84}
.schedule-period.today{color:var(--blue);background:#e7efff}
.schedule-work-item:hover,.schedule-work-item:hover .schedule-fixed{background-color:#f7faff}
.date-bar{position:absolute;top:50%;transform:translateY(-50%);height:30px;min-width:0;cursor:pointer;font-weight:600;font-size:13px;white-space:nowrap;padding:0;border:0;border-radius:6px;color:#425672;background:#e1e8f3;box-shadow:inset 3px 0 #8293af;font-variant-numeric:tabular-nums}
.date-bar.IN_PROGRESS{background:#dce9ff;color:#164aaf;box-shadow:inset 3px 0 #3573e5}
.date-bar.DONE{background:#dbf3ec;color:#11634e;box-shadow:inset 3px 0 #209275}
.date-bar.overdue{background:#ffe3e5;color:#ae2638;box-shadow:inset 3px 0 #de4c5b}
.date-bar:hover{outline:2px solid currentColor}
.date-bar span{pointer-events:auto}
.date-bar .before,.date-bar .after{position:absolute;top:50%;transform:translateY(-50%);background:white;color:var(--navy);padding:4px}
.date-bar .before{right:100%}.date-bar .after{left:100%}
.today-line{position:absolute;inset-block:0;border-left:2px solid #6594ff;pointer-events:none}
.today-line span{position:absolute;top:0;transform:translateX(-50%);background:var(--blue);color:white;font-size:12px;padding:1px 6px;white-space:nowrap;border-radius:4px}

.schedule-goals .schedule-fixed a,.deadline-marker.goal{color:#6448a3}
.deadline-marker{position:absolute;top:50%;transform:translateY(-50%);min-height:44px;width:100px;display:grid;place-items:center;padding:8px 0 0;border:0;cursor:pointer;font-size:13px;color:var(--blue);font-weight:600;background:transparent}
.deadline-marker::before{content:"";position:absolute;top:2px;left:var(--day-position);width:10px;height:10px;background:currentColor;transform:translateX(-50%) rotate(45deg);border-radius:2px}
.deadline-marker.overdue{color:var(--danger)}
.deadline-marker:hover{text-decoration:underline}
@media(max-width:760px){
  .schedule-scroll{--fixed:clamp(144px,41vw,220px);max-height:72vh}
  .schedule-fixed{padding:9px 10px}
  .schedule-fixed a{font-size:14px}
  .schedule-node-label{flex-direction:column;align-items:stretch;gap:0}
  .schedule-node-label :deep(.change-date){align-self:flex-start;padding:0}
  .chart-tools{padding:10px 12px}
  .ranges{gap:4px}
  .ranges .el-select{width:98px}
  .ranges :deep(.el-select__wrapper),.ranges .el-button{min-height:44px;padding:0 8px}
}
</style>
