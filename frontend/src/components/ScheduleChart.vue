<script setup lang="ts">
import { computed, ref } from 'vue'
import type { NodeItem, StageTarget, User } from '../api/types'
import { useAuthStore } from '../stores/auth'
import { canManageNode, isNodeClosed } from '../utils/permissions'
import { NODE_STATUS_LABELS, hasWorkItemRisk } from '../utils/workItem'
import { compareOptionalDates, weekday } from '../utils/date'
import ScheduleGrid from './ScheduleGrid.vue'
import TaskPlan from './TaskPlan.vue'

const props = defineProps<{
  nodes: NodeItem[]
  goals: StageTarget[]
  members: User[]
  businessDate: string
  disabled: boolean
}>()
const emit = defineEmits<{ changed: []; busy: [value:boolean] }>()
const auth = useAuthStore()
const showPending = ref(false)
const showAllDays = ref(false)
const showPlan = ref(false)
// 仅对重名任务补充归属，同时区分标题、改期按钮与读屏提示。保留项目上下文中的原名。
const rows = computed(() => {
  const counts = new Map<string,number>()
  const locations = new Map<string,number>()
  const key = (node:NodeItem) => JSON.stringify([node.name,node.moduleName])
  for (const node of props.nodes) {
    counts.set(node.name,(counts.get(node.name) || 0)+1)
    locations.set(key(node),(locations.get(key(node)) || 0)+1)
  }
  return props.nodes.map<NodeItem & { locationInTitle?:boolean }>(node => {
    if (counts.get(node.name)===1) return node
    const suffix = locations.get(key(node))===1 ? '' : ' #'+node.id
    return {...node,locationInTitle:true,name:node.name+' · '+(node.moduleName || '项目任务')+suffix}
  })
})
const active = computed(() => rows.value.filter(node => !isNodeClosed(node)))
const order = new Intl.Collator('zh-CN',{numeric:true})
const pending = computed(() => active.value.filter(node => !node.planEnd)
  .sort((a,b) => compareOptionalDates(a.planStart,b.planStart) || order.compare(a.name,b.name)))
const delivered = computed(() => rows.value.filter(node => node.status==='DONE'))
const cancelled = computed(() => rows.value.filter(node => node.status==='CANCELLED'))
function withPlan(items:NodeItem[]) {
  return items.filter(node => !!node.planEnd).sort((a,b) =>
    compareOptionalDates(a.planStart || a.planEnd,b.planStart || b.planEnd)
    || compareOptionalDates(a.planEnd,b.planEnd) || a.id-b.id)
}
const planned = computed(() => withPlan(active.value))
const original = computed(() => withPlan(delivered.value))
const hasGrid = computed(() => !!(planned.value.length || props.goals.length))
const pendingLimit = computed(() => hasGrid.value ? 3 : 6)
const waiting = computed(() => showPending.value ? pending.value : pending.value.slice(0,pendingLimit.value))

// 实际交付只读 actualEnd，不用截止日猜测交付日期。缺日期的旧数据另列。
const deliveries = computed(() => {
  const groups = new Map<string,NodeItem[]>()
  for (const node of delivered.value) {
    const date=node.actualEnd || ''
    const group=groups.get(date)
    if (group) group.push(node)
    else groups.set(date,[node])
  }
  return Array.from(groups,([date,tasks]) => ({date,tasks}))
    .sort((a,b)=>compareOptionalDates(a.date,b.date))
})
const peak = computed(() => deliveries.value.reduce((max,day)=>day.date ? Math.max(max,day.tasks.length) : max,1))
const shownDays = computed(() => showAllDays.value ? deliveries.value : deliveries.value.slice(-7))
function planLabel(node:NodeItem) {
  if (!node.planEnd) return node.planStart ? '计划开始 '+node.planStart : ''
  return node.planStart && node.planStart!==node.planEnd
    ? '原计划 '+node.planStart+' 至 '+node.planEnd
    : '原截止日 '+node.planEnd
}
</script>

