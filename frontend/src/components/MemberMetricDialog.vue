<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../api/client'
import type { WorkspaceDeliveryPage, WorkspaceTaskPage } from '../api/types'
import type { MemberMetric } from '../utils/member'
import { NODE_STATUS_LABELS } from '../utils/workItem'
import { BUG_STATUS_LABELS } from '../utils/bug'
import { boundedPage } from '../utils/pagination'

const props = defineProps<{
  memberId: number
  title: string
  metric: MemberMetric
  weekStart: string
  weekEnd: string
}>()
const emit = defineEmits<{ close: [] }>()
const router = useRouter()
const dialog = ref(true)
const size = 20
const page = ref(1)
const loading = ref(false)
const error = ref('')
const nodes = ref<WorkspaceDeliveryPage>()
const bugs = ref<WorkspaceTaskPage>()
const total = computed(() => bugs.value?.total ?? nodes.value?.total ?? 0)
let version = 0

function acceptPage(current: number, count: number) {
  if (version !== current) return false
  const valid = boundedPage(count, size, page.value)
  if (valid === page.value) return true
  page.value = valid
  void load()
  return false
}
async function load() {
  const current = ++version
  const { key, overdue } = props.metric
  const filters = { scope:'OPEN', overdue:overdue || undefined, page:page.value, size }
  loading.value = true
  error.value = ''
  try {
    if (key === 'openBugCount' || key === 'overdueBugCount') {
      const value = await api<WorkspaceTaskPage>('GET', '/workspace/bugs', undefined, { ...filters, assigneeId:props.memberId })
      if (acceptPage(current, value.total)) bugs.value = value
    } else {
      const value = await api<WorkspaceDeliveryPage>('GET', '/workspace/deliveries', undefined, {
        ...filters, ownerId:props.memberId, status:key === 'deliveryDoingCount' ? 'IN_PROGRESS' : undefined,
        dueWeek:key === 'deliveryWeekDueCount' ? props.weekStart : undefined
      })
      if (acceptPage(current, value.total)) nodes.value = value
    }
  } catch (e) {
    if (current === version) error.value = (e as Error).message
  } finally {
    if (current === version) loading.value = false
  }
}
onMounted(load)
onBeforeUnmount(() => { version++ })
</script>

<template>
  <el-dialog v-model="dialog" :title="title" width="min(740px, 94vw)" @closed="emit('close')">
    <p v-if="metric.key==='deliveryWeekDueCount'" class="muted">计划交付日期 {{ weekStart }} 至 {{ weekEnd }}</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false">
      <el-button @click="load">重试</el-button>
    </el-alert>
    <div v-else v-loading="loading" class="detail-list">
      <article v-for="bug in bugs?.list" :key="bug.id">
        <button @click="router.push('/nodes/'+bug.nodeId+'/tasks/'+bug.id)">{{ bug.name }}</button>
        <div>{{ bug.projectName }} · <RouterLink :to="'/nodes/'+(bug.originNodeId||bug.nodeId)">{{ bug.originNodeName||bug.nodeName }}</RouterLink></div>
        <div>{{ BUG_STATUS_LABELS[bug.status] }} · {{ bug.dueDate ? bug.dueDate+' 截止' : '未设截止日' }}</div>
      </article>
      <article v-for="node in nodes?.list" :key="node.id">
        <RouterLink :to="'/nodes/'+node.id">{{ node.name }}</RouterLink>
        <div>{{ node.projectName }}</div>
        <div>{{ NODE_STATUS_LABELS[node.status] }} · {{ node.planEnd ? node.planEnd+' 截止' : '待排期' }}</div>
      </article>
      <p v-if="!loading && !total" class="muted">暂无匹配记录</p>
    </div>
    <el-pagination
      v-if="total>size && !error" v-model:current-page="page" :page-size="size" :total="total"
      :pager-count="5" layout="prev,pager,next" @current-change="load" />
  </el-dialog>
</template>

<style scoped>
.detail-list{min-height:70px;max-height:58vh;overflow-y:auto;overflow-wrap:anywhere}
.detail-list article{padding:12px 0;display:grid;grid-template-columns:1.1fr 1fr auto;align-items:center;gap:6px 16px;color:#586882;font-size:13px}
.detail-list article+article{border-top:1px solid var(--line)}
.detail-list article>button,.detail-list article>a{padding:0;text-align:left;font-size:15px;font-weight:600;overflow-wrap:anywhere;color:var(--blue)}
.el-pagination{justify-content:center;margin-top:14px;max-width:100%}
.detail-list button{background:none;border:none;cursor:pointer}
.detail-list a:hover,.detail-list button:hover{text-decoration:underline}
@media(max-width:760px){
  .detail-list article{display:flex;flex-direction:column;align-items:flex-start}
  .detail-list article>button,.detail-list article>a{min-height:44px;display:flex;align-items:center}
}
</style>
