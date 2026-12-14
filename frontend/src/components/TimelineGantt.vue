<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { User } from '../api/types'
import { useAuthStore } from '../stores/auth'
import { daysBetween, shortDate, weekday } from '../utils/date'
import { ganttData, ganttScale, type GanttItem, type TimelineTask } from '../utils/gantt'
import { canManageNode, isNodeClosed } from '../utils/permissions'
import { hasWorkItemRisk, NODE_STATUS_LABELS } from '../utils/workItem'
import TaskPlan from './TaskPlan.vue'

const props=defineProps<{
  items:GanttItem[]
  businessDate:string
  members:User[]
  projectId:number
  disabled:boolean
}>()
const emit=defineEmits<{busy:[value:boolean];changed:[id:number]}>()
const auth=useAuthStore()
const data=computed(()=>ganttData(props.items,props.businessDate))
const viewport=ref<HTMLElement>()
const width=ref(1000)
const zoom=ref(1)
const scrollLeft=ref(0)
watch(viewport,(el,_,cleanup)=>{
  if (!el) return
  const measure=()=>{ if (el.clientWidth) width.value=el.clientWidth }
  const observer=new ResizeObserver(measure)
  measure()
  observer.observe(el)
  cleanup(()=>observer.disconnect())
},{flush:'post'})

const stacked=computed(()=>width.value<700)
const fixedWidth=computed(()=>stacked.value?0:Math.round(Math.max(350,Math.min(width.value*.4,480))))
const available=computed(()=>width.value-fixedWidth.value)
const canvas=computed(()=>available.value*zoom.value)
const scale=computed(()=>data.value.first
  ? ganttScale(data.value.first,data.value.last,props.businessDate,canvas.value)
  : undefined)
const maxZoom=computed(()=>{
  const count=scale.value?.count || 0
  return Math.min(32,Math.max(1,Math.ceil(count*68/available.value)))
})
const allRows=computed(()=>[...data.value.open,...data.value.history])
const keys=computed(()=>new Set(allRows.value.flatMap(row=>row.marks.map(mark=>mark.kind))))
const axisDates=computed(()=>{
  const {first,last}=data.value
  const start=first.replaceAll('-','/')
  if (first===last) return start
  return start+' – '+(first.slice(0,4)===last.slice(0,4)?shortDate(last):last.replaceAll('-','/'))
})
const layout=computed(()=>({
  '--fixed':fixedWidth.value+'px',
  '--viewport':width.value+'px',
  '--canvas':canvas.value+'px',
  '--unit':100/(scale.value?.count || 1)+'%',
  ...scale.value?.grid
}))

function pan(direction:number) {
  viewport.value?.scrollBy({left:direction*available.value*.8})
}
async function resize(next:number) {
  const container=viewport.value
  if (!container) return
  const focus=scale.value && data.value.focus ? scale.value.position(data.value.focus,0.5)/100 : null
  const offset=container.scrollLeft
  const midpoint=focus!=null && focus*canvas.value>=offset && focus*canvas.value<=offset+available.value
    ? focus
    : (offset+available.value/2)/canvas.value
  zoom.value=Math.min(maxZoom.value,Math.max(1,next))
  await nextTick()
  container.scrollLeft=zoom.value===1?0:midpoint*canvas.value-available.value/2
}
watch([()=>data.value.first,()=>data.value.last],()=>{ void resize(1) })
watch(maxZoom,max=>{ if (zoom.value>max) void resize(max) })
function changed(id:number) {
  void resize(1)
  emit('changed',id)
}

