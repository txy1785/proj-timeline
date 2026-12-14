<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, ApiError } from '../api/client'
import { useAuthStore } from '../stores/auth'
import { isNodeClosed } from '../utils/permissions'
import { hasWorkItemRisk } from '../utils/workItem'
import type { Attachment, NodeItem, NoteRecord } from '../api/types'
import type { NoteDraft } from '../composables/useNoteDraft'
import { useAppStore } from '../stores/app'
import { formatDateTime } from '../utils/format'
import { downloadMarkdown, markdownFileName } from '../utils/markdown'
import MarkdownEditor from './MarkdownEditor.vue'
import MarkdownView from './MarkdownView.vue'

/** 命名 Markdown 进展记录：列表、新建、再编辑、删除与下载；附件归属与接口路径由调用方指定。 */
const props = defineProps<{
  ownerType: 'TASK' | 'NODE'
  ownerId: number
  node?: NodeItem
  /** 列表与新建：`/tasks/{id}/notes`；单条改删：`/task-notes/{id}`。 */
  listPath: string
  itemPath: string
  category: string
  titlePrefix: string
  attachments: Attachment[]
  canWrite: boolean
  canUpload: boolean
  /** 作者本人或管理者；服务端仍做最终授权。 */
  canManage: (note: NoteRecord) => boolean
  readOnlyHint: string
  /** 页面持有的草稿；区块卸载后草稿仍保留，供出错页展示与离开提示使用。 */
  draft: NoteDraft
  /** 页面层的保存中/状态切换等忙碌标志，期间禁止改删记录。 */
  busy?: boolean
}>()
const emit = defineEmits<{
  (e: 'uploaded', attachment: Attachment): void
  (e: 'removed', attachmentId: number): void
  (e: 'count', count: number): void
  (e: 'riskChange'): void
}>()

const app = useAppStore()
const notes = ref<NoteRecord[]>([])
const loadError = ref('')
const draft = props.draft.state
const composerRef = ref<HTMLElement>()
const editor = ref<InstanceType<typeof MarkdownEditor>>()
const showTitle = ref(false)
const markBlocked = ref(false)
const explainDelay = ref(false)
const auth = useAuthStore()
const published = ref(0)
const canMark = computed(() => props.node && !isNodeClosed(props.node) && !props.node.flags.blocked && !draft.editingId)
const canExplain = computed(() => props.node && hasWorkItemRisk(props.node,'overdue') && !draft.editingId)
const submitText = computed(() => {
  if (draft.editingId) return '保存'
  if (markBlocked.value && explainDelay.value) return '发布并更新风险'
  if (markBlocked.value) return '发布并标记受阻'
  if (explainDelay.value) return '发布并说明延期'
  return props.node ? '发布进展' : '更新进展'
})

watch(() => [props.node?.planEnd,props.node?.status,props.node?.flags.blocked,draft.editingId] as const, (current, old) => {
  if (current.every((v,i) => v === old[i])) return
  markBlocked.value = false
  explainDelay.value = false
})
function explain() {
  if (!canExplain.value || pending.value) return
  explainDelay.value = true
  editor.value?.focus()
}
function submitShortcut(event: KeyboardEvent) {
  if (!props.node || event.isComposing || pending.value || !draft.text.trim()) return
  event.preventDefault()
  void save()
}
const uploading = ref(0)
const saving = ref(false)
const deleting = ref(0)
let generation = 0

const pending = computed(() => !!props.busy || saving.value || deleting.value > 0 || uploading.value > 0)
const hasDraft = props.draft.hasDraft
/** 切换新建/编辑或换记录时重建编辑器，复位源码模式与「本次上传」chips。 */
const editorKey = computed(() => `note-editor-${props.ownerType}-${props.ownerId}-${draft.editingId ?? 'new'}-${published.value}`)
/** 名称输入框隐藏 .md 后缀；保存时仍由 markdownFileName 统一补齐。与原名仅差后缀时保留原名，避免误判为已修改。 */
const stripMd = (value: string) => value.replace(/\.md$/i, '')
const titleInput = computed({
  get: () => stripMd(draft.title),
  set: (value: string) => { draft.title = stripMd(value) === stripMd(draft.originalTitle) ? draft.originalTitle : value }
})

