<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '../api/client'
import type { NodeItem, User } from '../api/types'
import { errorText, isDefiniteFailure, UNKNOWN_HINT } from '../composables/useTaskEntryGuard'
import { selectableMembers } from '../utils/member'

const props = defineProps<{
  projectId: number
  targets: { value: string; label: string; ownerId?: number }[]
  defaultTarget: string
  scope?: string
  members: User[]
  fixed?: boolean
  disabled?: boolean
  afterCreate: (node: NodeItem) => Promise<void>
}>()
const emit = defineEmits<{ busy: [value: boolean]; refresh: [] }>()
const quickInput = ref<{focus: () => void}>()
const quickTitle = ref('')
const quickTarget = ref(props.defaultTarget)
const quickOwner = ref<number | undefined>()
const ownerTouched = ref(false)
const quickDate = ref('')
const quickSaving = ref(false)
const quickUnknown = ref('')
const locked = computed(() => props.disabled || quickSaving.value)
const target = computed(() => props.targets.find(item => item.value === quickTarget.value))
const showGroup = computed(() => !props.fixed && (props.targets.length > 1 || target.value?.value !== 'project'))
const hasDraft = computed(() => !!quickTitle.value.trim())
const needsTarget = computed(() => !props.fixed && !target.value && hasDraft.value)

// 连续录入时保留选择。已有标题的草稿失去原分组时，即使只余一个选项也要等用户重选。
watch([() => props.targets, () => props.defaultTarget, () => props.scope], ([, value, scope], [, previous, previousScope]) => {
  if (hasDraft.value) {
    if (!target.value) quickTarget.value = ''
    return
  }
  if (!target.value || value !== previous || scope !== previousScope) quickTarget.value = value
})
watch(() => target.value?.ownerId, owner => {
  if (!ownerTouched.value) quickOwner.value = owner
}, { immediate: true })

async function quickCreate() {
  const name = quickTitle.value.trim()
  if (quickUnknown.value) { ElMessage.warning(`请先刷新核对「${quickUnknown.value}」是否已创建`); return }
  if (!name || locked.value || !target.value) return
  quickSaving.value = true
  emit('busy', true)
  try {
    const node = await api<NodeItem>('POST', `/projects/${props.projectId}/nodes`, {
      name, moduleId: quickTarget.value === 'project' ? null : Number(quickTarget.value),
      ...(ownerTouched.value ? { ownerId: quickOwner.value || null } : {}),
      ...(quickDate.value ? { planEnd: quickDate.value } : {})
    })
    quickTitle.value = ''
    ElMessage.success('已添加任务')
    await props.afterCreate(node)
  } catch (err) {
    if (isDefiniteFailure(err)) ElMessage.error(errorText(err))
    else { quickUnknown.value = name; ElMessage.warning(`「${name}」${UNKNOWN_HINT}`) }
  } finally {
    quickSaving.value = false
    emit('busy', false)
    void nextTick(() => quickInput.value?.focus())
  }
}
function onQuickKeydown(event: KeyboardEvent) { if (!event.isComposing) void quickCreate() }

// 只在输入框空闲时为新组准备首条任务，不能更改尚未提交的任务归属。
function prepareGroup(id: number) {
  if (props.fixed || locked.value || quickTitle.value || quickDate.value || ownerTouched.value || quickUnknown.value) return
  if (props.targets.some(item => item.value === String(id))) quickTarget.value = String(id)
}
defineExpose({ prepareGroup, hasDraft, needsTarget })
</script>

<template>
  <div class="quick-create" :class="{ expanded: !!quickTitle || !!quickDate, 'with-group': showGroup }">
    <el-input ref="quickInput" v-model="quickTitle" class="quick-title" maxlength="200" :disabled="locked && !needsTarget" :readonly="locked && needsTarget" placeholder="要做什么？输入标题，回车添加" aria-label="快速添加任务" @keydown.enter.prevent="onQuickKeydown" />
    <el-select v-if="showGroup && (targets.length > 1 || !target)" v-model="quickTarget" :disabled="locked" placeholder="重新选择分组" aria-label="新任务分组">
      <el-option v-for="item in targets" :key="item.value" :label="item.label" :value="item.value" />
    </el-select>
    <span v-else-if="showGroup" class="location" :title="target?.label">{{ target?.label }}</span>
    <el-select v-model="quickOwner" :disabled="locked" clearable placeholder="未分配" aria-label="新任务负责人" @change="ownerTouched=true">
      <el-option v-for="person in selectableMembers(members)" :key="person.id" :value="person.id" :label="person.name" />
    </el-select>
    <el-date-picker v-model="quickDate" style="width:100%;min-width:0;--el-date-editor-width:100%" :disabled="locked" aria-label="新任务截止日" placeholder="定日期" type="date" value-format="YYYY-MM-DD" />
    <el-button class="add-task" type="primary" :loading="quickSaving" :disabled="locked || !quickTitle.trim() || !target || !!quickUnknown" @click="quickCreate">添加任务</el-button>
  </div>
  <p v-if="needsTarget" class="quick-notice" role="alert">{{ !targets.length ? '已无添加任务的权限，已保留你填写的标题。' : !defaultTarget ? '当前分组不可用，请清除筛选后重新选择分组。' : '原分组已不可用，请重新选择分组。' }}</p>
  <el-alert v-if="quickUnknown" class="quick-unknown" type="warning" :closable="false" :title="`「${quickUnknown}」${UNKNOWN_HINT}`">
    <el-button link type="primary" @click="emit('refresh')">刷新</el-button>
    <el-button link type="primary" @click="quickUnknown=''">已核对，继续新建</el-button>
  </el-alert>
</template>

<style scoped>
.quick-create,.quick-unknown{margin-bottom:12px}
.quick-notice{margin:0 0 12px;color:var(--danger);font-size:14px}
.quick-create{display:grid;grid-template-columns:minmax(0,1fr) minmax(100px,130px) 148px auto;gap:8px;align-items:center}
.quick-create.with-group{grid-template-columns:minmax(0,1fr) minmax(100px,155px) minmax(88px,120px) 148px auto}
.quick-create>*{min-width:0}
.location{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media(max-width:1100px){
  .quick-create.with-group{grid-template-columns:minmax(100px,1fr) minmax(90px,1fr) 148px auto}
  .with-group>.quick-title{grid-column:1/-1}
}
@media(max-width:650px){
  .quick-create,.quick-create.with-group{grid-template-columns:minmax(0,1fr) minmax(138px,1fr)}
  .quick-title,.quick-create:not(.with-group)>.add-task{grid-column:1/-1}
  .quick-create:not(.expanded):not(:focus-within){grid-template-columns:minmax(0,1fr) auto}
  .quick-create:not(.expanded):not(:focus-within)>:not(.quick-title,.add-task){display:none}
  .quick-create:not(.expanded):not(:focus-within)>.quick-title{grid-column:1}
  .quick-create:not(.expanded):not(:focus-within)>.add-task{grid-column:2}
  .quick-create>.el-button,.quick-create :deep(.el-select__wrapper),.quick-create :deep(.el-input__wrapper){min-height:44px}
  .quick-create :deep(.el-date-editor){height:44px}
  .quick-create>.el-button{width:100%}
  .quick-create .el-date-editor :deep(.el-input__wrapper){padding-inline:6px}
}
</style>