function displayDate(date:string) {
  const {first,last}=data.value
  return first.slice(0,4)!==last.slice(0,4) ? date.replaceAll('-','/') : shortDate(date)
}
function planDates(node:TimelineTask) {
  const {planStart:start,planEnd:end}=node
  if (!end) return ''
  if (!start) return displayDate(end)+' 截止'
  return start===end?displayDate(end):displayDate(start)+' – '+displayDate(end)
}
function eventLabel(row:typeof allRows.value[number]) {
  if (row.goal) return '阶段目标'
  const node=row.node
  if (node.status==='DONE') return node.actualEnd?displayDate(node.actualEnd)+' 交付':'交付日未记录'
  if (row.late) {
    const lateDays=props.businessDate && node.planEnd ? daysBetween(node.planEnd,props.businessDate) : 0
    return lateDays>0?'延期 '+lateDays+' 天':'已延期'
  }
  const date=row.startsNext?node.planStart:node.planEnd
  if (date && props.businessDate) {
    const offset=daysBetween(props.businessDate,date)
    const when=offset===0?'今天':offset===1?'明天':''
    if (when && row.startsNext && !node.planEnd) return when+' '+displayDate(date)+' 开始'
    if (when) return when+(row.startsNext?'开始':'截止')
  }
  if (row.startsNext && node.planStart) return displayDate(node.planStart)+' 开始'
  if (node.status==='IN_PROGRESS' && node.actualStart) return displayDate(node.actualStart)+' 已开工'
  return ''
}
function canPlan(node:TimelineTask) {
  return !isNodeClosed(node) && canManageNode(auth.user,props.members,node)
}
function labelDate(node:TimelineTask) {
  const date=node.planEnd || node.planStart
  return date ? date+' '+weekday(date) : ''
}
</script>

