<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import { api } from '../api/client'
import type { DeliveryWorkloadPerson, NodeItem, WorkspaceDeliveryPage } from '../api/types'
import { memberTasks } from '../utils/member'
import { boundedPage } from '../utils/pagination'
import { NODE_STATUS_LABELS, hasWorkItemRisk } from '../utils/workItem'
import { daysBetween, shortDate } from '../utils/date'
import LatestProgress from './LatestProgress.vue'

const props = defineProps<{ person: DeliveryWorkloadPerson }>()
const emit = defineEmits<{ summaryChanged: [] }>()
const route = useRoute()
const router = useRouter()
const result = ref<WorkspaceDeliveryPage>()
const error = ref('')
const loading = ref(false)
let version = 0

const statuses = { open:undefined, doing:'IN_PROGRESS', next:'NOT_STARTED', done:undefined } as const
type View = keyof typeof statuses
// 每次换人都由父级重新挂载。重新核对数字时保留当前打开的列表。
const defaultView: View = !props.person.deliveryOpenCount && props.person.deliveryDoneCount ? 'done' : 'open'
// 原三列链接每页 4 项。打开旧书签时保留相应列的任务和页码，新列表每页 10 项。
const legacy = computed(() => {
  if (route.query.view !== undefined || route.query.page !== undefined) return
  return (['done', 'doing', 'next'] as const).find(key => route.query[key+'Page'] !== undefined)
})
const view = computed<View>(() => {
  const key = route.query.view
  if (key === 'doing' || key === 'next' || key === 'done' || key === 'open') return key
  return legacy.value ?? defaultView
})
const delivered = computed(() => view.value === 'done')
const onlyLate = computed(() => !delivered.value && route.query.overdue === '1')
const canLimitOverdue = computed(() => props.person.deliveryOverdueCount > 0 &&
  props.person.deliveryOverdueCount < props.person.deliveryOpenCount)
const filtered = computed(() => onlyLate.value || (!delivered.value && view.value !== 'open'))
const size = computed(() => legacy.value ? 4 : 10)
const page = computed(() => {
  const value = route.query[legacy.value ? legacy.value+'Page' : 'page']
  const n = Number(value)
  return typeof value === 'string' && Number.isInteger(n) && n > 0 && n <= 1000000 ? n : 1
})
const lastPage = computed(() => Math.ceil((result.value?.total ?? 0) / size.value))

function changeView(key: View, late = false) {
  const query: LocationQueryRaw = { ownerId:props.person.id }
  if (key !== defaultView || late) query.view = key
  if (late && key !== 'done') query.overdue = '1'
  void router.replace({ query })
}
function setPage(value: number) {
  const query: LocationQueryRaw = { ...route.query }
  if (legacy.value) query[legacy.value+'Page'] = value
  else {
    // 从详情返回时，即便新的任务改变了默认范围，也应回到原列表。
    query.view = view.value
    query.page = value > 1 ? value : undefined
  }
  void router.replace({ query })
}

function summaryChanged(counts: WorkspaceDeliveryPage['counts']) {
  if (!counts) return false
  const p = props.person
  // #74 先限制逾期再统计，开启此筛选时只有逾期数可与 #28 对照。
  if (counts.overdue !== p.deliveryOverdueCount) return true
  return !onlyLate.value && (counts.open !== p.deliveryOpenCount || counts.doing !== p.deliveryDoingCount ||
    (p.deliveryDoneCount != null && counts.done !== p.deliveryDoneCount))
}
async function load() {
  const current = ++version
  error.value = ''
  loading.value = true
  result.value = undefined
  try {
    const value = await api<WorkspaceDeliveryPage>('GET', '/workspace/deliveries', undefined, {
      ownerId:props.person.id, scope:delivered.value ? 'DONE' : 'OPEN', status:statuses[view.value],
      overdue:onlyLate.value || undefined, page:page.value, size:size.value
    })
    if (current !== version) return
    const valid = boundedPage(value.total, size.value, page.value)
    if (valid !== page.value) { setPage(valid); return }
    result.value = value
    if (summaryChanged(value.counts)) emit('summaryChanged')
  } catch (e) {
    if (current === version) error.value = (e as Error).message
  } finally {
    if (current === version) loading.value = false
  }
}
watch([() => props.person.id, view, onlyLate, page, size], load, { immediate:true })
onBeforeUnmount(() => { version++ })

function dateLabel(date: string) {
  return date.slice(0,4) === result.value?.businessDate?.slice(0,4) ? shortDate(date).replace('/', '月')+'日' : date
}
function lateLabel(node: NodeItem) {
  const today = result.value?.businessDate
  const days = today && node.planEnd && daysBetween(node.planEnd, today)
  return days && days > 0 ? '逾期 '+days+' 天' : '已逾期'
}
</script>

