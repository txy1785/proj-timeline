<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { api } from '../api/client'
import type { NodeItem, WorkspaceDeliveryPage } from '../api/types'
import { memberTasks } from '../utils/member'
import { boundedPage } from '../utils/pagination'
import { hasWorkItemRisk } from '../utils/workItem'
import { daysBetween, shortDate } from '../utils/date'
import LatestProgress from './LatestProgress.vue'

const sections = {
  doing: { title:'进行中', empty:'暂时没有进行中的任务', scope:'OPEN', status:'IN_PROGRESS' },
  next: { title:'接下来', empty:'没有待开始的任务', scope:'OPEN', status:'NOT_STARTED' },
  done: { title:'最近交付', empty:'还没有已交付的任务', scope:'DONE', status:undefined }
} as const
const props = defineProps<{ kind: keyof typeof sections; ownerId: number; page: number }>()
const emit = defineEmits<{ page: [value: number] }>()
const section = computed(() => sections[props.kind])
const size = 4
const result = ref<WorkspaceDeliveryPage>()
const error = ref('')
const loading = ref(false)
let version = 0

async function load() {
  const current = ++version
  const { scope, status } = section.value
  error.value = ''
  loading.value = true
  result.value = undefined
  try {
    const value = await api<WorkspaceDeliveryPage>('GET', '/workspace/deliveries', undefined,
      { ownerId:props.ownerId, scope, status, page:props.page, size })
    if (current !== version) return
    const page = boundedPage(value.total, size, props.page)
    if (page !== props.page) { emit('page', page); return }
    result.value = value
  } catch (e) {
    if (current === version) error.value = (e as Error).message
  } finally {
    if (current === version) loading.value = false
  }
}
watch(() => [props.ownerId, props.kind, props.page], load, { immediate:true })
onBeforeUnmount(() => { version++ })

function dateLabel(date: string) {
  return date.slice(0,4) === result.value?.businessDate?.slice(0,4) ? shortDate(date) : date
}
function deadline(node: NodeItem) {
  if (!node.planEnd) return node.planStart ? '未定截止日' : '待排期'
  const today = result.value?.businessDate
  if (hasWorkItemRisk(node, 'overdue')) {
    const days = today && daysBetween(node.planEnd, today)
    return days && days > 0 ? '逾期 '+days+' 天' : '已逾期'
  }
  return node.planEnd === today ? '今天到期' : dateLabel(node.planEnd)+' 截止'
}
</script>

<template>
  <section class="member-tasks" :class="kind" :aria-label="section.title" :aria-busy="loading">
    <header>
      <h2>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="8"/>
          <path v-if="kind==='doing'" d="M10 2a8 8 0 0 1 0 16z" fill="currentColor"/>
          <path v-if="kind==='done'" d="m6 10 3 3 5-6"/>
        </svg>
        {{ section.title }} <span v-if="result">{{ result.total }}</span>
      </h2>
      <div v-if="result && result.total>size" class="pager">
        <button :aria-label="section.title+'上一页'" :disabled="page===1" @click="emit('page', page-1)">‹</button>
        <span aria-live="polite">{{ page }}/{{ Math.ceil(result.total/size) }}</span>
        <button :aria-label="section.title+'下一页'" :disabled="page*size>=result.total" @click="emit('page', page+1)">›</button>
      </div>
    </header>
    <el-skeleton v-if="loading" :rows="3" animated />
    <div v-else-if="error" class="notice" role="alert">{{ error }} <el-button link type="primary" @click="load">重试</el-button></div>
    <p v-else-if="!result?.list.length" class="notice">{{ section.empty }}</p>
    <article v-for="node in result?.list" :key="node.id">
      <RouterLink class="task-name" :to="'/nodes/'+node.id">{{ node.name }}</RouterLink>
      <RouterLink class="project" :to="memberTasks(node.projectId, ownerId, kind==='done' ? 'DONE' : undefined)" :title="'查看此人在'+node.projectName+'的任务'">
        {{ node.projectName }} <span aria-hidden="true">↗</span>
      </RouterLink>
      <div v-if="kind==='done'" class="dates">{{ node.actualEnd ? node.actualEnd+' 交付' : '交付日期未记录' }}</div>
      <div v-else class="dates">
        <span v-if="hasWorkItemRisk(node,'blocked')" class="purple">受阻</span>
        <span v-if="kind==='next' && node.planStart && node.planStart!==node.planEnd">计划 {{ dateLabel(node.planStart) }} 开始</span>
        <span :class="{danger:hasWorkItemRisk(node,'overdue')}" :title="node.planEnd ? '截止日 '+node.planEnd : ''">{{ deadline(node) }}</span>
      </div>
      <LatestProgress :node="node" />
    </article>
  </section>
</template>

<style scoped>
.member-tasks{min-width:0;overflow-wrap:anywhere;--status:#73849f}
.doing{--status:var(--blue)}.done{--status:var(--success)}
header,.pager,h2,.dates{display:flex;align-items:center}
header{min-height:54px;justify-content:space-between;gap:6px;flex-wrap:wrap;border-bottom:1px solid var(--line)}
.member-tasks h2{margin:0;font-size:16px;gap:8px;line-height:1.5}
h2 svg{width:17px;height:17px;fill:none;stroke:var(--status);stroke-width:1.7;color:var(--status);stroke-linejoin:round}
h2 span{font-size:14px;font-weight:500;color:#556781}
.pager{font-size:12px;color:#52617b;gap:2px;font-variant-numeric:tabular-nums}
.pager button{background:transparent;cursor:pointer;font-size:21px;border:0;border-radius:5px;line-height:1;color:var(--navy);width:32px;height:32px}
.pager button:disabled{color:#b6bfce;cursor:default}.pager button:enabled:hover{background:#edf3ff;color:var(--blue)}
article{padding:16px 0}article+article{border-top:1px solid #e7ebf2}
.task-name{display:block;width:fit-content;font-size:15px;font-weight:600;color:#1c2c47;line-height:1.5}
.project,.dates,.notice{font-size:13px;color:#586b84}.project{display:block;width:fit-content;margin-top:4px}
.project span{font-size:12px}.task-name:hover,.project:hover{color:var(--blue);text-decoration:underline}
.dates{flex-wrap:wrap;gap:2px 12px;margin-top:8px;font-variant-numeric:tabular-nums}
.danger,.purple{font-weight:600}.notice{padding:18px 0;margin:0}
article :deep(.latest-line){margin-top:8px;font-size:13px;line-height:1.65}
article :deep(.latest-note){padding-left:9px;border-left:2px solid #d6dfed}
.el-skeleton{padding-top:16px}
@media(max-width:760px){.pager button{width:44px;height:44px}.task-name{padding:8px 0}.project{padding:5px 0;margin:0}article{padding:7px 0 16px}}
</style>
