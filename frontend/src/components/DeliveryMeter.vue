<script setup lang="ts">
import { computed } from 'vue'
import { deliveredPercent } from '../utils/progress'

const props = defineProps<{ done: number; total: number; label: string; compact?: boolean; ring?: boolean }>()
const percent = computed(() => deliveredPercent(props.done, props.total))
</script>

<template>
  <el-progress
    v-if="ring && total" type="circle" :width="72" :stroke-width="6" :percentage="percent"
    color="var(--success)" :aria-label="label" class="delivery-ring">
    <strong>{{ percent }}%</strong>
    <span>交付率</span>
  </el-progress>
  <div v-else class="delivery-meter" :class="{ compact }">
    <template v-if="total">
      <div class="meter-stats">
        <span><template v-if="!compact">已交付 </template>{{ done }} / {{ total }}<template v-if="!compact"> 项</template></span>
        <strong>{{ percent }}%</strong>
      </div>
      <el-progress :percentage="percent" :show-text="false" color="var(--success)" :aria-label="label" />
    </template>
    <span v-else class="muted">暂无任务</span>
  </div>
</template>

<style scoped>
.delivery-meter{width:184px;max-width:100%;font-size:14px;font-variant-numeric:tabular-nums;color:#435470}
.meter-stats{display:flex;align-items:baseline;justify-content:space-between;gap:8px;white-space:nowrap}
strong{color:var(--navy);font-size:16px}
.el-progress{margin-top:6px}
.delivery-ring{margin:0;flex:none;--el-fill-color-light:#e7edf3}
.delivery-ring strong,.delivery-ring span{display:block;line-height:1.25}
.delivery-ring strong{font-size:18px;font-variant-numeric:tabular-nums}
.delivery-ring span{color:#566882;font-size:11px;margin-top:1px}
@media(max-width:490px){.delivery-ring{transform:scale(.92)}}
.compact{width:116px;font-size:13px}
.compact strong{font-size:13px;font-weight:600}
</style>
