<script setup lang="ts">
import { computed } from 'vue'
import { deliveredPercent } from '../utils/progress'

const props = defineProps<{ done: number; total: number; label: string; compact?: boolean }>()
const percent = computed(() => deliveredPercent(props.done, props.total))
</script>

<template>
  <div class="delivery-meter" :class="{ compact }">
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
.compact{width:116px;font-size:13px}
.compact strong{font-size:13px;font-weight:600}
</style>