<template>
  <section v-if="allRows.length" class="surface gantt" :class="{stacked,undated:!scale}" :style="layout" :aria-label="scale?'项目甘特图':'待安排'">
    <header class="chart-tools">
      <h2>{{scale?'甘特图':'待安排'}} <small v-if="scale">{{axisDates}}</small></h2>
      <div v-if="scale" class="keys">
        <span v-if="keys.has('plan') || keys.has('start') || keys.has('deadline')"><i class="planned"/>计划</span>
        <span v-if="keys.has('running')"><i class="started"/>开工至今</span>
        <span v-if="keys.has('opened')"><i class="opened-key"/>实际开工</span>
        <span v-if="keys.has('delivery')"><i class="delivered">✓</i>实际交付</span>
        <span v-if="keys.has('milestone')"><i class="goal-key"/>目标</span>
      </div>
      <div v-if="scale && maxZoom>1" class="zoom" role="group" aria-label="缩放时间轴">
        <template v-if="zoom>1 && !stacked">
          <button :disabled="scrollLeft<1" aria-label="往前查看" @click="pan(-1)">‹</button>
          <button :disabled="scrollLeft+available>=canvas-1" aria-label="往后查看" @click="pan(1)">›</button>
        </template>
        <button :disabled="zoom===1" aria-label="缩小时间轴" @click="resize(zoom/2)">−</button>
        <button :disabled="zoom===1" @click="resize(1)">全程</button>
        <button :disabled="zoom>=maxZoom" aria-label="放大时间轴" @click="resize(zoom*2)">＋</button>
      </div>
    </header>
    <div ref="viewport" class="gantt-scroll" :class="{daily:scale?.daily}" :tabindex="zoom>1 ? 0 : undefined" @scroll.passive="scrollLeft=viewport?.scrollLeft || 0">
      <div v-if="scale" class="gantt-row gantt-head">
        <div v-if="!stacked" class="fixed">
          <span>任务 / 负责人</span>
          <span>计划日期</span>
        </div>
        <div class="ruler">
          <div
            v-for="tick in scale.ticks" :key="tick.date" class="tick" :class="{weekend:tick.weekend,today:tick.isToday,daily:scale.daily}"
            :style="{'--x':tick.left+'%'}">
            <time :datetime="tick.date" :title="tick.date">{{tick.label}}</time>
            <small v-if="tick.sub">{{tick.sub}}</small>
          </div>
          <span v-if="scale.todayX!=null && !scale.daily" class="tick today" :style="{'--x':scale.todayX+'%'}"><time :datetime="businessDate">{{shortDate(businessDate)}}</time><small>今天</small></span>
        </div>
      </div>
      <div v-for="row in allRows" :key="row.key" :data-task="row.node?.id" :class="[row.part,{late:row.late,goal:row.goal,'agenda-task':row.node && row.part!=='done'}]" class="gantt-row item">
        <div v-if="row.node" class="fixed">
          <div class="task-title">
            <RouterLink class="task-name" :aria-label="row.name" :to="'/nodes/'+row.node.id">{{row.node.name}}</RouterLink>
            <div class="task-info">
              <span v-if="row.part!=='done'" class="state" :class="row.node.status">{{NODE_STATUS_LABELS[row.node.status]}}</span>
              <span v-if="hasWorkItemRisk(row.node,'blocked')" class="purple">受阻</span>
              <span>{{row.node.ownerName || '未分配'}}</span>
              <RouterLink v-if="row.node.moduleId" :to="'/projects/'+projectId+'/modules/'+row.node.moduleId">{{row.node.moduleName}}</RouterLink>
              <span v-else-if="row.node.planNode">项目任务</span>
              <span v-if="row.node.deliverableTotal">资料 {{row.node.deliverableProvided || 0}}/{{row.node.deliverableTotal}}</span>
            </div>
          </div>
          <div class="dates">
            <span v-if="row.node.planStart && !row.node.planEnd && !row.startsNext">计划 {{displayDate(row.node.planStart)}} 开始</span>
            <div v-if="canPlan(row.node)" class="reschedule" :title="labelDate(row.node)">
              <TaskPlan :node="row.node.planNode || row.node" :members="members" field="date" date-action :disabled="disabled" @busy="emit('busy',$event)" @changed="changed(row.node.id)">
                {{planDates(row.node) || '定截止日'}}
              </TaskPlan>
            </div>
            <span v-else-if="row.node.planEnd || row.part!=='done'" :title="labelDate(row.node)">{{planDates(row.node) || '截止日未定'}}</span>
            <small v-if="eventLabel(row)" class="event">{{eventLabel(row)}}</small>
          </div>
        </div>
        <div v-else class="fixed">
          <div class="task-title">
            <RouterLink :to="'/projects/'+projectId+'/settings?tab=targets'" class="day-goal">{{row.goal.name}}</RouterLink>
            <div class="task-info">阶段目标 <span v-if="row.goal.progress!=null">{{row.goal.progress}}%</span></div>
          </div>
          <time class="dates" :datetime="row.goal.targetDate">{{displayDate(row.goal.targetDate)}}</time>
        </div>
        <div v-if="scale" class="lane" :class="{blank:!row.marks.length}">
          <span v-if="scale.todayX!=null" class="today-line" :style="{left:scale.todayX+'%'}"/>
          <el-tooltip v-if="row.marks.length" :persistent="false" :show-after="180" placement="top" :content="row.description">
            <RouterLink class="plot" :to="row.node?'/nodes/'+row.node.id:'/projects/'+projectId+'/settings?tab=targets'" :aria-label="row.name+'，'+row.description">
              <span v-for="mark in row.marks" :key="mark.kind" :class="['mark',mark.kind,{point:!mark.to}]" :style="scale.markStyle(mark)" :data-from="mark.from" :data-to="mark.to">
                <svg v-if="mark.kind==='delivery'" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.1 6.6 11 12.4 5"/></svg>
              </span>
            </RouterLink>
          </el-tooltip>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.gantt{padding:0;min-width:0;overflow:hidden;color:#1d3359;border-radius:12px;box-shadow:0 3px 12px #233d6606}
.chart-tools,.chart-tools h2,.keys,.keys span,.zoom,.task-info{display:flex;align-items:center}
.chart-tools{padding:14px 20px;gap:12px 24px;flex-wrap:wrap;justify-content:space-between}
.chart-tools h2{margin:0 auto 0 0;gap:14px;flex-wrap:wrap;font-size:18px}
.chart-tools small,.keys{font-size:13px;font-weight:400;color:#506480}
.keys{gap:16px;flex-wrap:wrap}
.keys span{gap:6px;white-space:nowrap}
.keys i{box-sizing:border-box;display:inline-grid;place-items:center;width:19px;border-radius:3px}
.keys .planned{height:11px;background:#e4ebf7;border:1px solid #a9bddc}
.keys .started{height:6px;background:#306be9}
.keys .opened-key,.mark.opened{width:10px;height:10px;border-radius:50%;background:#2964dc}
.keys .delivered{width:14px;height:14px;border-radius:50%;background:#128368;color:white;font:600 11px/14px system-ui}
.keys .goal-key{width:10px;height:10px;border-radius:2px;background:#7954c9;transform:rotate(45deg)}
.zoom{border:1px solid var(--line);border-radius:7px}
.zoom button{border:0;background:none;padding:0 10px;font:inherit;height:32px;min-width:34px;color:var(--blue);cursor:pointer}
.zoom button[aria-label]{font-size:17px}
.zoom button+button{border-left:1px solid var(--line)}
.zoom button:hover:enabled{background:#edf4ff}
.zoom button:disabled{cursor:default;color:#8998b0}
.zoom button:not([aria-label]):disabled{color:#475d7c}
.gantt-scroll{max-height:clamp(400px,67vh,920px);overflow:auto;position:relative;isolation:isolate;scroll-padding-top:60px;scrollbar-color:#bac8db transparent;scrollbar-width:thin}
.gantt-row{width:calc(var(--fixed) + var(--canvas));display:grid;grid-template-columns:var(--fixed) var(--canvas);align-items:stretch;--row:#fff;background:var(--row);border-top:1px solid #e6edf5;font-variant-numeric:tabular-nums}
.gantt-head{position:sticky;top:0;z-index:4;--row:#f6f8fc;color:#43597a;font-size:13px;box-shadow:0 1px var(--line);border-color:var(--line)}
.fixed{display:grid;grid-template-columns:minmax(0,1fr) 134px;align-items:center;gap:10px;background:var(--row);padding:9px 14px 9px 20px;position:sticky;left:0;z-index:2;border-right:1px solid var(--line);min-width:0}
.gantt-head .fixed span:last-child{text-align:right;padding-right:4px}
.ruler,.lane{position:relative;overflow:hidden}
.ruler{height:52px}
.tick,.today-line{position:absolute;inset-block:0}
.tick{left:var(--x);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:2px;transform:translateX(-50%);min-width:44px;white-space:nowrap}
.tick.daily{width:var(--unit);min-width:0;border-left:1px solid #e5ebf3}
.tick:not(.daily){left:clamp(24px,var(--x),calc(100% - 24px))}
.tick time{font-size:12px;font-weight:600}
.tick small{font-size:12px}
.weekend{background:#eef3fa}
.today{background:#e4eeff;color:#1755ca;font-weight:600}
.item{scroll-margin-block:8px;min-height:60px}
.item:hover,.item:focus-within{--row:#f6faff}
.item.done:first-child,.item:not(.done)+.done{border-top-color:#cfdae9}
.task-name,.day-goal{font-size:14px;line-height:1.45;font-weight:600;overflow-wrap:anywhere}
.task-name:hover,.task-info a:hover,.day-goal:hover{color:var(--blue);text-decoration:underline}
.task-info{flex-wrap:wrap;gap:2px 10px;margin-top:3px;font-size:12px;line-height:1.55;color:#586984}
.state{color:#526381}
.state.IN_PROGRESS{color:#1c59ce}
.dates{min-width:0;display:flex;flex-direction:column;align-items:flex-end;text-align:right;font-size:13px;color:#415777;line-height:1.5;gap:2px}
.reschedule{max-width:100%}
.reschedule :deep(.change-date){max-width:100%;font-size:13px;min-height:25px;justify-content:flex-end;padding:0 3px;line-height:1.5;gap:5px;font-variant-numeric:tabular-nums}
.reschedule :deep(.change-date svg){flex:none;width:14px;height:14px}
.reschedule:has(.el-date-editor){width:136px}
.dates .event{color:#3061aa;font-size:12px}
.late .event{color:#c03549;font-weight:600}
.done .event{color:#10775d}
.goal .day-goal,.goal .task-info,.goal .dates{color:#6444b2}
.lane{--grid:linear-gradient(to right,#e8eff7 1px,transparent 1px) var(--origin) 0/var(--spacing) 100%;background:var(--grid)}
.daily .lane{background:var(--grid),linear-gradient(to right,transparent 71.4286%,#e5ecf755 71.4286%) var(--monday) 0/var(--week) 100%}
.today-line{background:#608ae5;width:1.5px}
.plot{position:absolute;inset:0}
.plot:focus-visible{outline:2px solid #2469e8;outline-offset:-2px}
.mark{display:block;box-sizing:border-box;position:absolute;top:50%;transform:translateY(-50%);border-radius:5px;min-width:3px}
.mark.point{transform:translate(-50%,-50%)}
.plan{background:#e1eafb;border:1px solid #adc5e8;height:24px}
.late .plan{background:#ffe4e7;border-color:#ef9eaa}
.done .plan{background:#e5edf6;border-color:#b9cce0}
.start,.deadline{width:5px;background:#54749f;height:23px}
.late .deadline{background:#d8475e}
.running,.actual{background:#326fea;height:8px;border-radius:6px}
.running::after{content:"";width:10px;height:10px;position:absolute;top:50%;right:0;transform:translate(50%,-50%);background:#2964dc;border-radius:50%;box-shadow:0 0 0 2px white}
.actual,.delivery{background:#15866c}
.actual{min-width:7px}
.running{min-width:0}
.tick:not(.daily).today{border-radius:5px}
.actual.point{width:9px;height:9px;border-radius:50%}
.delivery{width:17px;height:17px;border-radius:50%;box-shadow:0 0 0 2px white}
.delivery svg{stroke:white;stroke-linecap:round;stroke-linejoin:round;fill:none;stroke-width:2.2}
.milestone.point{width:15px;height:15px;border-radius:3px;background:#7954c9;transform:translate(-50%,-50%) rotate(45deg)}
.undated .gantt-row{width:100%;display:block}
.undated .fixed{border-right:0}
.undated .reschedule :deep(.change-date){border:1px solid #d3def4;padding:0 9px;min-height:34px}
.stacked .chart-tools{padding:12px 12px;gap:8px}
.stacked .chart-tools h2{gap:2px 10px;font-size:17px;min-width:0}
.stacked .chart-tools small{font-size:12px}
.stacked .keys{gap:6px 10px;font-size:12px}
.stacked .zoom button{height:36px;min-width:32px;padding-inline:6px}
.stacked .gantt-row{display:block}
.stacked .fixed{width:var(--viewport);box-sizing:border-box;grid-template-columns:minmax(0,1fr) minmax(110px,33%);border-right:0;padding:10px 12px 6px}
.stacked .reschedule :deep(.change-date){min-height:36px;font-size:12px;padding:0;gap:3px}
.stacked .chart-tools h2 small{overflow-wrap:normal}
.stacked .dates{font-size:12px}
.stacked .fixed:has(.el-date-editor){grid-template-columns:minmax(0,1fr) 136px}
.stacked .fixed:has(.el-date-editor) .task-title{min-width:0}
.stacked .keys :is(.started,.planned){width:14px}.stacked .keys .goal-key{width:9px;height:9px}
.stacked .reschedule:has(.el-date-editor){max-width:calc(100% + 22px)}
.stacked .item{min-height:0}
.stacked .lane{height:36px}
.stacked .blank{display:none}
.stacked .plan{height:20px}
.stacked .task-info{gap:2px 6px}
.stacked .item:last-child{padding-bottom:4px}
@media(max-width:545px){
  .stacked .chart-tools h2{order:0}
  .stacked .chart-tools small{display:block;width:100%}
  .stacked .keys{order:2}
  .stacked .chart-tools:has(.zoom) h2{flex:1 1 100px}
}
</style>