<template>
  <div class="schedule-board">
    <div v-if="hasGrid" class="surface active-chart">
      <ScheduleGrid :nodes="planned" :goals="goals" :business-date="businessDate" :members="members" :disabled="disabled" @busy="emit('busy',$event)" @changed="emit('changed')"/>
    </div>

    <section v-if="pending.length" class="surface waiting" aria-label="待排期">
      <header class="section-title">
        <h2>待排期 <span>{{pending.length}}</span></h2>
        <button v-if="pending.length>pendingLimit" class="text-link" :disabled="disabled" @click="showPending=!showPending">{{showPending?'收起':'展开全部'}}</button>
      </header>
      <div v-for="node in waiting" :key="node.id" class="waiting-row">
        <div class="task">
          <RouterLink class="name" :to="'/nodes/'+node.id">{{node.name}}</RouterLink>
          <small v-if="node.planStart || node.moduleName && !node.locationInTitle">
            <RouterLink v-if="node.moduleName && !node.locationInTitle" :to="'/projects/'+node.projectId+'/modules/'+node.moduleId">{{node.moduleName}}</RouterLink>
            <span v-if="node.planStart">计划开始 {{node.planStart}}</span>
          </small>
        </div>
        <span class="person">{{node.ownerName || '未分配'}}</span>
        <div class="status">
          <span :class="{started:node.status==='IN_PROGRESS'}">{{NODE_STATUS_LABELS[node.status]}}</span>
          <b v-if="hasWorkItemRisk(node,'blocked')" class="purple">受阻</b>
        </div>
        <div v-if="canManageNode(auth.user,members,node)" class="set-date">
          <TaskPlan :node="node" :members="members" field="date" date-action :disabled="disabled" @busy="emit('busy',$event)" @changed="emit('changed')"/>
        </div>
      </div>
    </section>

    <section v-if="delivered.length" class="surface history" aria-label="交付回顾">
      <header class="section-title">
        <h2 v-if="showPlan">原排期 <span>{{original.length}}</span></h2>
        <h2 v-else>实际交付 <span>{{delivered.length}}</span></h2>
        <button v-if="original.length" class="text-link" :aria-pressed="showPlan" @click="showPlan=!showPlan">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3v18h17M8 6h6m-3 5h9m-6 5h4"/></svg>
          {{showPlan ? '返回实际交付' : '查看原排期'}}
        </button>
      </header>
      <template v-if="showPlan">
        <p v-if="original.length<delivered.length" class="missing-plan">另有 {{delivered.length-original.length}} 项交付未设置截止日。</p>
        <ScheduleGrid :nodes="original" :goals="[]" :business-date="businessDate" :members="members" :disabled="disabled" history />
      </template>
      <div v-else class="delivery-days">
        <button v-if="deliveries.length>7" class="text-link" @click="showAllDays=!showAllDays">{{showAllDays?'收起早期记录':'显示更早的交付'}}</button>
        <details v-for="day in shownDays" :key="day.date" class="delivery-day">
          <summary>
            <span v-if="day.date" class="delivery-date"><time :datetime="day.date">{{day.date}}</time><small>{{weekday(day.date)}}</small></span>
            <span v-else>未记录交付日</span>
            <span class="meter" :class="{unknown:!day.date}" aria-hidden="true"><span v-if="day.date" :style="{width:day.tasks.length/peak*100+'%'}"/></span>
            <strong>{{day.tasks.length}} 项</strong>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m5 3 5 5-5 5"/></svg>
          </summary>
          <ul class="record-list">
            <li v-for="node in day.tasks" :key="node.id">
              <RouterLink :to="'/nodes/'+node.id">{{node.name}}</RouterLink>
              <small v-if="planLabel(node)">{{planLabel(node)}}</small>
              <small>{{node.ownerName || '未分配'}}</small>
            </li>
          </ul>
        </details>
      </div>
    </section>

    <details v-if="cancelled.length" class="surface closed">
      <summary>已取消 · {{cancelled.length}} 项</summary>
      <ul class="record-list">
        <li v-for="node in cancelled" :key="node.id"><RouterLink :to="'/nodes/'+node.id">{{node.name}}</RouterLink><small>{{planLabel(node)}}</small></li>
      </ul>
    </details>
  </div>
</template>

