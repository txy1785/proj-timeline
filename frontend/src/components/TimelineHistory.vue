<script setup lang="ts">
import { computed, ref } from 'vue'
import type { NodeItem, StageTarget } from '../api/types'
import { compareOptionalDates, weekday } from '../utils/date'

const props=defineProps<{nodes:NodeItem[]; goals:StageTarget[]; projectId:number}>()
const delivered=computed(()=>props.nodes.filter(node=>node.status==='DONE'))
const cancelled=computed(()=>props.nodes.filter(node=>node.status==='CANCELLED'))
const showAllDays = ref(false)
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
    .sort((a,b)=>a.date && b.date ? compareOptionalDates(b.date,a.date) : compareOptionalDates(a.date,b.date))
})
const peak = computed(() => deliveries.value.reduce((max,day)=>day.date ? Math.max(max,day.tasks.length) : max,1))
const shownDays = computed(() => showAllDays.value ? deliveries.value : deliveries.value.slice(0,7))
function planLabel(node:NodeItem) {
  if (!node.planEnd) return node.planStart ? '计划开始 '+node.planStart : ''
  return node.planStart && node.planStart!==node.planEnd
    ? '原计划 '+node.planStart+' 至 '+node.planEnd
    : '原截止日 '+node.planEnd
}
</script>

<template>
  <section v-if="delivered.length" class="surface history" aria-label="交付记录">
    <h2>交付记录 <span>{{delivered.length}}</span></h2>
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
          <small v-if="node.moduleId"><RouterLink :to="'/projects/'+projectId+'/modules/'+node.moduleId">{{node.moduleName}}</RouterLink></small>
          <small v-else>项目任务</small>
          <small v-if="node.deliverableTotal">资料 {{node.deliverableProvided || 0}}/{{node.deliverableTotal}}</small>
          <small v-if="planLabel(node)">{{planLabel(node)}}</small>
          <small>{{node.ownerName || '未分配'}}</small>
        </li>
      </ul>
    </details>
    <button v-if="deliveries.length>7" class="text-link" :aria-expanded="showAllDays" @click="showAllDays=!showAllDays">{{showAllDays?'收起早期记录':'显示更早的交付'}}</button>
  </section>
  <details v-if="goals.length" class="surface closed">
    <summary>往期阶段目标 · {{goals.length}} 个</summary>
    <ul class="record-list">
      <li v-for="goal in goals" :key="goal.id">
        <RouterLink :to="'/projects/'+projectId+'/settings?tab=targets'">{{goal.name}}</RouterLink>
        <small v-if="goal.progress!=null">{{goal.progress}}%</small>
        <time :datetime="goal.targetDate">{{goal.targetDate}}</time>
      </li>
    </ul>
  </details>
  <details v-if="cancelled.length" class="surface closed">
    <summary>已取消 · {{cancelled.length}} 项</summary>
    <ul class="record-list">
      <li v-for="node in cancelled" :key="node.id">
        <RouterLink :to="'/nodes/'+node.id">{{node.name}}</RouterLink>
        <small v-if="node.moduleId"><RouterLink :to="'/projects/'+projectId+'/modules/'+node.moduleId">{{node.moduleName}}</RouterLink></small>
        <small v-else>项目任务</small>
        <small>{{planLabel(node)}}</small>
      </li>
    </ul>
  </details>
</template>

<style scoped>
.history h2{margin:0 0 10px;font-size:18px}
.history h2 span{margin-left:6px;color:#13725b;background:#e1f5ef;font-size:13px;padding:2px 7px;border-radius:6px;vertical-align:2px}
.delivery-date{display:flex;align-items:center}
.text-link{cursor:pointer;background:transparent;color:var(--blue);font:inherit;border:0;padding:6px 0}
.text-link:hover,.record-list a:hover{text-decoration:underline}
.delivery-day svg{height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
small{font-size:13px;line-height:1.6;color:#586984}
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
.record-list li>a{flex:1 1 260px;color:var(--blue)}
.record-list small:last-child{min-width:72px}
.closed summary{color:#435570;cursor:pointer}
.closed .record-list{margin:12px 0 0}
@media(max-width:760px){
  .delivery-day summary{grid-template-columns:98px minmax(0,1fr) 42px 14px;gap:8px;min-height:54px}
  .delivery-date{align-items:flex-start;flex-direction:column;gap:0}
  .text-link{min-height:44px}
  .record-list{padding:4px 10px}
  .record-list li>a{flex-basis:100%;line-height:1.6}
}
</style>
