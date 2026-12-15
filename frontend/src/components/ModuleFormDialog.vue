<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { api } from '../api/client'
import type { ModuleItem, User } from '../api/types'
import { useTaskEntryGuard } from '../composables/useTaskEntryGuard'
import { selectableMembers } from '../utils/member'

const props = defineProps<{ modelValue: boolean; projectId: number; module?: ModuleItem; members: User[]; defaultOwnerId?: number }>()
const emit = defineEmits<{ (e: 'update:modelValue', value: boolean): void; (e: 'saved', item: ModuleItem): void }>()
const form = reactive({ name: '', description: '', ownerId: 0 })
const saving = ref(false)
useTaskEntryGuard(() => saving.value)
watch(() => props.modelValue, open => {
  if (!open) return
  const item = props.module
  Object.assign(form, { name: item?.name || '', description: item?.description || '', ownerId: item?.ownerId || props.defaultOwnerId || 0 })
})
async function save() {
  if (saving.value) return
  if (!form.name.trim() || !form.ownerId) { ElMessage.warning('请填写分组名称和负责人'); return }
  saving.value = true
  try {
    const payload = { name: form.name.trim(), description: form.description, ownerId: form.ownerId }
    const saved = props.module
      ? await api<ModuleItem>('PUT', `/modules/${props.module.id}`, payload)
      : await api<ModuleItem>('POST', `/projects/${props.projectId}/modules`, payload)
    emit('update:modelValue', false)
    ElMessage.success(props.module ? '分组已更新' : '分组已创建')
    emit('saved', saved)
  } catch (e) { ElMessage.error((e as Error).message) } finally { saving.value = false }
}
</script>
<template>
  <el-dialog
    :model-value="modelValue" :title="module ? '编辑分组' : '新建分组'" width="min(460px, calc(100vw - 28px))"
    :close-on-click-modal="!saving" :close-on-press-escape="!saving" :show-close="!saving" @update:model-value="emit('update:modelValue', $event)">
    <el-form label-position="top" :disabled="saving" @submit.prevent="save">
      <el-form-item label="分组名称" required>
        <el-input v-model="form.name" maxlength="100" placeholder="例如：面试预约、候选人管理" />
      </el-form-item>
      <el-form-item label="分组负责人" required>
        <el-select v-model="form.ownerId" style="width:100%">
          <el-option v-for="user in selectableMembers(members)" :key="user.id" :label="user.name" :value="user.id" />
        </el-select>
        <span class="muted hint">负责人可以管理组内任务，新任务默认分给此人。</span>
      </el-form-item>
      <el-form-item label="说明（可选）"><el-input v-model="form.description" type="textarea" :rows="2" /></el-form-item>
    </el-form>
    <template #footer>
      <div class="actions">
        <slot v-if="!saving" name="delete" />
        <div><el-button :disabled="saving" @click="emit('update:modelValue', false)">取消</el-button>
          <el-button type="primary" :loading="saving" @click="save">{{ module ? '保存' : '创建分组' }}</el-button></div>
      </div>
    </template>
  </el-dialog>
</template>
<style scoped>
.hint{font-size:13px;line-height:1.6;margin-top:6px}
.actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.actions>div{margin-left:auto}
</style>
