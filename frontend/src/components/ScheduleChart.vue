<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { NodeItem, Timeline, User } from '../api/types'
import { useAuthStore } from '../stores/auth'
import { addDays, dateValue, daysBetween, shortDate, weekStart, weekday } from '../utils/date'
import { NODE_STATUS_LABELS, hasWorkItemRisk, workItemCounts } from '../utils/workItem'
import { canManageNode, isNodeClosed } from '../utils/permissions'
import TaskPlan from './TaskPlan.vue'

const props = defineProps<{ project: Timeline; members: User[]; businessDate: string; disabled: boolean }>()
const emit = defineEmits<{ changed: []; busy: [value:boolean] }>()
const auth = useAuthStore()
const router = useRouter()
const project = computed(() => props.project)
const businessDate = computed(() => props.businessDate)
const members = computed(() => props.members)
const range=ref('ALL')
const zoom=ref('WEEK')
const scroll=ref<HTMLElement>()
const dates = new Map<number, { open: () => void }>()
function editDate(node:NodeItem){
  if(canManageNode(auth.user,members.value,node)&&!isNodeClosed(node))dates.get(node.id)?.open()
  else void router.push('/nodes/'+node.id)
}

const nodes=computed(()=>[...(project.value?.modules.flatMap(module=>module.nodes||[])||[]),...(project.value?.projectWorkItems||[])])
const groups=computed(()=>[
  ...(project.value?.modules.map(module=>({id:module.id,name:module.name,owner:module.ownerName,nodes:module.nodes||[]}))||[]),
  ...(project.value?.projectWorkItems?.length?[{id:0,name:'未分组任务',owner:'跨模块事项',nodes:project.value.projectWorkItems}]:[])
].filter(group => group.nodes.length))
function groupBehind(items:NodeItem[]){return items.filter(node=>hasWorkItemRisk(node,'overdue')).length}
function monthNext(value:string){const dt=new Date(dateValue(value.slice(0,7)+'-01'));dt.setUTCMonth(dt.getUTCMonth()+1);return dt.toISOString().slice(0,10)}
const bounds=computed(()=>{
  const today=businessDate.value
  if(range.value==='MONTH'&&today){const start=today.slice(0,7)+'-01';return{start,end:addDays(monthNext(start),-1)}}
  if(range.value==='FOUR'&&today){const start=weekStart(addDays(today,-7));return{start,end:addDays(start,27)}}
  const values=[...nodes.value.flatMap(node=>[node.planStart,node.planEnd]),...(project.value?.stageTargets.map(target=>target.targetDate)||[])].filter((value):value is string=>!!value&&Number.isFinite(dateValue(value))).sort()
  const first=values[0]||project.value?.planStart||today
  const last=values.at(-1)||first
  return{start:weekStart(first),end:addDays(weekStart(last),6)}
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
const visibleGoals=computed(()=>(project.value?.stageTargets||[]).filter(target=>target.targetDate>=bounds.value.start&&target.targetDate<=bounds.value.end))
const todayVisible=computed(()=>!!businessDate.value&&businessDate.value>=bounds.value.start&&businessDate.value<=bounds.value.end)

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
function scheduleText(node:NodeItem){
  if(!node.planEnd&&node.status==='DONE')return '原计划未记录'+(node.actualEnd?' · 实际交付 '+node.actualEnd:'')
  if(!node.planEnd&&node.status==='CANCELLED')return '计划未记录'
  if(!node.planEnd)return node.planStart?'待排期 · 计划开始 '+node.planStart:'待排期'
  if(!node.planStart)return '计划完成 '+node.planEnd+' · 开始日期未定'
  return shortDate(node.planStart)+' – '+shortDate(node.planEnd)+' · 范围外'
}
function overdueLabel(node:NodeItem){return businessDate.value&&node.planEnd?'延期 '+daysBetween(node.planEnd,businessDate.value)+' 天':'延期'}
function hint(node:NodeItem){return node.name+' · '+(node.ownerName||'未分配')+' · '+(node.planStart?node.planStart+' 至 ':'截止 ')+node.planEnd+' · '+NODE_STATUS_LABELS[node.status]+(hasWorkItemRisk(node, 'overdue')?' · 已延期':'')+(hasWorkItemRisk(node, 'blocked')?' · 受阻':'')}
async function locateToday(){
  if(!businessDate.value)return
  range.value='FOUR'
  await nextTick()
  scroll.value?.scrollTo({left:Math.max(0,left(businessDate.value)+dayWidth.value/2-viewport.value/2),behavior:'smooth'})
}
// 让首屏落在今天或第一项有排期的任务，避免只看见空白日期格。
watch([scroll,viewport,range,zoom,businessDate],async()=>{
  await nextTick()
  if(!scroll.value || !viewport.value) return
  const first = nodes.value.map(node=>node.planEnd).filter((value):value is string =>
    !!value && value>=bounds.value.start && value<=bounds.value.end).sort()[0]
  const focus = todayVisible.value ? businessDate.value : first
  scroll.value.scrollLeft=focus ? Math.max(0,left(focus)+dayWidth.value/2-viewport.value/2) : 0
},{immediate:true})

</script>
<template>
  <section class="surface schedule-surface" aria-label="任务排期图">
    <div class="chart-tools">
      <el-select v-model="range" aria-label="排期范围">
        <el-option label="全部排期" value="ALL"/><el-option label="本月" value="MONTH"/><el-option label="近四周" value="FOUR"/>
      </el-select>
      <el-select v-if="!daily && dayCount<=730" v-model="zoom" aria-label="时间线刻度">
        <el-option label="按周" value="WEEK"/><el-option label="按月" value="MONTH"/>
      </el-select>
      <el-button :disabled="!businessDate" @click="locateToday">定位今天</el-button>
      <span v-if="dayCount>730">跨度超过两年，按年显示</span>
    </div>
    <div v-if="bounds.start" ref="scroll" class="schedule-scroll" tabindex="0" aria-label="项目排期，可横向滚动">
      <div class="schedule-grid" :style="{'--plot-width':plotWidth+'px','--day-width':dayWidth+'px'}">
        <div class="schedule-line schedule-header">
          <div class="schedule-fixed schedule-column-head"><strong>任务与负责人</strong><span>截止日</span></div>
          <div class="schedule-track">
            <div
              v-for="period in periods" :key="period.start" class="schedule-period"
              :class="{today:daily && period.start===businessDate, weekend:daily && isWeekend(period.start)}"
              :style="{left:period.x+'px',width:period.width+'px'}">
              <strong v-if="daily">{{period.start===businessDate?'今天':weekday(period.start)}}</strong>
              <span v-if="period.width>=54">{{period.label}}</span>
            </div>
            <div v-if="!daily && todayVisible" class="today-line" :style="todayStyle"><span>今天 {{shortDate(businessDate)}}</span></div>
          </div>
        </div>
        <div v-if="visibleGoals.length" class="schedule-line schedule-goals" :style="{height:visibleGoals.length*36+16+'px'}">
          <div class="schedule-fixed">阶段目标</div>
          <div class="schedule-track">
            <div v-if="todayVisible" class="today-line" :style="todayStyle"/>
            <div v-for="(goal,index) in visibleGoals" :key="goal.id" class="goal-marker" :style="{left:left(goal.targetDate)+dayWidth/2+'px',top:index*36+14+'px'}">
              <span aria-hidden="true">◆</span>
              <RouterLink :title="goal.name" :class="{before:left(goal.targetDate)>plotWidth/2}" :to="'/projects/'+project.id+'/settings?tab=targets'">{{goal.name}} · {{shortDate(goal.targetDate)}}<template v-if="goal.progress!=null"> · {{goal.progress}}%</template></RouterLink>
            </div>
          </div>
        </div>
        <template v-for="group in groups" :key="group.id">
          <div class="schedule-group">
            <div class="schedule-fixed">
              <RouterLink v-if="group.id" :to="'/projects/'+project.id+'/modules/'+group.id">{{group.name}}</RouterLink><strong v-else>{{group.name}}</strong>
              <small>已交付 {{workItemCounts(group.nodes).done}}/{{workItemCounts(group.nodes).total}}<span v-if="groupBehind(group.nodes)" class="danger"> · 延期 {{groupBehind(group.nodes)}}</span></small>
            </div>
          </div>
          <div v-for="node in group.nodes" :key="node.id" class="schedule-line schedule-work-item">
            <div class="schedule-fixed schedule-node-label">
              <RouterLink :to="'/nodes/'+node.id">
                <strong>{{ node.name }}</strong>
                <small>{{ node.ownerName || '未分配' }} · {{ NODE_STATUS_LABELS[node.status] }}</small>
                <small v-if="hasWorkItemRisk(node,'overdue') || hasWorkItemRisk(node,'near') || hasWorkItemRisk(node,'blocked')" class="risk-labels">
                  <span v-if="hasWorkItemRisk(node,'overdue')" class="danger">{{overdueLabel(node)}}</span>
                  <span v-if="hasWorkItemRisk(node,'near')" class="warning">即将到期</span>
                  <span v-if="hasWorkItemRisk(node,'blocked')" class="purple">受阻</span>
                </small>
                <small v-if="node.deliverableTotal">资料 {{node.deliverableProvided||0}}/{{node.deliverableTotal}}</small>
              </RouterLink>
              <span v-if="isNodeClosed(node)" class="closed-date">{{ node.planEnd || '未设截止日' }}</span>
              <TaskPlan v-else :ref="el=>{ if(el) dates.set(node.id,el as InstanceType<typeof TaskPlan>); else dates.delete(node.id) }" :node="node" :members="members" field="date" :disabled="disabled" @busy="emit('busy',$event)" @changed="emit('changed')" />
            </div>
            <div class="schedule-track">
              <div v-if="todayVisible" class="today-line" :style="todayStyle"/>
              <el-tooltip v-if="bar(node)" :content="hint(node)" placement="top">
                <button class="date-bar" :class="[node.status,{overdue:hasWorkItemRisk(node,'overdue')}]" :style="bar(node)" :aria-label="hint(node)" :disabled="disabled" @click="editDate(node)">
                  <span :class="caption(node)">{{barText(node)}}</span>
                </button>
              </el-tooltip>
              <button v-else-if="node.planEnd && !node.planStart && node.planEnd>=bounds.start && node.planEnd<=bounds.end" class="deadline-marker" :class="{overdue:hasWorkItemRisk(node,'overdue')}" :style="marker(node.planEnd)" :aria-label="hint(node)" :disabled="disabled" @click="editDate(node)">截止 {{ shortDate(node.planEnd) }}</button>
              <button v-else class="outside-range" :disabled="disabled" @click="editDate(node)">{{scheduleText(node)}}</button>
            </div>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.schedule-surface{padding:0;overflow:hidden}
.chart-tools{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:14px 16px;color:var(--muted);font-size:13px}
.chart-tools .el-select{width:115px}
.schedule-scroll{overflow:auto;max-height:70vh;border-top:1px solid var(--line);--fixed:340px}
.schedule-grid{width:calc(var(--fixed) + var(--plot-width))}
.schedule-line{display:grid;grid-template-columns:var(--fixed) var(--plot-width);min-height:70px;border-bottom:1px solid var(--line)}
.schedule-fixed{position:sticky;left:0;z-index:2;background:#fff;min-width:0;padding:12px 16px;border-right:1px solid var(--line);overflow-wrap:anywhere}
.schedule-fixed small{display:block;color:#52617b;font-size:13px;margin-top:4px}
.schedule-node-label,.schedule-column-head{display:grid;grid-template-columns:minmax(0,1fr) 130px;gap:10px;align-items:center;font-size:14px}
.schedule-node-label a:hover,.schedule-group a:hover{color:var(--blue)}
.closed-date{font-size:13px;color:var(--muted)}
.schedule-track{position:relative;min-width:0;background:linear-gradient(90deg,#e9edf5 1px,transparent 1px) 0 0/var(--day-width) 100%}
.schedule-header{position:sticky;top:0;z-index:5;background:#f7f9fd;min-height:58px}
.schedule-header .schedule-fixed{background:#f7f9fd}
.schedule-period{position:absolute;inset-block:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border-left:1px solid var(--line);background:#f7f9fd;font-size:13px;color:#41526d;white-space:nowrap}
.schedule-period.weekend{background:#edf1f8}
.schedule-period.today{color:var(--blue);background:#e7efff}
.schedule-group,.schedule-group .schedule-fixed{background:#eff4fb}
.schedule-group .schedule-fixed{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;width:var(--fixed);padding:9px 16px;gap:4px;font-size:14px;font-weight:600}
.schedule-group small{margin:0;font-weight:400}
.schedule-work-item:hover,.schedule-work-item:hover .schedule-fixed{background-color:#f8fbff}
.date-bar{position:absolute;top:50%;transform:translateY(-50%);height:32px;min-width:0;cursor:pointer;font-weight:600;font-size:13px;white-space:nowrap;padding:0;border:0;border-radius:6px;color:white;background:#60718e}
.date-bar.IN_PROGRESS{background:#2862d8}
.date-bar.DONE{background:#16805e}
.date-bar.CANCELLED{background:#717b8d}
.date-bar.overdue{background:#ca394a}
.date-bar:hover{box-shadow:0 0 0 3px #bdcff9}
.date-bar span{pointer-events:auto}
.date-bar .before,.date-bar .after{position:absolute;top:50%;transform:translateY(-50%);background:white;color:var(--navy);padding:4px}
.date-bar .before{right:100%}.date-bar .after{left:100%}
.today-line{position:absolute;inset-block:0;border-left:2px solid #6594ff;pointer-events:none}
.today-line span{position:absolute;top:0;transform:translateX(-50%);background:var(--blue);color:white;font-size:12px;padding:1px 6px;white-space:nowrap;border-radius:4px}
.schedule-goals .schedule-fixed{display:flex;align-items:center;font-size:14px;font-weight:600}
.goal-marker{position:absolute;color:var(--blue);font-size:13px}
.goal-marker span{position:absolute;transform:translateX(-50%)}
.goal-marker a{white-space:nowrap;margin-left:12px;display:block;max-width:min(280px,calc(var(--plot-width) / 2 - 20px));overflow:hidden;text-overflow:ellipsis}
.goal-marker a.before{margin-left:0;transform:translateX(calc(-100% - 12px))}
.risk-labels span+span{margin-left:6px}
.deadline-marker,.outside-range{position:absolute;top:50%;transform:translateY(-50%);min-height:44px;border:0;cursor:pointer;font-size:13px;background:transparent}
.deadline-marker{width:100px;color:var(--blue);font-weight:600}
.deadline-marker::before{content:"";position:absolute;top:-1px;left:var(--day-position);width:9px;height:9px;background:currentColor;transform:translateX(-50%) rotate(45deg)}
.deadline-marker.overdue{color:var(--danger)}
.deadline-marker:hover,.outside-range:hover{text-decoration:underline}
.outside-range{left:14px;color:var(--muted)}
@media(max-width:740px){
  .schedule-scroll{--fixed:160px}
  .schedule-fixed,.schedule-group .schedule-fixed{padding:10px}
  .schedule-node-label,.schedule-column-head{grid-template-columns:1fr;gap:6px}
  .schedule-column-head span{display:none}
  .chart-tools{padding:10px;gap:6px}
  .chart-tools .el-select{width:104px}
  .chart-tools :deep(.el-select__wrapper),.chart-tools .el-button{min-height:44px}
}
</style>
