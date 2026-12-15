<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { User } from '../api/types'
import { useAuthStore } from '../stores/auth'
import { addDays, daysBetween, shortDate } from '../utils/date'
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
const expanded=ref(false)
const range=computed(()=>expanded.value?data.value.full:data.value.range)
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

const wideDates=computed(()=>data.value.full.first.slice(0,4)!==data.value.full.last.slice(0,4))
const stacked=computed(()=>width.value<(wideDates.value?850:700))
const fixedWidth=computed(()=>stacked.value?0:Math.round(Math.max(360,Math.min(width.value*.43,500))))
const available=computed(()=>width.value-fixedWidth.value)
const canvas=computed(()=>available.value*zoom.value)
const scale=computed(()=>range.value.first
  ? ganttScale(range.value.first,range.value.last,props.businessDate,canvas.value)
  : undefined)
const rangeAction=computed(()=>{
  const {range,full,originalPlan}=data.value
  if (!range.first) return expanded.value?'返回待安排':full.first?'查看历史排期':''
  if (expanded.value) return originalPlan?'返回原计划':'聚焦近期'
  const axis=scale.value
  return axis && (full.first<axis.start || full.last>axis.end) ? '查看全部排期' : ''
})
const maxZoom=computed(()=>{
  if (range.value.first===range.value.last) return 1
  const count=scale.value?.count || 0
  return Math.min(32,Math.max(1,Math.ceil(count*68/available.value)))
})
// 范围外的未完成任务照常可见、可改期。交付和往期目标仍可从下方历史记录展开。
const allRows=computed(()=>{
  const axis=scale.value
  const rows=data.value.all.map(row=>{
    const marks=axis ? row.marks.filter(mark=>mark.from<=axis.end && (mark.to || mark.from)>=axis.start) : []
    const split=row.part==='done' && marks.some(mark=>['plan','start','deadline'].includes(mark.kind))
      && marks.some(mark=>['actual','opened','delivery'].includes(mark.kind))
    return {...row,marks,split}
  })
  const plotted=rows.filter(row=>row.marks.length)
  const outside=rows.filter(row=>!row.marks.length && row.part!=='done' && row.part!=='past')
  let lastHeader=''
  return [...plotted,...outside].map(row=>{
    const section=axis && !row.marks.length ? (row.part==='upcoming'?'后续安排':'待跟进') : ''
    const header=section===lastHeader?'':section
    lastHeader=section
    return {...row,header}
  })
})
const keys=computed(()=>new Set(allRows.value.flatMap(row=>row.marks.map(mark=>mark.kind))))
const axisDates=computed(()=>{
  let {first,last}=range.value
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
function toggleRange() {
  expanded.value=!expanded.value
  if (viewport.value) viewport.value.scrollTop=0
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
watch([()=>range.value.first,()=>range.value.last],()=>{ void resize(1) })
watch(data,()=>{ expanded.value=false })
watch(maxZoom,max=>{ if (zoom.value>max) void resize(max) })
function changed(id:number) {
  void resize(1)
  emit('changed',id)
}

function displayDate(date:string) {
  return wideDates.value || range.value.first.slice(0,4)!==date.slice(0,4) ? date.replaceAll('-','/') : shortDate(date)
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
  return ''
}
function canPlan(node:TimelineTask) {
  return !isNodeClosed(node) && canManageNode(auth.user,props.members,node)
}
</script>

<template>
  <section v-if="allRows.length" class="surface gantt" :class="{stacked,compact:width<970,undated:!scale,wideDates}" :style="layout" :aria-label="scale?'项目甘特图':'待安排'">
    <header class="chart-tools">
      <h2>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 2v16M5.5 4h6M9.5 10h7M5.5 16h8"/></svg>
        {{scale?'甘特图':'待安排'}}
        <small v-if="scale">{{data.originalPlan && !expanded ? '原计划 ' : ''}}{{axisDates}}</small>
      </h2>
      <div v-if="rangeAction || maxZoom>1" class="zoom" role="group" aria-label="时间轴范围">
        <button v-if="rangeAction && zoom===1" @click="toggleRange">{{rangeAction}}</button>
        <template v-if="zoom>1 && !stacked">
          <button :disabled="scrollLeft<1" @click="pan(-1)">往前查看</button>
          <button :disabled="scrollLeft+available>=canvas-1" @click="pan(1)">往后查看</button>
        </template>
        <button v-if="zoom>1" @click="resize(1)">恢复缩放</button>
        <button v-if="zoom>1" @click="resize(zoom/2)">缩小时间轴</button>
        <button v-if="maxZoom>1" :disabled="zoom>=maxZoom" @click="resize(zoom*2)">
          <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.8"/><path d="m13 13 4.5 4.5M6.2 8.5h4.6m-2.3-2.3v4.6"/></svg>
          放大时间轴
        </button>
      </div>
    </header>
    <div ref="viewport" class="gantt-scroll" :class="{daily:scale?.daily}" :tabindex="zoom>1 ? 0 : undefined" @scroll.passive="scrollLeft=viewport?.scrollLeft || 0">
      <div v-if="scale" class="gantt-row gantt-head">
        <div v-if="!stacked" class="fixed">
          <span>任务</span>
          <span>负责人</span>
          <div class="date-head"><span>计划开始</span><span>截止日</span></div>
        </div>
        <div class="ruler">
          <div
            v-for="tick in scale.ticks" :key="'tick-'+tick.date" class="tick" :class="{weekend:tick.weekend,today:tick.isToday,daily:scale.daily}"
            :style="{'--x':tick.left+'%'}">
            <time :datetime="tick.date" :aria-label="tick.date">{{tick.label}}</time>
            <small v-if="tick.sub">{{tick.sub}}</small>
          </div>
          <span v-if="scale.todayTick && !scale.daily" class="tick today" :style="{'--x':scale.todayTick.left+'%',width:scale.todayTick.width+'px'}">
            <small>今天</small><time :datetime="businessDate">{{scale.todayTick.label}}</time>
          </span>
        </div>
      </div>
      <div
        v-for="row in allRows" :key="row.key" :data-task="row.node?.id"
        :class="[row.part,{late:row.late,goal:row.goal,'agenda-task':row.node && row.part!=='done',outside:scale && !row.marks.length}]" class="gantt-row item">
        <h3 v-if="row.header" class="other-title">{{row.header}}</h3>
        <div v-if="row.node" class="fixed">
          <div class="task-title">
            <RouterLink class="task-name" :aria-label="row.name" :to="'/nodes/'+row.node.id">{{row.node.name}}</RouterLink>
            <div class="task-info">
              <span class="state" :class="row.node.status">
                <i class="status-icon" :class="row.node.status" aria-hidden="true">
                  <svg v-if="row.node.status==='DONE'" viewBox="0 0 16 16"><path d="M3.5 8.1 6.6 11 12.4 5"/></svg>
                </i>
                {{NODE_STATUS_LABELS[row.node.status]}}
              </span>
              <span v-if="row.node.status==='IN_PROGRESS' && row.node.actualStart" class="opened-date">{{displayDate(row.node.actualStart)}} 开工</span>
              <span v-if="hasWorkItemRisk(row.node,'blocked')" class="purple">受阻</span>
              <span v-if="stacked || !scale" class="owner">负责人 {{row.node.ownerName || '未分配'}}</span>
              <span v-if="row.node.planNode && row.node.moduleId" class="origin">
                模块 <RouterLink :to="'/projects/'+projectId+'/modules/'+row.node.moduleId">{{row.node.moduleName}}</RouterLink>
              </span>
              <span v-else-if="row.node.planNode">项目任务</span>
              <span v-if="row.node.deliverableTotal">资料 {{row.node.deliverableProvided || 0}}/{{row.node.deliverableTotal}}</span>
            </div>
          </div>
          <span v-if="!stacked && scale" class="owner"><span class="date-label">负责人 </span>{{row.node.ownerName || '未分配'}}</span>
          <div class="dates">
            <div v-if="row.node.planStart" class="start-day"><span class="date-label">计划开始 </span><time :datetime="row.node.planStart">{{displayDate(row.node.planStart)}}</time></div>
            <div v-if="canPlan(row.node)" class="reschedule">
              <TaskPlan :node="row.node.planNode || row.node" :members="members" field="date" date-action :disabled="disabled" @busy="emit('busy',$event)" @changed="changed(row.node.id)">
                <template v-if="row.node.planEnd"><span class="date-label">截止日 </span><time :datetime="row.node.planEnd">{{displayDate(row.node.planEnd)}}</time></template>
                <template v-else>定截止日</template>
              </TaskPlan>
            </div>
            <span v-else-if="row.node.planEnd" class="end-day"><span class="date-label">截止日 </span><time :datetime="row.node.planEnd">{{displayDate(row.node.planEnd)}}</time></span>
            <span v-else-if="row.part!=='done'" class="end-day">截止日未定</span>
            <div v-if="eventLabel(row) || row.postponedDays" class="event-line">
              <span v-if="eventLabel(row)" class="event">{{eventLabel(row)}}</span>
              <span v-if="row.lateDelivery" class="delayed-delivery">{{row.lateDelivery}}</span>
              <span v-if="row.postponedDays && row.node.postponedFrom" class="shift">原截止日 {{displayDate(row.node.postponedFrom)}}，推迟 {{row.postponedDays}} 天</span>
            </div>
          </div>
        </div>
        <div v-else class="fixed">
          <div class="task-title">
            <i class="status-icon goal-icon" aria-hidden="true"/>
            <RouterLink :to="'/projects/'+projectId+'/settings?tab=targets'" class="day-goal">{{row.goal.name}}</RouterLink>
            <div class="task-info">阶段目标 <span v-if="row.goal.progress!=null">{{row.goal.progress}}%</span></div>
          </div>
          <time class="goal-date" :datetime="row.goal.targetDate">{{displayDate(row.goal.targetDate)}}</time>
        </div>
        <div v-if="scale && row.marks.length" class="lane" :class="{split:row.split}">
          <span v-if="scale.todayX!=null" class="today-line" :style="{left:scale.todayX+'%'}"/>
          <RouterLink class="plot" :to="row.node?'/nodes/'+row.node.id:'/projects/'+projectId+'/settings?tab=targets'" :aria-label="row.name+'，'+row.description">
            <span v-for="mark in row.marks" :key="mark.kind" :class="['mark',mark.kind,{point:!mark.to,instant:mark.from===mark.to,earlier:mark.from<scale.start,later:mark.to && mark.to>scale.end}]" :style="scale.markStyle(mark)" :data-from="mark.from" :data-to="mark.to">
              <svg v-if="mark.kind==='delivery'" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.1 6.6 11 12.4 5"/></svg>
              <span v-else-if="mark.kind==='actual' && mark.to" class="bar-label">{{displayDate(mark.from)}} – {{displayDate(mark.to)}}</span>
              <span v-else-if="mark.kind==='plan' && !row.split && mark.to" class="bar-label">
                {{mark.from<scale.start || mark.to>scale.end ? '至 '+displayDate(mark.to) : daysBetween(mark.from,mark.to)+1+' 天'}}
              </span>
            </span>
          </RouterLink>
        </div>
      </div>
    </div>
    <footer v-if="scale" class="keys" aria-label="图例">
      <span v-if="keys.has('plan')"><i class="planned"/>计划工期</span>
      <span v-if="keys.has('start') || keys.has('deadline')"><i class="single-date"/>{{keys.has('start') && keys.has('deadline')?'仅有开始日或截止日':keys.has('start')?'仅有开始日':'仅有截止日'}}</span>
      <span v-if="keys.has('opened')"><i class="opened-key"/>实际开工</span>
      <span v-if="keys.has('actual')"><i class="actual-key"/>实际工期</span>
      <span v-if="keys.has('delivery')"><i class="delivered">✓</i>实际交付</span>
      <span v-if="keys.has('milestone')"><i class="goal-key"/>阶段目标</span>
    </footer>
  </section>
</template>

<style scoped>
.gantt{
  --dates:154px;--bar:#5965d8;--plan:#adb7d1;--actual:#229677;--paper:#f9fafa;
  padding:0;min-width:0;overflow:hidden;color:var(--ink);border:1px solid #e0e2e9;border-radius:10px;box-shadow:0 2px 5px #1c234006
}
.compact{--dates:144px}
.wideDates{--dates:202px}
.compact .fixed{padding-inline:12px;gap:6px}
.chart-tools,.chart-tools h2,.keys,.keys span,.zoom,.zoom button,.task-info{display:flex;align-items:center}
.chart-tools{padding:13px 18px;gap:10px 14px;flex-wrap:wrap;justify-content:space-between}
.chart-tools h2{margin:0;gap:9px;flex-wrap:wrap;font-size:16px;line-height:1.45;font-weight:600}
.chart-tools svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.chart-tools h2 svg{color:var(--accent)}
.chart-tools small{font-size:13px;font-weight:400;color:var(--quiet);margin-left:5px}
.zoom{border:1px solid #dcdfe6;border-radius:6px;overflow:hidden;margin-left:auto;font-size:13px}
.zoom button{border:0;background:white;gap:6px;padding:0 10px;font:inherit;height:30px;white-space:nowrap;color:#464b5b;cursor:pointer}
.zoom svg{width:16px;height:16px}
.zoom button+button{border-left:1px solid var(--rule)}
.zoom button:hover:enabled{color:var(--accent);background:#f7f8ff}
.zoom button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.zoom button:disabled{cursor:default;color:#9399a8}

.gantt-scroll{max-height:clamp(400px,67vh,920px);overflow:auto;position:relative;isolation:isolate;scroll-padding-top:62px;scrollbar-color:#c8cbd5 transparent;scrollbar-width:thin}
.gantt-row{width:calc(var(--fixed) + var(--canvas));display:grid;grid-template-columns:var(--fixed) var(--canvas);align-items:stretch;--row:#fff;background:var(--row);border-top:1px solid #edecf1}
.gantt-head{position:sticky;top:0;z-index:4;--row:var(--paper);color:#62697b;font-size:13px;box-shadow:0 1px var(--rule);border-color:var(--rule)}
.fixed{display:grid;grid-template-columns:minmax(0,1fr) 16% var(--dates);align-items:center;gap:12px;background:var(--row);padding:11px 16px 11px 18px;position:sticky;left:0;z-index:2;border-right:1px solid var(--rule);min-width:0}
.goal .fixed,.undated .fixed{grid-template-columns:minmax(0,1fr) var(--dates)}
.owner,.origin{min-width:0;overflow-wrap:anywhere}
.fixed>.owner{font-size:13px;color:#464e5c}
.origin a{color:var(--accent)}
.ruler,.lane{position:relative;overflow:hidden}
.ruler{height:46px;font-size:12px;font-variant-numeric:tabular-nums}
.daily .ruler{height:56px}
.tick,.today-line{position:absolute;inset-block:0}
.tick{left:var(--x);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:2px;transform:translateX(-50%);min-width:44px;white-space:nowrap}
.tick.daily{width:var(--unit);min-width:0;border-left:1px solid #edeef2}
.tick time{font-weight:500}
.tick small{font-size:12px}
.weekend{background:#f3f4f7}
.today{font-weight:600;color:var(--accent)}
.today small{background:var(--bar);color:#fff;padding:2px 5px;border-radius:5px;line-height:17px}
.today:not(.daily){flex-direction:row;gap:4px;inset-block:11px;border-radius:5px;background:var(--bar);color:#fff}
.today:not(.daily) small{padding:0;background:none}
.today time{font-weight:600}

.item{scroll-margin-block:8px;min-height:72px}
.item:hover,.item:focus-within{--row:#f8f9fe}
.task-title{position:relative;min-width:0}
.goal .task-title{padding-left:22px}
.state{display:inline-flex;gap:5px;align-items:center;white-space:nowrap}
.state.DONE{color:var(--ok)}
.status-icon{display:inline-block;flex:none;border:1.5px solid #9ca3b2;border-radius:50%;width:12px;height:12px}
.status-icon.IN_PROGRESS{border-color:var(--bar);background:linear-gradient(90deg,var(--bar) 50%,transparent 50%);box-shadow:inset 0 0 0 1.6px var(--row)}
.status-icon.DONE{border:0;background:var(--actual)}
.status-icon svg,.delivery svg{display:block;stroke:white;stroke-linecap:round;stroke-linejoin:round;fill:none;stroke-width:2.1}
.task-name,.day-goal{font-size:14px;line-height:1.5;font-weight:600;overflow-wrap:anywhere}
.task-name:hover,.task-info a:hover,.day-goal:hover{color:var(--accent);text-decoration:underline;text-underline-offset:3px}
.task-info{flex-wrap:wrap;gap:2px 11px;margin-top:4px;font-size:12px;line-height:18px;color:var(--quiet)}
.compact .task-info{column-gap:8px}
.state.IN_PROGRESS{color:#4a56bf}
.dates,.date-head{min-width:0;display:grid;grid-template-columns:1fr max(82px,52%);align-items:center;text-align:right;font-size:13px}
.dates{row-gap:3px;color:#464e5c;line-height:1.5}
.start-day{grid-column:1}
.reschedule,.end-day{grid-column:2}
.reschedule{justify-self:end;max-width:100%;margin-right:-4px}
.reschedule :deep(.change-date){font:inherit;min-height:26px;justify-content:flex-end;padding:0 4px;gap:5px;color:#4652b7}
.reschedule :deep(.change-date svg){flex:none;width:14px;height:14px}
.reschedule :deep(.change-date:hover){background:#ecefff}
.reschedule:has(.el-date-editor){grid-column:1/-1;width:138px;margin:0}
.gantt:not(.stacked):not(.undated) .date-label{position:absolute;clip-path:inset(50%);white-space:nowrap;width:1px;height:1px;overflow:hidden}
.event-line{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:2px 8px;justify-content:flex-end;font-size:12px;line-height:18px;color:#505ab9}
.late .event{color:var(--late);font-weight:600}
.opened-date{white-space:nowrap}
.shift,.delayed-delivery{color:#9c5b0b}
.done .event{color:var(--ok)}
.goal .day-goal,.goal .task-info,.goal-date{color:#7754b7}
.goal .task-info{column-gap:6px}
.goal-date{text-align:right;font-size:13px}

/* 未完成任务只画计划。已交付且有实际日期时，计划缩成上方的基线。 */
.lane{--plan-y:50%;--actual-y:50%;--grid:linear-gradient(to right,#eef0f4 1px,transparent 1px) var(--origin) 0/var(--spacing) 100%;background:var(--grid)}
.daily .lane{background:var(--grid),linear-gradient(to right,transparent 71.4286%,#edf0f460 71.4286%) var(--monday) 0/var(--week) 100%}
.today-line{background:#939aea;width:1px}
.plot{position:absolute;inset:0}
.plot:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.mark{display:block;box-sizing:border-box;position:absolute;top:var(--plan-y);transform:translateY(-50%);border-radius:4px;min-width:3px}
.mark.point{transform:translate(-50%,-50%)}
.split{--plan-y:29%;--actual-y:63%}
.split .mark:is(.actual,.opened,.delivery){top:var(--actual-y)}
.mark:is(.plan,.actual){container-type:inline-size}
.plan,.keys .planned{background:#e0e4ff;color:#3844aa;box-shadow:inset 3px 0 #6a76db}
.plan{height:24px}
.mark.earlier{border-top-left-radius:0;border-bottom-left-radius:0;box-shadow:none;border-left:2px dashed currentColor}
.mark.later{border-top-right-radius:0;border-bottom-right-radius:0;border-right:2px dashed currentColor}
.split .plan{background:var(--plan);height:7px;box-shadow:none}
.start,.deadline,.keys .single-date{width:4px;height:19px;background:#8895be}
.split :is(.start,.deadline){height:12px}
.actual{height:24px;border-radius:5px}
.actual,.keys .actual-key{background:#d9f3eb;color:#19634e;box-shadow:inset 3px 0 var(--actual)}
.actual{min-width:5px}
.actual.instant{min-width:0;box-shadow:none}
.delivery,.keys .delivered{width:16px;height:16px;border-radius:50%;background:var(--actual);box-shadow:0 0 0 2px var(--row,white)}
.opened,.keys .opened-key{width:10px;height:10px;border-radius:50%;background:var(--bar)}
.milestone.point,.keys .goal-key,.goal-icon{width:12px;height:12px;border-radius:2px;background:#8664c7;border:0;transform:rotate(45deg)}
.milestone.point{transform:translate(-50%,-50%) rotate(45deg)}
.goal-icon{position:absolute;top:5px;left:2px}
.bar-label{display:none;position:absolute;inset:0 12px;line-height:24px;font-size:12px;font-weight:500;white-space:nowrap;overflow:hidden;pointer-events:none}
.plan .bar-label{inset:0;text-align:center}
@container (min-width:36px){.plan .bar-label{display:block}}
@container (max-width:113px){.plan:is(.earlier,.later) .bar-label{display:none}}
@container (min-width:132px){.gantt:not(.wideDates) .actual .bar-label{display:block}}
@container (min-width:210px){.bar-label{display:block}}
.keys{padding:14px 18px;gap:10px 22px;flex-wrap:wrap;font-size:12px;line-height:18px;border-top:1px solid var(--rule);color:var(--quiet)}
.keys span{gap:7px;white-space:nowrap}
.keys i{display:inline-grid;place-items:center;flex:none}
.keys :is(.planned,.actual-key){width:20px;height:11px;border-radius:3px}
.keys .delivered{width:14px;height:14px;color:white;font:600 11px/14px system-ui}
.keys .single-date{height:13px;border-radius:2px}
.keys .goal-key{width:10px;height:10px}
.undated .gantt-row{width:100%;display:block}
.outside{display:block}
.other-title{box-sizing:border-box;position:sticky;left:0;width:var(--viewport);margin:0;padding:8px 14px;font-size:13px;font-weight:500;background:var(--paper);color:#555e72}
.outside .fixed{box-sizing:border-box;width:var(--viewport);border-right:0}
.gantt:not(.stacked) .outside .fixed{grid-template-columns:minmax(0,1fr) 16% minmax(240px,auto)}
.gantt:not(.stacked) .outside .dates{display:flex;gap:16px;flex-wrap:wrap;justify-content:flex-end}
.gantt:not(.stacked) .outside .date-label{position:static;clip-path:none;width:auto;height:auto;color:var(--quiet)}
.gantt:not(.stacked) .outside .event-line{order:-1}
.gantt:not(.stacked) .outside.goal .goal-date{grid-column:3}
.undated .fixed{border-right:0}
.undated .dates{display:flex;justify-content:flex-end}
.undated .reschedule :deep(.change-date){border:1px solid var(--rule);padding:0 9px;min-height:34px}
.stacked .chart-tools{padding:11px 12px;gap:8px}
.stacked .chart-tools h2{gap:2px 6px;font-size:16px;min-width:0}
.stacked .chart-tools small{font-size:12px}
.stacked .zoom{font-size:12px;flex-wrap:wrap}
.stacked .zoom button{height:44px;padding-inline:6px;gap:3px}
.stacked .keys{padding:11px 12px;gap:6px 12px}
.stacked .gantt-row{display:block}
.stacked .fixed{width:var(--viewport);box-sizing:border-box;grid-template-columns:minmax(0,1fr) minmax(106px,34%);gap:5px;border-right:0;padding:6px 12px 2px}
.stacked.wideDates .fixed{grid-template-columns:minmax(0,1fr) 134px}
.stacked .task-name,.stacked .day-goal,.stacked .task-info a{display:flex;align-items:center;min-height:44px;min-width:44px}
.stacked .task-info{column-gap:7px;margin-top:0}
.stacked .origin{display:flex;gap:5px;align-items:center}
.stacked .origin a{flex:1 1 44px}
.stacked .goal-icon{top:16px}
.stacked .dates{display:flex;flex-direction:column;align-items:flex-end;gap:0;font-size:12px}
.stacked .reschedule{margin:0}
.stacked .reschedule :deep(.change-date){min-height:44px;padding:0;gap:3px}
.stacked .date-label{color:inherit}
.stacked .fixed:has(.el-date-editor){grid-template-columns:minmax(0,1fr) 132px}
.stacked .reschedule:has(.el-date-editor){max-width:calc(100% + 22px)}
.stacked .item{min-height:0;padding-bottom:7px}
.stacked .lane{height:44px}
.stacked .lane.split{height:54px;--plan-y:21%;--actual-y:66%}
@media(max-width:545px){
  .stacked .chart-tools h2{flex:1 1 125px}
  .stacked .chart-tools small{display:block;width:100%;margin:0}
  .stacked .zoom:has(button+button) svg{display:none}
  .stacked .keys{gap:5px 10px}
  .stacked .keys span{gap:5px}
  .stacked .keys :is(.planned,.actual-key){width:14px}
}
</style>