async function load() {
  const current = ++generation
  try {
    const rows = await api<NoteRecord[]>('GET', props.listPath)
    if (current !== generation) return
    notes.value = rows; loadError.value = ''
  } catch (e) {
    if (current === generation) { notes.value = []; loadError.value = (e as Error).message }
  }
  emit('count', notes.value.length)
  if (!draft.title.trim()) draft.title = nextTitle()
}

/** 默认按「前缀-业务日期-序号.md」命名，跳过已存在的文件名。 */
function nextTitle() {
  const base = app.businessDate ? `${props.titlePrefix}-${app.businessDate}` : props.titlePrefix
  const used = new Set(notes.value.map(note => (note.title || '').toLowerCase()))
  let sequence = 1
  while (used.has(`${base}-${sequence}.md`.toLowerCase())) sequence++
  return `${base}-${sequence}.md`
}

watch(() => props.listPath, () => {
  notes.value = []; uploading.value = 0
  if (props.node && props.canWrite && auth.user) props.draft.resumeProgress(auth.user.id, props.node.projectId, props.ownerId)
  void load()
}, { immediate: true })

async function save(): Promise<boolean> {
  if (pending.value) return false
  const currentEdit = draft.editingId
  if (!props.canWrite && currentEdit === null) return false
  if (currentEdit !== null && !hasDraft.value) return false
  const content = draft.text.trim()
  if (!content) { ElMessage.warning('请先填写记录内容'); return false }
  if (content.length > 20000) { ElMessage.warning('记录不能超过 20000 字'); return false }
  const title = markdownFileName(draft.title.trim() || nextTitle())
  if (title.length > 120) { ElMessage.warning('记录名称不能超过 120 字（含 .md）'); return false }
  if (/[\\/:*?"<>|]/.test(title)) { ElMessage.warning('记录名称不能包含 \\ / : * ? " < > | 等文件名字符'); return false }
  saving.value = true
  try {
    if (currentEdit !== null) {
      await api('PUT', `${props.itemPath}/${currentEdit}`, { title, content })
      ElMessage.success('记录已更新')
    } else {
      const block = !!canMark.value && markBlocked.value
      const explain = !!canExplain.value && explainDelay.value
      await api('POST', props.listPath, {
        title, content,
        ...(block || explain ? { expectedStatus: props.node?.status } : {}),
        ...(block ? { block: true } : {}),
        ...(explain ? { asOverdueReason: true, expectedPlanEnd: props.node?.planEnd } : {})
      })
      props.draft.clearProgress()
      published.value++
      if (block || explain) emit('riskChange')
      ElMessage.success('进展已更新')
    }
    showTitle.value = false
    markBlocked.value = false
    explainDelay.value = false
    props.draft.reset()
    await load()
    return true
  } catch (e) {
    if (props.node && e instanceof ApiError && e.status === 409) emit('riskChange')
    ElMessage.error((e as Error).message)
    return false
  }
  finally { saving.value = false }
}

async function edit(note: NoteRecord) {
  if (!props.canManage(note) || pending.value || draft.editingId === note.id) return
  if (hasDraft.value) {
    try {
      await ElMessageBox.confirm('当前未保存的修改将丢弃，继续编辑这份记录？', '编辑记录', {
        type: 'warning', confirmButtonText: '继续编辑', cancelButtonText: '保留当前'
      })
    } catch { return }
  }
  showTitle.value = false
  props.draft.startEdit(note)
  await nextTick()
  composerRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function cancelEdit() {
  if (pending.value) return
  if (hasDraft.value) {
    try {
      await ElMessageBox.confirm('放弃对这份记录的修改？', '取消编辑', {
        type: 'warning', confirmButtonText: '放弃修改', cancelButtonText: '继续编辑'
      })
    } catch { return }
  }
  props.draft.reset()
  draft.title = nextTitle()
}

async function remove(note: NoteRecord) {
  if (!props.canManage(note) || pending.value) return
  try { await ElMessageBox.confirm('删除后不能恢复这条记录，确定删除？', '删除记录', { type: 'warning', confirmButtonText: '删除', cancelButtonText: '保留' }) }
  catch { return }
  deleting.value = note.id
  try {
    await api('DELETE', `${props.itemPath}/${note.id}`)
    if (draft.editingId === note.id) props.draft.reset()
    await load(); ElMessage.success('记录已删除')
  }
  catch (e) { ElMessage.error((e as Error).message) }
  finally { deleting.value = 0 }
}

function named(note: NoteRecord) {
  return !props.node || !/^进展记录(?:-\d{4}-\d{2}-\d{2})?(?:-\d+)?\.md$/i.test(note.title || '进展记录.md')
}
const latestText = computed(() => notes.value[0]?.content)
defineExpose({ save, uploading, saving, deleting, reload: load, explain, latestText })
</script>

<template>
  <div class="note-records" :class="{ 'progress-feed':node }">
    <div v-if="canWrite || draft.editingId !== null" ref="composerRef" class="note-composer" @keydown.ctrl.enter="submitShortcut" @keydown.meta.enter="submitShortcut">
      <div v-if="!node || showTitle || draft.editingId" class="note-file-row">
        <label class="note-file-label" :for="`note-title-${ownerType}`">{{ draft.editingId ? '编辑记录' : '标题（可选）' }}</label>
        <el-input :id="`note-title-${ownerType}`" v-model="titleInput" :disabled="saving" maxlength="117" :placeholder="nextTitle().replace(/\.md$/i, '')" aria-label="进展标题" />
        <span v-if="draft.editingId" class="note-editing-flag">编辑已保存记录</span>
      </div>
      <MarkdownEditor ref="editor" :key="editorKey" v-model="draft.text" :inline-progress="!!node" compact :owner-type="ownerType" :owner-id="ownerId" :category="category" :can-upload="canUpload" :disabled="saving" :attachments="attachments" aria-label="进展内容" :placeholder="node ? (explainDelay ? '是什么影响了进度？接下来怎么安排？' : '写下最新进展，也可以直接粘贴截图…') : '写一句本次进展、问题或结果；可直接粘贴截图或文件'" @uploaded="emit('uploaded', $event)" @removed="emit('removed', $event)" @uploading="uploading = $event">
        <template v-if="node && !draft.editingId" #tools>
          <button class="toggle-title" type="button" :aria-expanded="showTitle" @click="showTitle = !showTitle">标题</button>
        </template>
      </MarkdownEditor>
      <div class="note-composer-actions">
        <div v-if="canMark || canExplain" class="progress-flags">
          <el-checkbox v-if="canExplain" v-model="explainDelay" :disabled="pending">{{ node?.overdueReason ? '同时更新延期说明' : '同时说明延期' }}</el-checkbox>
          <el-checkbox v-if="canMark" v-model="markBlocked" :disabled="pending">同时标记受阻</el-checkbox>
        </div>
        <div class="note-composer-buttons">
          <el-button v-if="draft.editingId" :disabled="pending" @click="cancelEdit">取消编辑</el-button>
          <el-button type="primary" :title="node ? 'Ctrl / ⌘ + Enter 发布' : undefined" :loading="saving" :disabled="(pending && !saving) || (draft.editingId !== null && !hasDraft) || (!!node && !draft.text.trim())" @click="save">{{ submitText }}</el-button>
        </div>
      </div>
    </div>
    <div v-else-if="draft.text.trim()" class="note-composer"><p class="muted">{{ readOnlyHint }}未保存的草稿仍保留在这里，可复制后保存到其他位置。</p><el-input :model-value="draft.text" type="textarea" :rows="4" readonly aria-label="未保存的记录草稿" /></div>
    <el-alert v-if="loadError" :title="`记录暂时无法加载：${loadError}`" type="error" :closable="false" />
    <div v-else-if="!notes.length && (!node || !canWrite)" class="empty">暂无记录</div>
    <article v-for="note in notes" :key="note.id" class="task-note">
      <div class="note-meta">
        <span v-if="named(note)" class="note-file">📄 {{ note.title || '进展记录.md' }}</span>
        <strong>{{ note.authorName }}</strong>
        <span v-if="node && note === notes[0] && hasWorkItemRisk(node,'blocked') && note.content === node.blockedReason" class="purple">受阻原因</span>
        <span v-if="node && note === notes[0] && hasWorkItemRisk(node,'overdue') && note.content === node.overdueReason" class="danger">延期说明</span>
        <time>{{ formatDateTime(note.createdAt) }}</time>
        <time v-if="note.updatedAt" class="note-edited" :title="note.updatedByName ? `最后编辑：${note.updatedByName}` : ''">编辑于 {{ formatDateTime(note.updatedAt) }}<template v-if="note.updatedByName"> · {{ note.updatedByName }}</template></time>
        <el-dropdown v-if="node" trigger="click">
          <el-button link type="primary" :disabled="pending" aria-label="进展选项">更多</el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-if="canManage(note)" :disabled="draft.editingId === note.id" @click="edit(note)">编辑</el-dropdown-item>
              <el-dropdown-item @click="downloadMarkdown(note.title || '进展记录.md', note.content)">下载 .md</el-dropdown-item>
              <el-dropdown-item v-if="canManage(note)" divided @click="remove(note)">删除</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <template v-else>
        <el-button v-if="canManage(note)" link type="primary" :disabled="pending || draft.editingId === note.id" @click="edit(note)">{{ draft.editingId === note.id ? '编辑中' : '编辑' }}</el-button>
        <el-button link type="primary" title="正文里的附件以系统内引用保存，下载的 .md 需回到系统查看附件" @click="downloadMarkdown(note.title || '进展记录.md', note.content)">下载 .md</el-button>
        <el-button v-if="canManage(note)" link type="danger" :loading="deleting === note.id" :disabled="pending && deleting !== note.id" @click="remove(note)">删除</el-button>
        </template>
      </div>
      <MarkdownView :content="note.content" :attachments="attachments" />
    </article>
  </div>
</template>

<style scoped>
.note-composer{margin:8px 0 22px}.note-file-row{display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap}
.note-file-label{font-size:14px;color:var(--muted);flex:none}.note-file-row .el-input{flex:1 1 240px;max-width:380px}
.note-editing-flag{font-size:12px;color:var(--blue);background:#eef3fe;padding:1px 8px;border-radius:10px}
.note-composer-actions{display:flex;align-items:center;justify-content:flex-end;gap:12px;flex-wrap:wrap;margin-top:10px}
.note-composer-buttons{display:flex;align-items:center;gap:8px}
.task-note{padding:18px 0;border-bottom:1px solid var(--line)}.note-meta{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:14px}.note-meta time{color:var(--muted)}
.note-edited{font-size:13px;color:var(--blue)}
.note-file{color:var(--navy);font-weight:600;overflow-wrap:anywhere}.task-note .markdown-body{margin-top:10px}
.progress-feed .note-composer{margin:0 0 12px}
.progress-feed .note-composer-buttons,.progress-feed .note-meta .el-dropdown{margin-left:auto}
.progress-flags{display:flex;flex-wrap:wrap;gap:4px 16px}
.progress-flags .el-checkbox{margin:0}
.progress-feed .note-meta{font-size:13px;gap:6px 12px}
.progress-feed .note-file{width:100%}
.progress-feed .task-note{border:0;border-top:1px solid var(--line);padding:16px 0}
.progress-feed .task-note:last-child{padding-bottom:0}
.toggle-title{background:none;border:0;color:#52617b;cursor:pointer;padding:5px 8px;font-size:13px}
.toggle-title:hover,.toggle-title[aria-expanded=true]{color:var(--blue);background:#f0f5ff}
@media(max-width:650px){.progress-feed .note-composer-actions{gap:6px}.progress-feed .note-composer-buttons,.progress-feed .note-composer-buttons .el-button{flex:1}.progress-feed .el-button,.progress-flags .el-checkbox,.toggle-title{min-height:44px}.progress-flags{width:100%;justify-content:space-between;gap:6px}.progress-flags :deep(.el-checkbox__label){font-size:13px}}
</style>
