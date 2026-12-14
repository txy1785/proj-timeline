<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { User } from '../api/types'
import { useAuthStore } from '../stores/auth'
import { addDays, daysBetween, shortDate, weekday } from '../utils/date'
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
  let {first,last}=data.value
  if (scale.value && zoom.value>1) {
    const day=canvas.value/scale.value.count
    first=addDays(scale.value.start,Math.floor(scrollLeft.value/day))
    last=addDays(scale.value.start,Math.ceil((scrollLeft.value+available.value)/day)-1)
  }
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
  return first.slice(0,4)!==last.slice(0,4) || first.slice(0,4)!==date.slice(0,4) ? date.replaceAll('-','/') : shortDate(date)
}
function eventLabel(row:typeof allRows.value[number]) {
  if (row.goal) return '阶段目标'
  const node=row.node
  if (node.status==='DONE') return node.actualEnd?displayDate(node.actualEnd)+' 交付':'交付日未记录'
  if (row.late) return row.overdueDays?'逾期 '+row.overdueDays+' 天':'已逾期'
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
  const date=node.planEnd
  return date ? '修改截止日，当前为 '+date+' '+weekday(date) : '设置截止日'
}
</script>

<template>
  <section v-if="allRows.length" class="surface gantt" :class="{stacked,undated:!scale}" :style="layout" :aria-label="scale?'项目甘特图':'待安排'">
    <header class="chart-tools">
      <h2>{{scale?'甘特图':'待安排'}} <small v-if="scale">{{axisDates}}</small></h2>
      <div v-if="scale && maxZoom>1" class="zoom" role="group" aria-label="缩放时间轴">
        <template v-if="zoom>1 && !stacked">
          <button :disabled="scrollLeft<1" @click="pan(-1)">往前查看</button>
          <button :disabled="scrollLeft+available>=canvas-1" @click="pan(1)">往后查看</button>
        </template>
        <button v-if="zoom>1" @click="resize(1)">显示全部日期</button>
        <button v-if="zoom>1" @click="resize(zoom/2)">缩小时间轴</button>
        <button :disabled="zoom>=maxZoom" @click="resize(zoom*2)">放大时间轴</button>
      </div>
      <div v-if="scale" class="keys" aria-label="图例">
        <span v-if="keys.has('plan')"><i class="planned"/>计划工期</span>
        <span v-if="keys.has('start') || keys.has('deadline')"><i class="single-date"/>{{keys.has('start') && keys.has('deadline')?'仅有开始日或截止日':keys.has('start')?'仅有开始日':'仅有截止日'}}</span>
        <span v-if="keys.has('postponed')"><i class="extension"/>截止日推迟</span>
        <span v-if="keys.has('overdue')"><i class="overrun"/>逾期未交</span>
        <span v-if="keys.has('running')"><i class="started"/>实际开工至今</span>
        <span v-if="keys.has('opened')"><i class="opened-key"/>实际开工</span>
        <span v-if="keys.has('actual')"><i class="actual-key"/>实际工期</span>
        <span v-if="keys.has('delivery')"><i class="delivered">✓</i>实际交付</span>
        <span v-if="keys.has('milestone')"><i class="goal-key"/>阶段目标</span>
      </div>
    </header>
    <div ref="viewport" class="gantt-scroll" :class="{daily:scale?.daily}" :tabindex="zoom>1 ? 0 : undefined" @scroll.passive="scrollLeft=viewport?.scrollLeft || 0">
      <div v-if="scale" class="gantt-row gantt-head">
        <div v-if="!stacked" class="fixed">
          <span>任务 / 负责人</span>
          <span>计划开始与截止日</span>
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
              <span v-if="eventLabel(row)" class="event">{{eventLabel(row)}}</span>
              <span v-if="row.lateDelivery" class="delayed-delivery">{{row.lateDelivery}}</span>
              <span v-if="row.postponedDays && row.node.postponedFrom" class="shift">原截止日 {{displayDate(row.node.postponedFrom)}}，推迟 {{row.postponedDays}} 天</span>
              <span v-if="hasWorkItemRisk(row.node,'blocked')" class="purple">受阻</span>
              <span>{{row.node.ownerName || '未分配'}}</span>
              <RouterLink v-if="row.node.moduleId" :to="'/projects/'+projectId+'/modules/'+row.node.moduleId">{{row.node.moduleName}}</RouterLink>
              <span v-else-if="row.node.planNode">项目任务</span>
              <span v-if="row.node.deliverableTotal">资料 {{row.node.deliverableProvided || 0}}/{{row.node.deliverableTotal}}</span>
            </div>
          </div>
          <div class="dates">
            <span v-if="row.node.planStart">计划开始 {{displayDate(row.node.planStart)}}</span>
            <div v-if="canPlan(row.node)" class="reschedule" :title="labelDate(row.node)">
              <TaskPlan :node="row.node.planNode || row.node" :members="members" field="date" date-action :disabled="disabled" @busy="emit('busy',$event)" @changed="changed(row.node.id)">
                {{row.node.planEnd ? '截止日 '+displayDate(row.node.planEnd) : '定截止日'}}
              </TaskPlan>
            </div>
            <span v-else-if="row.node.planEnd">截止日 {{displayDate(row.node.planEnd)}}</span>
            <span v-else-if="row.part!=='done'">截止日未定</span>
          </div>
        </div>
        <div v-else class="fixed">
          <div class="task-title">
            <RouterLink :to="'/projects/'+projectId+'/settings?tab=targets'" class="day-goal">{{row.goal.name}}</RouterLink>
            <div class="task-info">阶段目标 <span v-if="row.goal.progress!=null">{{row.goal.progress}}%</span></div>
          </div>
          <time class="dates" :datetime="row.goal.targetDate">{{displayDate(row.goal.targetDate)}}</time>
        </div>
        <div v-if="scale" class="lane" :class="{blank:!row.marks.length,shifted:row.postponedDays,split:row.split}">
          <span v-if="scale.todayX!=null" class="today-line" :style="{left:scale.todayX+'%'}"/>
          <el-tooltip v-if="row.marks.length" :persistent="false" :show-after="180" placement="top" :content="row.description">
            <RouterLink class="plot" :to="row.node?'/nodes/'+row.node.id:'/projects/'+projectId+'/settings?tab=targets'" :aria-label="row.name+'，'+row.description">
              <span v-for="mark in row.marks" :key="mark.kind" :class="['mark',mark.kind,{point:!mark.to}]" :style="scale.markStyle(mark)" :data-from="mark.from" :data-to="mark.to">
                <svg v-if="mark.kind==='delivery'" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.1 6.6 11 12.4 5"/></svg>
                <span v-else-if="mark.kind==='overdue'" class="bar-label">逾期未交</span>
                <span v-else-if="mark.kind==='running'" class="bar-label">{{displayDate(mark.from)}} 开工至今</span>
                <span v-else-if="mark.kind==='plan' && mark.to" class="bar-label">计划 {{daysBetween(mark.from,mark.to)+1}} 天</span>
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
.chart-tools{padding:14px 20px;gap:10px 20px;flex-wrap:wrap;justify-content:space-between}
.chart-tools h2{margin:0 auto 0 0;gap:14px;flex-wrap:wrap;font-size:18px}
.chart-tools small,.keys{font-size:13px;font-weight:400;color:#506480}
.keys{order:1;gap:8px 16px;flex-wrap:wrap;flex:1 1 auto;justify-content:flex-end}
.keys span{gap:6px;white-space:nowrap}
.keys i{box-sizing:border-box;display:inline-grid;place-items:center;width:19px;border-radius:3px}
.keys .planned,.plan{background:#dfeafb;border:1px solid #93b1db;color:#31558a}
.keys .extension,.mark.postponed{height:4px;background:repeating-linear-gradient(to right,#d4770c 0 6px,transparent 6px 9px);border-radius:1px}
.keys .extension{width:22px}
.keys .overrun,.overdue{background:repeating-linear-gradient(120deg,#fff0f1 0 6px,#ffdce0 6px 9px);border:1px solid #ec8794;color:#a51e36}
.keys :is(.planned,.overrun){height:12px;width:22px}
.keys .single-date{width:5px;height:14px;background:#54749f}
.keys .started{height:5px;background:#326fea;position:relative}
.keys .started::after{content:'';position:absolute;right:-1px;top:-2px;border-radius:50%;width:9px;height:9px;background:#2964dc}
.keys .opened-key,.mark.opened{width:10px;height:10px;border-radius:50%;background:#2964dc}
.keys .actual-key{height:6px;background:#15866c}
.keys .delivered{width:14px;height:14px;border-radius:50%;background:#128368;color:white;font:600 11px/14px system-ui}
.keys .goal-key{width:10px;height:10px;border-radius:2px;background:#7954c9;transform:rotate(45deg)}
.chart-tools:has(.keys span:nth-child(6)) .keys{order:3;flex-basis:100%;justify-content:flex-start}
.zoom{margin-left:auto;border:1px solid #ccdaed;border-radius:7px;order:2;font-size:13px}
.zoom button{border:0;background:none;padding:0 10px;font:inherit;height:32px;min-width:34px;color:var(--blue);cursor:pointer}
.zoom button+button{border-left:1px solid var(--line)}
.zoom button:hover:enabled{background:#edf4ff}
.zoom button:disabled{cursor:default;color:#8998b0}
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
.item{scroll-margin-block:8px;min-height:68px}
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
.event{color:#285db5}
.late .event,.shift,.delayed-delivery{display:inline-block;border-radius:4px;padding:1px 6px;font-weight:600}
.late .event{color:#b01d37;background:#ffeaed}
.shift{color:#904e03;background:#fff1d6;border:1px dashed #d99030}
.delayed-delivery{color:#854909;background:#fff3dc}
.done .event{color:#10775d}
.goal .day-goal,.goal .task-info,.goal .dates{color:#6444b2}
.lane{--plan-y:50%;--actual-y:50%;--grid:linear-gradient(to right,#e8eff7 1px,transparent 1px) var(--origin) 0/var(--spacing) 100%;background:var(--grid)}
.daily .lane{background:var(--grid),linear-gradient(to right,transparent 71.4286%,#e5ecf755 71.4286%) var(--monday) 0/var(--week) 100%}
.today-line{background:#608ae5;width:1.5px}
.plot{position:absolute;inset:0}
.plot:focus-visible{outline:2px solid #2469e8;outline-offset:-2px}
.mark{display:block;box-sizing:border-box;position:absolute;top:var(--plan-y);transform:translateY(-50%);border-radius:5px;min-width:3px}
.mark.point{transform:translate(-50%,-50%)}
.split{--plan-y:31%;--actual-y:74%}
.split .mark:is(.running,.actual,.opened,.delivery){top:var(--actual-y)}
/* 整段计划往后移时，推迟区间也不能盖住新计划或单独的截止点。 */
.lane.shifted{--plan-y:59%;min-height:48px}
.lane.shifted.split{--plan-y:42%;--actual-y:79%;min-height:70px}
.mark.postponed{top:calc(var(--plan-y) - 18px)}
.mark:is(.plan,.overdue,.running){container-type:inline-size}
.mark:is(.plan,.overdue){height:22px}
.bar-label{display:none;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:12px;font-weight:600;line-height:18px;white-space:nowrap;pointer-events:none}
@container (min-width:88px){.bar-label{display:block}}
@container (max-width:140px){.running .bar-label{display:none}}
.running .bar-label{color:#1c56c3;background:var(--row);padding:0 7px;border-radius:4px}
.overdue .bar-label{background:#fff0f1;padding:0 6px;border-radius:4px}
.start,.deadline{width:5px;background:#54749f;height:23px;z-index:1}
.running,.actual{background:#326fea;height:6px;border-radius:6px}
.running::after{content:"";width:10px;height:10px;position:absolute;top:50%;right:0;transform:translate(50%,-50%);background:#2964dc;border-radius:50%;box-shadow:0 0 0 2px white}
.actual,.delivery{background:#15866c}
.actual{min-width:7px}
.running{min-width:0}
.tick:not(.daily).today{border-radius:5px}
.delivery{width:17px;height:17px;border-radius:50%;box-shadow:0 0 0 2px white}
.delivery svg{stroke:white;stroke-linecap:round;stroke-linejoin:round;fill:none;stroke-width:2.2}
.milestone.point{width:15px;height:15px;border-radius:3px;background:#7954c9;transform:translate(-50%,-50%) rotate(45deg)}
.undated .gantt-row{width:100%;display:block}
.undated .fixed{border-right:0}
.undated .reschedule :deep(.change-date){border:1px solid #d3def4;padding:0 9px;min-height:34px}
.stacked .chart-tools{padding:12px 12px;gap:8px}
.stacked .chart-tools h2{gap:2px 10px;font-size:17px;min-width:0}
.stacked .chart-tools small{font-size:12px}
.stacked .keys{gap:6px 10px;font-size:12px;order:2;justify-content:flex-start;flex-basis:100%}
.stacked .zoom{order:1;font-size:12px}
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
.stacked .lane.split{height:56px}
.stacked .blank{display:none}
.stacked .mark:is(.plan,.overdue){height:20px}
.stacked .task-info{gap:2px 6px}
.stacked .item:last-child{padding-bottom:4px}
@media(max-width:545px){
  .stacked .chart-tools h2{order:0}
  .stacked .chart-tools small{display:block;width:100%}
  .stacked .chart-tools:has(.zoom) h2{flex:1 1 100px}
  .stacked .zoom:has(button+button){max-width:100%;flex-wrap:wrap}
}
</style>
