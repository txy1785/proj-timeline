<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { NodeItem, User } from '../api/types'
import { api } from '../api/client'
import { useAuthStore } from '../stores/auth'
import { canManageNode, isNodeClosed } from '../utils/permissions'
import { hasAssignableOwner, selectableMembers } from '../utils/member'

const props = defineProps<{ node: NodeItem; members: User[]; field: 'owner' | 'date'; disabled?: boolean; dateAction?: boolean }>()
const emit = defineEmits<{ changed: []; busy: [value: boolean] }>()
const auth = useAuthStore()
const editable = computed(() => !isNodeClosed(props.node) && canManageNode(auth.user, props.members, props.node))
const busy = ref(false)
const revision = ref(0)
const picker = ref<{ handleOpen: () => void; focus: () => void }>()
const choosing = ref(false)
const dateLabel = computed(() => props.node.planEnd ? '改截止日' : '定截止日')
async function open() {
  if (!editable.value || props.disabled || busy.value) return
  if (props.dateAction) {
    choosing.value = true
    await nextTick()
  }
  picker.value?.focus()
  picker.value?.handleOpen()
}
watch(() => props.node.id, () => { revision.value++ })
async function update(value: string | number | null | undefined) {
  const node = props.node
  if (!editable.value || busy.value || props.disabled) return
  const owner = props.field === 'owner'
  const next = value || null
  if (next === ((owner ? node.ownerId : node.planEnd) ?? null)) return
  if (!owner && node.planStart && typeof next === 'string' && next < node.planStart) {
    ElMessage.warning('截止日不能早于开始日 ' + node.planStart)
    revision.value++
    return
  }
  busy.value = true
  emit('busy', true)
  try {
    await api('PUT', '/nodes/' + node.id, { expectedStatus: node.status, [owner ? 'ownerId' : 'planEnd']: next })
    ElMessage.success(owner ? '负责人已更新' : '截止日已更新')
  } catch (e) {
    revision.value++
    ElMessage.error((e as Error).message)
  } finally {
    busy.value = false
    emit('busy', false)
    emit('changed')
  }
}
</script>

<template>
  <span v-if="!editable" class="static-plan">{{ field === 'owner' ? node.ownerName || '未分配' : node.status === 'DONE' ? (node.actualEnd ? node.actualEnd + ' 交付' : '交付日未记录') : node.planEnd || (node.status === 'CANCELLED' ? '—' : '待排期') }}</span>
  <el-select v-else-if="field === 'owner'" :key="revision" class="task-plan" :persistent="false" :model-value="node.ownerId || undefined" :aria-label="node.name + '负责人'" :disabled="busy || disabled" :clearable="node.status === 'NOT_STARTED'" placeholder="未分配" @change="update">
    <el-option v-if="node.ownerId && !hasAssignableOwner(node.ownerId, members)" disabled :label="node.ownerName || '原负责人'" :value="node.ownerId" />
    <el-option v-for="person in selectableMembers(members)" :key="person.id" :label="person.name" :value="person.id" />
  </el-select>
  <button v-else-if="dateAction && !choosing" class="change-date" :disabled="busy || disabled" :aria-label="node.name + dateLabel" @click="open">
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/></svg>
    <slot>{{ dateLabel }}</slot>
  </button>
  <el-date-picker v-else ref="picker" :key="revision" style="width:100%;min-width:0;--el-date-editor-width:100%" class="task-plan" :model-value="node.planEnd || undefined" value-format="YYYY-MM-DD" type="date" :aria-label="node.name + '截止日'" :disabled="busy || disabled" placeholder="定日期" @visible-change="(visible:boolean) => { if (!visible) choosing=false }" @update:model-value="update" />
</template>

<style scoped>
.task-plan,.task-plan.el-date-editor{width:100%;min-width:0}
.task-plan :deep(.el-select__wrapper),.task-plan :deep(.el-input__wrapper){padding-inline:7px;box-shadow:inset 0 0 0 1px var(--line)}
.task-plan:hover :deep(.el-select__wrapper),.task-plan:hover :deep(.el-input__wrapper){box-shadow:inset 0 0 0 1px var(--blue)}
.change-date{min-height:36px;display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;border:0;border-radius:6px;background:transparent;color:var(--blue);font-size:14px;padding:0 8px}
.change-date svg{width:16px;height:16px;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;fill:none}
.change-date:hover{background:#edf3ff}
.static-plan{font-size:13px;overflow-wrap:anywhere}
@media(max-width:650px){.change-date{min-height:44px}.task-plan :deep(.el-select__wrapper),.task-plan :deep(.el-input__wrapper){min-height:44px}}
</style>
