<script setup lang="ts">
import { computed } from 'vue'
import type { Timeline, User } from '../api/types'
import type { ScheduleProgress } from '../utils/progress'
import { distinctLabels } from '../utils/format'
import ProgressSummary from '../components/ProgressSummary.vue'
import MemberPicker from '../components/MemberPicker.vue'
import DeliveryMeter from '../components/DeliveryMeter.vue'

const props = defineProps<{
  project: Timeline; manager?: User; progress: ScheduleProgress; today: string; canManage: boolean
  members: User[]; owner: string; disabled: boolean
}>()
defineEmits<{ 'update:owner': [owner: string] }>()
const person = computed(() => props.members.find(member => String(member.id) === props.owner))
const personName = computed(() => person.value && distinctLabels(props.members, ['全部负责人']).get(person.value.id))
const target = computed(() => props.today ? props.project.stageTargets.filter(t => t.targetDate >= props.today)
  .sort((a,b) => a.targetDate.localeCompare(b.targetDate))[0] : undefined)
</script>

<template>
  <div class="project-brief">
    <div class="project-title">
      <h1>{{ project.name }}</h1>
      <div class="owner-progress">
        <MemberPicker
          :people="members" :model-value="owner" all-label="全部负责人" label="按负责人查看进度"
          :disabled="disabled" @update:model-value="$emit('update:owner', $event)" />
        <DeliveryMeter
          v-if="progress.total || person" :done="progress.done" :total="progress.total"
          :label="personName ? personName+'的任务交付比例' : '已登记任务交付比例'" />
      </div>
    </div>
    <div class="project-sub">
      <RouterLink v-if="person?.active && person.globalRole !== 'VIEWER'" :to="{ path:'/workload', query:{ ownerId:person.id } }">
        查看{{ personName }}的跨项目进度 <span aria-hidden="true">→</span>
      </RouterLink>
      <RouterLink v-else-if="target && owner==='all'" :to="'/projects/'+project.id+'/timeline?targets=open'">下一目标 · {{ target.name }} &nbsp; {{ target.targetDate }}</RouterLink>
      <details>
        <summary>项目概况</summary>
        <section class="surface project-info">
          <p>项目经理 {{ manager?.name || '—' }} &nbsp; {{ project.planStart }} 至 {{ project.planEnd || '未定' }}</p>
          <p v-if="project.description">{{ project.description }}</p>
          <ProgressSummary v-if="owner==='all' && (progress.total || project.modules.some(m => m.nodes?.length) || project.projectWorkItems?.length)" :progress="progress" :project-id="project.id" :today="today" />
          <div class="page-actions">
            <RouterLink v-if="canManage" :to="'/projects/'+project.id+'/settings?tab=members'">添加成员</RouterLink>
            <RouterLink :to="'/projects/'+project.id+'/timeline?targets=open'">阶段目标</RouterLink>
            <RouterLink :to="'/projects/'+project.id+'/settings'">项目设置</RouterLink>
          </div>
        </section>
      </details>
    </div>
  </div>
</template>

<style scoped>
.project-title,.project-sub{display:flex;align-items:center;flex-wrap:wrap;gap:12px 24px}
.project-title{justify-content:space-between}.project-title h1{font-size:25px;margin:0;overflow-wrap:anywhere}
.owner-progress{display:flex;align-items:center;gap:18px;max-width:100%;min-width:0}
.project-sub{font-size:13px;color:var(--muted);margin:6px 0 16px;overflow-wrap:anywhere}
.project-sub a{color:var(--blue)}details{flex:1 1 170px}details[open]{flex-basis:100%}
summary{cursor:pointer;width:fit-content}.project-info{margin-top:8px;color:var(--navy)}.project-info p{white-space:pre-wrap;margin:0 0 12px}
.project-info .page-actions{flex-wrap:wrap;gap:16px}
@media(max-width:650px){
  .project-title h1{font-size:21px}.project-title{gap:8px}
  .owner-progress{width:100%;gap:12px;justify-content:space-between;flex-wrap:wrap}
  .owner-progress .member-picker{width:clamp(142px,45%,176px)}
  .owner-progress .delivery-meter{flex:1 1 142px;max-width:184px}
  .project-sub{gap:2px 16px;margin:0 0 6px}summary,.project-sub a{display:inline-flex;align-items:center;min-height:44px}summary{display:list-item;line-height:44px}.project-info{padding:12px}
}
</style>
