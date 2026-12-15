<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../api/client'
import type { DeliveryWorkloadPerson as Person } from '../api/types'
import MemberMetricDialog from '../components/MemberMetricDialog.vue'
import DeliveryMeter from '../components/DeliveryMeter.vue'
import MemberPicker from '../components/MemberPicker.vue'
import MemberTaskList from '../components/MemberTaskList.vue'
import { useAuthStore } from '../stores/auth'
import { useAppStore } from '../stores/app'
import { distinctLabels } from '../utils/format'
import { memberFilter, memberMetrics as metrics, type MemberMetric } from '../utils/member'

interface Workload { weekStart: string; weekEnd: string; people: Person[] }
const columns = ['doing', 'next', 'done'] as const
type Column = typeof columns[number]

const auth = useAuthStore()
const app = useAppStore()
const route = useRoute()
const router = useRouter()
const week = ref('')
const data = ref<Workload>()
const loading = ref(true)
const error = ref('')
const people = computed(() => data.value?.people || [])
// 只将没有任何任务或 Bug 的成员移到末尾，同一组沿用接口姓名顺序。
function isIdle(p: Person) {
  return p.deliveryDoneCount === 0 && !p.deliveryOpenCount && !p.openBugCount
}
const roster = computed(() => [...people.value].sort((a,b) => Number(isIdle(a)) - Number(isIdle(b))))
const names = computed(() => distinctLabels(people.value, ['全部成员']))
const owner = computed(() => memberFilter(route.query))
const selected = computed(() => people.value.find(p => String(p.id) === owner.value))
const followUps = computed(() => metrics.filter(m => m.key === 'deliveryOverdueCount' || m.key === 'openBugCount' || m.key === 'overdueBugCount'))
let loadVersion = 0

