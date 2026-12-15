<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { NodeItem, User } from '../api/types'
import { api, ApiError } from '../api/client'
import { useAuthStore } from '../stores/auth'
import { hasAssignableOwner } from '../utils/member'
import { canManageNode, isNodeClosed } from '../utils/permissions'
import { errorText, isDefiniteFailure } from '../composables/useTaskEntryGuard'
import { useProgressDraft, progressDraftKey } from '../composables/useWorkItemDraft'

const props = defineProps<{ node: NodeItem; members?: User[]; disabled?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const auth = useAuthStore()
const editable = computed(() => !isNodeClosed(props.node) && canManageNode(auth.user, props.members || [], props.node))
const canStart = computed(() => hasAssignableOwner(props.node.ownerId, props.members ?? (auth.user ? [auth.user] : [])))
const busy = ref(false)
const noteOpen = ref(false)
const editor = ref<{ focus: () => void }>()
const text = ref('')
const markBlocked = ref(false)
const draft = useProgressDraft()
const draftKey = computed(() => progressDraftKey(auth.user?.id || 0, props.node.projectId, props.node.id))
watch(draftKey, key => {
  noteOpen.value = false
  draft.start(key, '')
  if (draft.corrupt.value) draft.discardCorrupt()
  text.value = draft.restore() || ''
  markBlocked.value = false
}, { immediate: true })
watch(text, value => draft.persist(value, '进展'), { flush: 'sync' })
watch(() => props.node.flags?.blocked, () => { markBlocked.value = false })

type Action = 'note' | 'unblock' | 'start' | 'deliver'
async function act(action: Action) {
  if (!editable.value || busy.value || props.disabled) return
  const node = props.node
  const key = draftKey.value
  const path = '/nodes/' + node.id
  const expectedStatus = node.status
  const submitted = draft.captureSubmitted(text.value)
  busy.value = true
  try {
    if (action === 'deliver' || action === 'unblock') {
      const current = action === 'deliver' && node.openBugCount == null ? await api<NodeItem>('GET', path) : node
      const warning = current.openBugCount ? ' 仍有 ' + current.openBugCount + ' 个 Bug 待处理，交付后继续跟踪。' : ''
      const title = action === 'deliver' ? '确认交付' : '解除受阻'
      const prompt = action === 'deliver' ? '确认「' + node.name + '」达到交付要求，相关资料已检查？' + warning : '确认「' + node.name + '」的阻塞问题已解决？'
      try { await ElMessageBox.confirm(prompt, title, { confirmButtonText: title, cancelButtonText: action === 'deliver' ? '继续检查' : '取消' }) }
      catch { return }
    }
    if (key !== draftKey.value || !editable.value) return
    if (action === 'note') {
      const content = text.value.trim()
      if (!content) return
      await api('POST', path + '/notes', { content, ...(markBlocked.value ? { block: true, expectedStatus } : {}) })
      draft.clearSubmitted(submitted)
      if (key !== draftKey.value) return
      draft.stop()
      text.value = ''
      draft.start(key, '')
      markBlocked.value = false
      noteOpen.value = false
    } else if (action === 'unblock') await api('POST', path + '/unblock')
    else await api('POST', path + '/status', { status: action === 'start' ? 'IN_PROGRESS' : 'DONE', expectedStatus })
    if (key !== draftKey.value) return
    ElMessage.success({ note: '进展已更新', deliver: '已确认交付', start: '任务已开始', unblock: '已解除受阻' }[action])
    emit('changed')
  } catch (e) {
    if (key !== draftKey.value) return
    ElMessage.error(isDefiniteFailure(e) ? errorText(e) : '结果未确认，请刷新核对后再操作')
    if (action !== 'note' || (e instanceof ApiError && e.status === 409)) emit('changed')
  } finally { busy.value = false }
}
</script>

<template>
  <div v-if="editable" class="task-actions">
    <el-popover v-model:visible="noteOpen" :persistent="false" placement="bottom-end" trigger="click" width="min(380px, calc(100vw - 32px))" @after-enter="editor?.focus()">
      <template #reference><el-button type="primary" plain :disabled="busy || disabled">{{ text ? '继续写' : '写进展' }}</el-button></template>
      <div class="quick-progress">
        <strong>{{ node.name }}</strong>
        <el-input ref="editor" v-model="text" :disabled="busy" type="textarea" :rows="3" maxlength="500" aria-label="本次进展" placeholder="进展如何，遇到了什么困难？" />
        <div class="progress-actions">
          <el-checkbox v-if="!node.flags.blocked" v-model="markBlocked" :disabled="busy">同时标记受阻</el-checkbox>
          <el-button type="primary" :disabled="!text.trim() || disabled" :loading="busy" @click="act('note')">{{ markBlocked ? '发布并报受阻' : '发布进展' }}</el-button>
        </div>
      </div>
    </el-popover>
    <el-button v-if="node.flags.blocked" :disabled="busy || disabled" @click="act('unblock')">解除受阻</el-button>
    <el-button v-else-if="node.status === 'IN_PROGRESS'" :disabled="busy || disabled" @click="act('deliver')">确认交付</el-button>
    <el-button v-else-if="canStart" :disabled="busy || disabled" @click="act('start')">开始工作</el-button>
  </div>
</template>

<style scoped>
.task-actions,.progress-actions{display:flex;gap:6px;align-items:center;justify-content:flex-end}
.task-actions .el-button{margin:0;padding-inline:9px;font-size:13px}
.quick-progress{display:grid;gap:12px;overflow-wrap:anywhere}
.progress-actions{flex-wrap:wrap;justify-content:space-between}
@media(max-width:650px){.task-actions .el-button,.progress-actions .el-button,.progress-actions .el-checkbox{min-height:44px}}
</style>