<style scoped>
.schedule-board{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;font-size:14px;overflow-wrap:anywhere}
.schedule-board .surface{padding:0;overflow:hidden}
.section-title,.status,.status>span,.delivery-date,.text-link,.task small{display:flex;align-items:center;gap:10px}
.section-title{justify-content:space-between;padding:16px 22px 10px;min-height:54px;flex-wrap:wrap}
.section-title h2{margin:0;font-size:17px;line-height:1.5}
.section-title h2 span{display:inline-block;margin-left:7px;color:#536782;background:#eef2f8;font-size:13px;font-weight:600;line-height:22px;padding:0 7px;border-radius:6px;vertical-align:2px}
.history h2 span{color:#13725b;background:#e1f5ef}
.text-link{cursor:pointer;background:transparent;color:var(--blue);font:inherit;gap:6px;border:0;padding:4px 0}
.text-link:hover,.name:hover,.task small a:hover,.record-list a:hover{color:var(--blue);text-decoration:underline}
.text-link:disabled{opacity:.6;cursor:wait}
.text-link svg,.delivery-day svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.waiting-row{margin:0 22px;display:grid;grid-template-columns:minmax(0,1fr) minmax(86px,.25fr) minmax(84px,.22fr) 112px;align-items:center;gap:16px;padding:13px 0;min-height:62px}
.waiting-row+.waiting-row{border-top:1px solid #e9eef5}
.waiting-row:last-child{padding-bottom:18px}
.name{font-weight:600;font-size:15px;line-height:1.5}
.schedule-board small,.missing-plan{font-size:13px;line-height:1.6;color:#586984}
.task small{margin-top:3px;flex-wrap:wrap;gap:4px 12px}
.person{color:#445775}
.status{flex-wrap:wrap;gap:4px 10px;color:#586984}
.status>span{gap:7px;white-space:nowrap}
.status>span::before{content:"";width:8px;height:8px;border-radius:50%;background:#9ba9be}
.status .started{color:#1d56c1}
.status .started::before{background:#286bed}
.status b{font-weight:500}
.set-date{justify-self:end;text-align:right;min-width:0}
.set-date :deep(.change-date){border:1px solid #d3def4;border-radius:6px;padding:0 12px;min-height:34px}
.waiting-row:has(.el-date-editor){grid-template-columns:minmax(0,1fr) 100px 86px 155px}
.delivery-days{padding:0 22px 14px}
.delivery-day summary{list-style:none;cursor:pointer;display:grid;grid-template-columns:154px minmax(0,1fr) 68px 20px;align-items:center;min-height:49px;gap:14px;font-variant-numeric:tabular-nums;border-radius:6px}
.delivery-day summary::-webkit-details-marker{display:none}
.delivery-day summary:hover{background:#f7faff}
.delivery-day summary strong{text-align:right;font-size:14px}
.delivery-day summary svg{color:#7488a3;width:14px;justify-self:end}
.delivery-day[open] summary svg{transform:rotate(90deg)}
.delivery-date{gap:12px}
.meter,.meter>span{display:block;height:10px;background:#eef2f6;border-radius:5px}
.meter>span{background:#25957b;min-width:3px}
.meter.unknown{background:none}
.record-list{list-style:none;padding:6px 16px;margin:0 0 8px;background:#f7f9fc;border-radius:6px}
.record-list li{padding:11px 0;display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px}
.record-list li+li{border-top:1px solid var(--line)}
.record-list a{flex:1 1 260px;color:var(--blue)}
.record-list small:last-child{min-width:72px}
.missing-plan{margin:0 22px 8px}
.closed summary{padding:14px 22px;color:var(--muted);cursor:pointer}
.closed .record-list{margin:0 20px 14px}
@media(max-width:760px){
  .section-title{padding:10px 14px 0}
  .section-title h2{font-size:16px}
  .waiting-row,.waiting-row:has(.el-date-editor){margin:0 14px;grid-template-columns:minmax(0,1fr) minmax(0,auto) auto;gap:8px 14px}
  .task{grid-column:1/-1}
  .person{font-size:13px}
  .set-date{grid-column:3}
  .set-date:has(.el-date-editor){grid-column:1/-1;max-width:170px}
  .waiting-row:has(.el-date-editor) .status{grid-column:2/-1}
  .delivery-days{padding:0 14px 10px}
  .delivery-day summary{grid-template-columns:98px minmax(0,1fr) 42px 14px;gap:8px;min-height:54px}
  .delivery-date{align-items:flex-start;flex-direction:column;gap:0}
  .text-link,.set-date :deep(.change-date){min-height:44px}
  .set-date :deep(.change-date){padding:0 8px}
  .record-list{padding:4px 10px}
  .record-list a{flex-basis:100%;line-height:1.6}
}
</style>