function selectMember(id: string) {
  if (id === owner.value) return
  const target = { path:'/workload', query:id === 'all' ? {} : {ownerId:id} }
  if (owner.value === 'all') void router.push(target)
  else void router.replace(target)
}
function sectionPage(kind: Column) {
  const raw = route.query[kind + 'Page']
  const n = Number(raw)
  return typeof raw === 'string' && Number.isSafeInteger(n) && n > 0 && n <= 1000000 ? n : 1
}
function setPage(kind: Column, page: number) {
  void router.replace({ query:{ ...route.query, [kind + 'Page']:page > 1 ? page : undefined } })
}
function metricLabel(metric: MemberMetric) {
  if (metric.key === 'deliveryWeekDueCount' && week.value) return '所选周到期'
  return metric.label
}
async function load() {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const value = await api<Workload>('GET', '/workload', undefined, week.value ? { week:week.value } : undefined)
    if (version === loadVersion) data.value = value
  } catch (e) {
    if (version === loadVersion) { error.value = (e as Error).message; data.value = undefined }
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

const detail = ref<{ memberId:number; title:string; metric:MemberMetric }>()
function showDetails(person: Person, metric: MemberMetric) {
  detail.value = { memberId:person.id, metric, title:names.value.get(person.id) + ' · ' + metricLabel(metric) }
}

// 离开名单后重新核对可读人员与交付、Bug 汇总，再加载对应的任务列。
// 保留同一账号的搜索框，允许慢请求完成前继续切人。
watch([() => auth.user?.id, () => auth.user?.globalRole, () => app.businessDate, owner], ([id, role], [lastId, lastRole]) => {
  detail.value = undefined
  if (id !== lastId || role !== lastRole) data.value = undefined
  if (auth.authenticated) void load()
  else loadVersion++
}, { immediate:true })
onBeforeUnmount(() => { loadVersion++ })
</script>

<template>
  <div class="member-progress">
    <header class="page-head">
      <div>
        <h1>成员进度</h1>
        <p>仅统计你能查看的进行中项目<span v-if="owner==='all'">，点击姓名查看个人进度</span></p>
      </div>
      <div v-if="data" class="picker-row">
        <RouterLink v-if="owner!=='all'" to="/workload" replace><span aria-hidden="true">← </span>全部成员</RouterLink>
        <MemberPicker
          :people="people" :model-value="owner" all-label="全部成员" label="按姓名查找成员"
          @update:model-value="selectMember" />
      </div>
    </header>

    <el-alert v-if="error" :title="error" type="error" :closable="false"><el-button @click="load">重试</el-button></el-alert>
    <el-skeleton v-else-if="loading" :rows="6" animated />
    <section v-else-if="selected" class="surface profile" :aria-label="names.get(selected.id)+'的工作进度'">
      <div class="person-summary">
        <h2>{{ names.get(selected.id) }}</h2>
        <DeliveryMeter
          v-if="selected.deliveryDoneCount!=null" :done="selected.deliveryDoneCount"
          :total="selected.deliveryDoneCount+selected.deliveryOpenCount" :label="names.get(selected.id)+'的跨项目交付比例'" />
        <div class="follow-ups">
          <template v-for="item in followUps" :key="item.key">
            <button v-if="selected[item.key]" :class="{soon:item.overdue}" @click="showDetails(selected, item)">
              {{ item.label }} <strong>{{ selected[item.key] }}</strong> <span aria-hidden="true">›</span>
            </button>
          </template>
        </div>
      </div>
      <div class="columns">
        <MemberTaskList
          v-for="kind in columns" :key="kind" :kind="kind" :owner-id="selected.id"
          :page="sectionPage(kind)" @page="setPage(kind, $event)" />
      </div>
    </section>
    <section v-else-if="owner!=='all'" class="surface empty">
      <h2>找不到这位成员，或你没有查看权限</h2>
      <RouterLink to="/workload" replace>查看全部成员</RouterLink>
    </section>
    <section v-else-if="data" class="surface roster" aria-label="成员列表">
      <div class="roster-toolbar">
        <strong>全部成员 <span>{{ people.length }}</span></strong>
        <div class="week">
          <span>计划交付周</span>
          <el-date-picker
            v-model="week" value-format="YYYY-MM-DD" :placeholder="data.weekStart+' 至 '+data.weekEnd"
            format="YYYY-MM-DD" aria-label="选择计划交付周" @change="load" />
        </div>
      </div>
      <table v-if="people.length">
        <thead>
          <tr>
            <th scope="col">姓名</th><th scope="col">已交付 / 总任务</th>
            <th v-for="item in metrics" :key="item.key" scope="col">{{ metricLabel(item) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in roster" :key="p.id" :class="{idle:isIdle(p)}">
            <td>
              <RouterLink class="person-name" :to="{path:'/workload',query:{ownerId:p.id}}">
                {{ names.get(p.id) }} <span aria-hidden="true">›</span>
              </RouterLink>
            </td>
            <td v-if="isIdle(p)" :colspan="metrics.length+1" class="muted">暂无任务</td>
            <template v-else>
              <td>
                <DeliveryMeter
                  v-if="p.deliveryDoneCount!=null" compact :done="p.deliveryDoneCount"
                  :total="p.deliveryDoneCount+p.deliveryOpenCount" :label="names.get(p.id)+'的跨项目交付比例'" />
                <span v-else>—</span>
              </td>
              <td v-for="item in metrics" :key="item.key" :data-label="metricLabel(item)">
                <button
                  v-if="p[item.key]" :class="{soon:item.overdue}" :title="names.get(p.id)+' · '+metricLabel(item)"
                  @click="showDetails(p, item)">{{ p[item.key] }}</button>
                <span v-else class="zero">0</span>
              </td>
            </template>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted">当前范围暂无成员</p>
      <p class="roster-note">{{ data.weekStart }} 至 {{ data.weekEnd }} 的到期数只统计待交付任务。切换周只影响这一列。</p>
    </section>

    <MemberMetricDialog
      v-if="detail && data" :key="detail.memberId+'-'+detail.metric.key" v-bind="detail"
      :week-start="data.weekStart" :week-end="data.weekEnd"
      @close="detail=undefined" />
  </div>
</template>

<style scoped>
.member-progress{font-size:14px;overflow-wrap:anywhere}
.page-head h1{font-size:25px}
.page-head p,.roster-note,.week,.roster-toolbar strong span{color:#576983;font-weight:400;font-size:13px}
.picker-row,.person-summary,.follow-ups,.roster-toolbar,.week{display:flex;align-items:center;flex-wrap:wrap;gap:12px 20px}
.picker-row{max-width:100%}.picker-row a,.person-name{color:var(--blue);display:inline-flex;align-items:center;min-height:40px}
a:hover{text-decoration:underline}
.member-progress button{background:none;border:0;color:var(--blue);padding:0 6px;min-width:36px;min-height:36px;cursor:pointer;font:inherit}
.member-progress button:hover{background:#f2f6fc;border-radius:6px;text-decoration:underline}
.member-progress .soon{color:var(--danger)}
.surface{border-radius:12px;box-shadow:0 2px 7px #162e5810}
.profile{padding:0 22px}
.person-summary{min-height:86px;padding:18px 0;border-bottom:1px solid var(--line);column-gap:28px}
.person-summary h2{margin:0;font-size:20px;max-width:100%}
.follow-ups{gap:4px 12px;margin-left:auto}
.follow-ups button span,.person-name span{margin-left:4px;font-size:17px}
.columns{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:14px 0 18px}
.member-tasks{padding:0 20px;min-height:184px}
.member-tasks:first-child{padding-left:0}.member-tasks:last-child{padding-right:0}
.member-tasks+.member-tasks{border-left:1px solid var(--line)}
.roster{padding:0;overflow:hidden}
.roster-toolbar{padding:14px 18px;justify-content:space-between}
.roster-toolbar strong{font-size:16px}.roster-toolbar strong span{margin-left:4px}
.week{gap:8px;max-width:100%}.week :deep(.el-input){max-width:100%;width:242px}
.week :deep(input::placeholder){color:#54647a}
table{width:100%;border-collapse:collapse;line-height:1.45;font-variant-numeric:tabular-nums}
th,td{text-align:center;padding:10px 6px;border-block:1px solid #e6ebf3}
th{background:#f6f8fb;color:#53647e;font-size:13px;font-weight:500}
:is(td,th):first-child{text-align:left;padding-left:18px;max-width:170px}
:is(td,th):nth-child(2){text-align:left;width:142px}
.idle td{padding-block:4px}.idle .muted{font-size:13px}
.person-name,td button{font-weight:600}.zero{color:#697b96}
tr:hover td{background:#fbfcff}
.roster p{margin:16px 18px}
@media(max-width:1020px){
  .member-tasks{padding:0 12px}.profile{padding:0 14px}
}
@media(max-width:780px){
  thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  table,tbody{display:block}
  tr{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));align-items:center;gap:8px 0;border-top:1px solid var(--line);padding:12px}
  td{border:none;padding:0}
  td:first-child,td:nth-child(2){grid-column:span 3;max-width:100%;width:auto;padding:0}
  .delivery-meter.compact{margin-left:auto}
  .idle{padding-block:3px}.idle .muted{text-align:right}.idle td{padding-block:0}
  td[data-label]::before{content:attr(data-label);display:block;color:#586b84;font-size:12px}
  .zero,td button{line-height:44px;min-width:44px}
}
@media(max-width:760px){
  .columns{display:block;padding:0}
  .member-tasks{padding:0;min-height:0}.member-tasks+.member-tasks{border-left:none;border-top:1px solid var(--line)}
  .person-summary{gap:10px 18px}.follow-ups{margin-left:0}.follow-ups:empty{display:none}
  .picker-row{width:100%;justify-content:space-between;gap:8px}.picker-row .member-picker{flex:1 1 135px;max-width:240px}
  .member-progress button,.picker-row a,.person-name{min-height:44px}
}
@media(max-width:600px){
  .roster-toolbar{padding:14px 12px}.week{align-items:flex-start;flex-direction:column}
  tr{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:4px}
  td:first-child{grid-column:span 1}td:nth-child(2){grid-column:span 2}
  .person-summary .delivery-meter{width:100%}
  .roster p{margin:14px 12px}
}
</style>
