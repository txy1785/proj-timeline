<script setup lang="ts">
import { computed } from 'vue'
import { distinctLabels } from '../utils/format'

const props = defineProps<{
  people: {id: number; name: string}[]
  modelValue: string
  allLabel?: string
  disabled?: boolean
  label: string
  switchLabel?: string
}>()
defineEmits<{ 'update:modelValue': [value: string] }>()
const labels = computed(() => distinctLabels(props.people, props.allLabel ? [props.allLabel] : []))
</script>

<template>
  <el-select
    class="member-picker" filterable :model-value="modelValue" :aria-label="label"
    :disabled="disabled" placeholder="搜索成员" no-match-text="未找到成员"
    @update:model-value="$emit('update:modelValue', $event)">
    <template v-if="switchLabel" #label>{{ switchLabel }}</template>
    <template #prefix>
      <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="8" r="3.5"/><path d="M3 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 5a3.5 3.5 0 0 1 0 6M18 14a5 5 0 0 1 3 5"/></svg>
    </template>
    <el-option v-if="allLabel" :label="allLabel" value="all" />
    <el-option v-if="modelValue !== 'all' && !labels.has(Number(modelValue))" :value="modelValue" label="成员不可用" disabled />
    <el-option v-for="person in people" :key="person.id" :label="labels.get(person.id)" :value="String(person.id)" />
  </el-select>
</template>

<style scoped>
.member-picker{width:176px;max-width:100%}
svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;color:#556781}
.member-picker :deep(.el-select__wrapper){min-height:36px;border-radius:7px}
@media(max-width:650px){.member-picker :deep(.el-select__wrapper){min-height:44px}}
</style>
