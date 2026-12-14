<script setup lang="ts">
import { computed } from 'vue'
import type { Timeline, User } from '../api/types'
import type { ScheduleProgress } from '../utils/progress'
import ProgressSummary from '../components/ProgressSummary.vue'
import { workItemCounts, hasWorkItemRisk } from '../utils/workItem'

const props = defineProps<{ project: Timeline; manager?: User; progress: ScheduleProgress; today: string; canManage: boolean }>()
const emit = defineEmits<{ createModule: [] }>()
const target = computed(() => props.today ? props.project.stageTargets.filter(t => t.targetDate >= props.today)
  .sort((a,b) => a.targetDate.localeCompare(b.targetDate))[0] : undefined)
</script>

<template>
  <div class="project-brief">
    <div class="project-title">
      <h1>{{ project.name }}</h1>
      <div v-if="progress.total" class="delivered">
        已交付 {{ progress.done }} / {{ progress.total }} 项
        <el-progress :percentage="progress.donePercent" :show-text="false" color="#218262" aria-label="已登记任务交付比例" />
      </div>
    </div>
    <div class="project-sub">
      <RouterLink v-if="target" :to="'/projects/'+project.id+'/timeline?targets=open'">下一目标 · {{ target.name }} &nbsp; {{ target.targetDate }}</RouterLink>
      <details>
        <summary>项目信息与模块</summary>
        <section class="surface project-info">
          <p>项目经理 {{ manager?.name || '—' }} &nbsp; {{ project.planStart }} 至 {{ project.planEnd || '未定' }}</p>
          <p v-if="project.description">{{ project.description }}</p>
          <ProgressSummary v-if="progress.total || project.modules.some(m => m.nodes?.length) || project.projectWorkItems?.length" :progress="progress" :project-id="project.id" :today="today" />
          <section aria-label="功能模块" class="module-summary">
            <RouterLink v-for="module in project.modules" :key="module.id" :to="'/projects/'+project.id+'/modules/'+module.id">
              {{ module.name }} · {{ module.ownerName }} · {{ workItemCounts(module.nodes || []).done }}/{{ workItemCounts(module.nodes || []).total }} 已交付
              <span v-if="module.nodes?.some(n => hasWorkItemRisk(n,'overdue'))" class="danger">{{ module.nodes.filter(n => hasWorkItemRisk(n,'overdue')).length }} 项逾期</span>
            </RouterLink>
          </section>
          <div class="page-actions">
            <el-button v-if="canManage" @click="emit('createModule')">新建模块</el-button>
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
.project-title,.project-sub,.module-summary{display:flex;align-items:center;flex-wrap:wrap;gap:12px 24px}
.project-title{justify-content:space-between}.project-title h1{font-size:25px;margin:0;overflow-wrap:anywhere}
.delivered{min-width:144px;font-size:14px;color:#38516a}.delivered .el-progress{margin-top:6px}
.project-sub{font-size:13px;color:var(--muted);margin:6px 0 16px;overflow-wrap:anywhere}
.project-sub a{color:var(--blue)}details{flex:1 1 170px}details[open]{flex-basis:100%}
summary{cursor:pointer;width:fit-content}.project-info{margin-top:8px;color:var(--navy)}.project-info p{white-space:pre-wrap;margin:0 0 12px}
.module-summary{margin:12px 0}.project-info .page-actions{flex-wrap:wrap;gap:16px}
@media(max-width:650px){.project-title h1{font-size:21px}.project-title{gap:8px}.delivered{min-width:106px}.project-sub{gap:2px;margin:0 0 6px}summary,.project-sub a{display:inline-flex;align-items:center;min-height:44px}summary{display:list-item;line-height:44px}.project-info{padding:12px}}
</style>
