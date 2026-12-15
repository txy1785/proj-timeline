<script setup lang="ts">
import type { NodeItem } from '../api/types'
import { formatDateTime, formatProgressText } from '../utils/format'
import { hasWorkItemRisk } from '../utils/workItem'
defineProps<{ node: NodeItem }>()
</script>

<template>
  <div v-if="hasWorkItemRisk(node, 'blocked') && node.blockedReason && node.blockedReason !== node.latestNote" class="latest-line purple">受阻 · {{ formatProgressText(node.blockedReason) }}</div>
  <div v-if="hasWorkItemRisk(node, 'overdue') && node.overdueReason && node.overdueReason !== node.latestNote" class="latest-line danger">逾期 · {{ formatProgressText(node.overdueReason) }}</div>
  <RouterLink v-if="node.latestNote" class="latest-line latest-note" :to="'/nodes/' + node.id + '?tab=records'">
    <span>{{ node.latestNoteBy }} · {{ formatDateTime(node.latestNoteAt).slice(5,16) }}</span> {{ formatProgressText(node.latestNote) }}
  </RouterLink>
</template>

<style scoped>
.latest-line{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;margin-top:5px;line-height:1.55;font-size:13px}
.latest-note{color:#445672}.latest-note span{color:var(--muted);font-size:12px;margin-right:4px}.latest-note:hover{color:var(--blue)}
</style>