<template>
  <section class="member-tasks" aria-label="个人任务" :aria-busy="loading">
    <div class="toolbar">
      <div class="views" role="group" aria-label="任务范围">
        <button :aria-pressed="!delivered" @click="changeView('open')">未交付 <span>{{ person.deliveryOpenCount }}</span></button>
        <button :aria-pressed="delivered" @click="changeView('done')">已交付 <span>{{ person.deliveryDoneCount }}</span></button>
      </div>
      <span v-if="filtered && result" class="result-count" role="status">筛选出 {{ result.total }} 项</span>
      <div v-if="!delivered && (person.deliveryOpenCount || filtered)" class="task-filters">
        <label v-if="canLimitOverdue || onlyLate" :class="{late:onlyLate}">
          <input type="checkbox" :checked="onlyLate" @change="changeView(view, !onlyLate)" />只看逾期
        </label>
        <select
          aria-label="筛选任务状态" :value="view" :class="{chosen:view!=='open'}"
          @change="changeView(($event.target as HTMLSelectElement).value as View, onlyLate)">
          <option value="open">全部状态</option>
          <option value="doing">进行中{{ onlyLate ? '' : ' ('+person.deliveryDoingCount+')' }}</option>
          <option value="next">未开始{{ onlyLate ? '' : ' ('+(person.deliveryOpenCount-person.deliveryDoingCount)+')' }}</option>
        </select>
      </div>
      <span v-else-if="delivered" class="ordering">最近交付在前</span>
    </div>
    <el-skeleton v-if="loading" :rows="4" animated />
    <div v-else-if="error" class="notice" role="alert">{{ error }} <el-button link type="primary" @click="load">重试</el-button></div>
    <div v-else-if="!result?.list.length" class="notice">
      <template v-if="filtered">
        没有符合条件的任务
        <button @click="changeView('open')">清除筛选</button>
      </template>
      <span v-else>{{ delivered ? '还没有已交付的任务' : '暂无未交付任务' }}</span>
    </div>
    <template v-else>
      <table :aria-label="delivered ? '已交付任务' : '未交付任务'">
        <thead>
          <tr>
            <th scope="col">任务</th><th scope="col">所属项目</th>
            <th v-if="!delivered" scope="col">状态</th>
            <th scope="col">{{ delivered ? '实际交付日' : '截止日' }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="node in result.list" :key="node.id">
            <td class="task">
              <RouterLink class="task-name" :to="'/nodes/'+node.id">{{ node.name }}</RouterLink>
              <LatestProgress :node="node" />
            </td>
            <td class="project">
              <RouterLink :to="memberTasks(node.projectId, person.id, delivered ? 'DONE' : undefined)" :title="'查看此人在'+node.projectName+'的任务'">
                <span class="mobile-label">项目 · </span>{{ node.projectName }}
              </RouterLink>
            </td>
            <td v-if="!delivered" class="status">
              <span class="state" :class="{active:node.status==='IN_PROGRESS'}">{{ NODE_STATUS_LABELS[node.status] }}</span>
              <span v-if="hasWorkItemRisk(node,'blocked')" class="blocked">受阻</span>
              <small v-if="node.status==='NOT_STARTED' && node.planStart && node.planStart!==node.planEnd && !hasWorkItemRisk(node,'overdue')">
                计划 {{ dateLabel(node.planStart) }} 开始
              </small>
            </td>
            <td v-if="delivered" class="dates">
              <time v-if="node.actualEnd" :datetime="node.actualEnd">{{ node.actualEnd }}<span class="mobile-label"> 交付</span></time>
              <span v-else class="muted">交付日期未记录</span>
            </td>
            <td v-else class="dates">
              <template v-if="node.planEnd">
                <time :datetime="node.planEnd" :title="node.planEnd">{{ dateLabel(node.planEnd) }}<span class="mobile-label"> 截止</span></time>
                <strong v-if="hasWorkItemRisk(node,'overdue')" class="late">{{ lateLabel(node) }}</strong>
                <strong v-else-if="node.planEnd===result.businessDate" class="today">今天到期</strong>
              </template>
              <span v-else class="no-date">未设截止日</span>
            </td>
          </tr>
        </tbody>
      </table>
      <nav v-if="lastPage>1" class="pager" aria-label="任务翻页">
        <button :disabled="page===1" @click="setPage(page-1)">上一页</button>
        <span aria-live="polite">第 {{ page }} / {{ lastPage }} 页</span>
        <button :disabled="page>=lastPage" @click="setPage(page+1)">下一页</button>
      </nav>
    </template>
  </section>
</template>

<style scoped>
.member-tasks{color:#20324e;font-variant-numeric:tabular-nums}
.toolbar,.views,.task-filters,.task-filters label,.views button,.pager{display:flex;align-items:center}
.toolbar{gap:4px 16px;flex-wrap:wrap;padding:0 26px;border-bottom:1px solid #e4e9f0}
.views{gap:28px}
button,select,.task-filters label{font:inherit;cursor:pointer;color:inherit}
button{border:0;background:transparent}
.views button{gap:7px;height:58px;border-bottom:3px solid transparent;padding:3px 0 0;font-weight:600;font-size:15px;color:#52627a}
.views button span{font-size:13px;line-height:21px;min-width:22px;padding:0 6px;border-radius:7px;background:#eff2f7}
.views button[aria-pressed="true"]{color:var(--blue);border-color:currentColor}
.views button[aria-pressed="true"] span{background:#eaf1ff}
.ordering,.result-count,.task-filters{font-size:13px;color:#53637b}
.ordering,.task-filters{margin-left:auto}
.result-count{white-space:nowrap}
.task-filters{gap:18px;flex-wrap:wrap;justify-content:flex-end}
.task-filters label{gap:7px;min-height:38px}
.task-filters input{width:16px;height:16px;margin:0;accent-color:var(--blue)}
.task-filters select,.pager button{height:34px;border:1px solid #d6dfeb;border-radius:7px;background:white;padding:0 10px}
.task-filters select.chosen,.task-filters label.late,.task-filters label:hover,.views button:hover,.pager button:enabled:hover{color:var(--blue)}
.task-filters select.chosen{background:#f5f8ff;border-color:#a9c2ff}
table{width:100%;table-layout:fixed;border-collapse:collapse;text-align:left;font-size:14px}
th,td{padding:14px 12px;line-height:1.6;overflow-wrap:anywhere}
th{font-size:13px;font-weight:500;background:#f7f9fc;color:#53637b;padding-block:10px}
th:first-child,td:first-child{padding-left:26px}
th:nth-child(2){width:22%}
th:nth-child(3):not(:last-child){width:18%}
th:last-child{width:23%}
th:last-child,td:last-child{padding-right:22px}
td{border-top:1px solid #edf0f5;height:66px}
tbody tr:hover,tbody tr:focus-within{background:#f8faff}
.task-name{font-weight:600;color:#182b4b;font-size:15px}
.project a{color:#4d6383}
td a:hover,td a:focus-visible{color:var(--blue);text-decoration:underline;text-underline-offset:3px}
.state,.blocked,.dates time,.dates strong{white-space:nowrap;display:inline-block}
.state{color:#53637b}
.state::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;border:1.5px solid #8796ab;vertical-align:1px;margin-right:7px}
.state.active{color:#2358c4}
.state.active::before{background:currentColor;border-color:currentColor}
.blocked,.dates strong{font-size:13px;line-height:23px;border-radius:5px;padding:0 7px;margin-left:8px;font-weight:600}
.blocked{color:#7131b5;background:#f4edff}
.status small{display:block;color:#5c6b83;font-size:12px;margin-top:3px}
.no-date,.muted{color:#66758c}
.dates .late{color:#ba293c;background:#fff0f1}
.dates .today{color:#985208;background:#fff3d8}
.mobile-label{display:none}
.pager{justify-content:center;gap:18px;font-size:13px;padding:14px 0;border-top:1px solid #edf0f5}
.pager button:disabled{color:#8995a6;cursor:default}
.el-skeleton,.notice{padding:42px 16px}
.notice{text-align:center;color:#53637b;font-size:14px}
.notice button{color:var(--blue);padding:6px}
@media(max-width:1080px){
  th:last-child{width:192px}
}
@media(max-width:960px){
  .toolbar{padding:0 16px}
  th:first-child,td:first-child{padding-left:16px}
  th,td{padding-inline:7px}
  th:last-child,td:last-child{padding-right:12px}
}
@media(max-width:730px){
  .toolbar{padding:0 14px;gap:4px 10px}
  .views{gap:22px}
  .views button{height:48px;font-size:14px}
  .task-filters{gap:12px}
  .task-filters label,.task-filters select,.pager button,.notice button{min-height:44px}
  table,tbody{display:block}
  thead{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}
  tbody tr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 8px;padding:16px}
  tbody tr+tr{border-top:1px solid #e6ebf3}
  td,td:first-child,td:last-child{border:0;padding:0;width:auto;height:auto;line-height:1.5}
  .task{grid-column:1/-1}
  .task-name{color:#2051a3}
  .status{grid-row:2;grid-column:2;text-align:right}
  .project,.status,.dates{font-size:13px}
  .project a{color:#5c6b83}
  .dates{grid-column:1/-1}
  .mobile-label{display:inline}
  .pager{gap:10px}
}
@media(max-width:555px){
  .task-filters{flex-basis:100%;justify-content:space-between;gap:4px;margin-bottom:6px}
  .task-filters select:only-child{margin-left:auto}
  .result-count{font-size:12px;margin-left:auto}
  .views{gap:15px}
  .ordering{display:none}
}
</style>
