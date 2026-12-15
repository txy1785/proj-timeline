<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { UploadFile } from 'element-plus'
import { api, upload } from '../api/client'
import { attachmentCategoryLabel, downloadAttachment, formatBytes, MAX_ATTACHMENT_BYTES, previewKind } from '../utils/attachment'
import { formatDateTime } from '../utils/format'
import type { Attachment, AttachmentCategory, AttachmentOwnerType } from '../api/types'
import { useAuthStore } from '../stores/auth'
import AttachmentPreview from './AttachmentPreview.vue'
import { useAttachmentPreview } from '../composables/useAttachmentPreview'

const auth = useAuthStore()
const props = withDefaults(defineProps<{
  ownerType: AttachmentOwnerType
  ownerId: number
  canManage: boolean
  archived?: boolean
  showCategoryNav?: boolean
  hint?: string
  title?: string
  embedded?: boolean
  actionsOnly?: boolean
}>(), { archived: false, showCategoryNav: true, hint: '', title: '附件', embedded: false })
const emit = defineEmits<{ changed: [] }>()

const categories = ref<AttachmentCategory[]>([])
const files = ref<Attachment[]>([])
const loading = ref(false)
const activeCode = ref('')
const showAllCategories = ref(false)
const dialog = ref(false)
const uploading = ref(false)
const { previewOpen, previewItem, openPreview } = useAttachmentPreview()
const form = reactive({ code: '', title: '', remark: '', fileName: '', raw: null as File | null })
let categoriesTask: Promise<void> | null = null

const ownCategories = computed(() => categories.value.filter(item => item.ownerType === props.ownerType))
const groups = computed(() => Array.from(new Set(ownCategories.value.map(item => item.group))))
const groupCategories = (group: string) => ownCategories.value.filter(item => item.group === group)
const categoryCount = (code: string) => files.value.filter(file => file.category === code).length
const navCategories = computed(() => ownCategories.value.filter(item =>
  showAllCategories.value || item.code === activeCode.value || categoryCount(item.code) > 0))
const navGroups = computed(() => Array.from(new Set(navCategories.value.map(item => item.group))))
const navGroupCategories = (group: string) => navCategories.value.filter(item => item.group === group)
const visibleFiles = computed(() => activeCode.value ? files.value.filter(item => item.category === activeCode.value) : files.value)
const compact = computed(() => props.embedded && !props.showCategoryNav)
const canUpload = computed(() => props.canManage && !props.archived)
const activeName = computed(() => ownCategories.value.find(item => item.code === activeCode.value)?.name || '全部文件')
const canDeleteRow = (row: Attachment) => row.ownerType === props.ownerType && row.ownerId === props.ownerId
  && !auth.isViewer && !props.archived && (props.canManage || row.uploaderId === auth.user?.id)

async function load() {
  if (props.actionsOnly) return
  loading.value = true
  try {
    files.value = await api<Attachment[]>('GET', '/attachments', undefined, { ownerType: props.ownerType, ownerId: props.ownerId })
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    loading.value = false
  }
}

async function fetchCategories() {
  try {
    const entries = await api<AttachmentCategory[]>('GET', '/attachments/categories')
    categories.value = entries.map(item => item.ownerType === 'MODULE'
      ? { ...item, name: attachmentCategoryLabel(item.code, item.name), group: item.group === '模块开发' ? '开发资料' : item.group }
      : item)
  } catch (error) {
    categoriesTask = null
    ElMessage.error((error as Error).message)
  }
}

function loadCategories() {
  categoriesTask ??= fetchCategories()
  return categoriesTask
}

function pickCategory(code: string) { activeCode.value = activeCode.value === code ? '' : code }

async function openUpload() {
  if (!canUpload.value) return
  Object.assign(form, { code: activeCode.value, title: '', remark: '', fileName: '', raw: null })
  dialog.value = true
  await loadCategories()
  if (!form.code) form.code = ownCategories.value[0]?.code || ''
}

function guardClose(done: () => void) {
  if (!uploading.value) done()
}

function openRow(row: Attachment) {
  if (previewKind(row.originalName) !== 'none') openPreview(row)
  else void save(row)
}

function onPick(file: UploadFile) {
  form.raw = (file.raw as File) || null
  form.fileName = file.name || ''
  if (!form.title.trim()) form.title = file.name || ''
}

async function submit() {
  if (!canUpload.value || uploading.value) return
  if (!form.code) { ElMessage.warning('请选择文档分类'); return }
  if (!form.raw) { ElMessage.warning('请选择要上传的文件'); return }
  if (form.raw.size > MAX_ATTACHMENT_BYTES) { ElMessage.warning('单个文件不能超过 50MB'); return }
  const body = new FormData()
  body.append('ownerType', props.ownerType)
  body.append('ownerId', String(props.ownerId))
  body.append('category', form.code)
  if (form.title.trim()) body.append('title', form.title.trim())
  if (form.remark.trim()) body.append('remark', form.remark.trim())
  body.append('file', form.raw)
  uploading.value = true
  try {
    await upload<Attachment>('/attachments', body)
    ElMessage.success('文件已上传')
    uploading.value = false
    dialog.value = false
    emit('changed')
    await load()
  } catch (error) {
    ElMessage.error((error as Error).message)
  } finally {
    uploading.value = false
  }
}

async function save(row: Attachment) {
  try {
    await downloadAttachment(row)
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

async function remove(row: Attachment) {
  if (!canDeleteRow(row)) return
  try {
    await ElMessageBox.confirm(`确定删除「${row.title}」？删除后不再显示在列表中。`, '删除文件', { type: 'warning' })  } catch { return }
  try {
    await api<void>('DELETE', `/attachments/${row.id}`)
    ElMessage.success('已删除')
    emit('changed')
    await load()
  } catch (error) {
    ElMessage.error((error as Error).message)
  }
}

const size = formatBytes

onMounted(() => {
  if (props.actionsOnly) return
  void load()
  if (props.showCategoryNav || props.canManage) void loadCategories()
})

defineExpose({ openUpload, reload: load, remove, canDeleteRow })
</script>

<template>
  <div v-if="!actionsOnly" v-loading="loading" class="attachment-panel" :class="{ compact }">
    <div class="attachment-head">
      <div>
        <h2>{{ title }} <small v-if="compact">{{ files.length }}</small></h2>
        <p v-if="hint" class="muted">{{ hint }}</p>
      </div>
      <el-button v-if="canUpload" :type="embedded ? 'default' : 'primary'" @click="openUpload">上传文件</el-button>
    </div>

    <el-alert v-if="archived && !compact" title="项目已归档，文件只能查看和下载" type="warning" :closable="false" style="margin-bottom:14px" />

    <div v-if="compact" class="compact-files">
      <article v-for="file in files" :key="file.id">
        <div>
          <button class="file-title" @click="openRow(file)">{{ file.title }}</button>
          <small>{{ file.title !== file.originalName ? file.originalName+' · ' : '' }}{{ attachmentCategoryLabel(file.category, file.categoryName) }} · v{{ file.version }}
            · {{ size(file.sizeBytes) }} · {{ file.uploaderName }} · {{ formatDateTime(file.createdAt) }}</small>
        </div>
        <div class="file-actions">
          <el-button v-if="previewKind(file.originalName) !== 'none'" link type="primary" @click="openPreview(file)">预览</el-button>
          <el-button link type="primary" @click="save(file)">下载</el-button>
          <el-button v-if="canDeleteRow(file)" link type="danger" @click="remove(file)">删除</el-button>
        </div>
      </article>
    </div>
    <div v-else class="attachment-body">
      <aside v-if="showCategoryNav" class="attachment-nav">
        <button class="doc-all" :class="{ active: !activeCode }" @click="activeCode = ''">全部文件（{{ files.length }}）</button>
        <div v-for="group in navGroups" :key="group" class="doc-group">
          <strong>{{ group }}</strong>
          <button v-for="item in navGroupCategories(group)" :key="item.code" class="doc-link" :class="{ active: activeCode === item.code }" @click="pickCategory(item.code)">
            {{ item.name }}
            <span class="doc-count">{{ categoryCount(item.code) }}</span>
          </button>
        </div>
        <button v-if="ownCategories.length" class="doc-all doc-toggle" @click="showAllCategories = !showAllCategories">{{ showAllCategories ? '仅显示有文件的分类' : '全部分类' }}</button>
      </aside>

      <div class="attachment-list">
        <p class="muted" style="margin:0 0 10px">{{ activeName }} · 共 {{ visibleFiles.length }} 个文件</p>
        <el-table :data="visibleFiles" empty-text="暂无文件">
          <el-table-column prop="title" label="标题" min-width="200">
            <template #default="scope">
              <el-button link type="primary" class="title-link" :title="previewKind(scope.row.originalName) !== 'none' ? '预览' : '下载'" @click="openRow(scope.row)">{{ scope.row.title }}</el-button>
              <el-tag size="small" type="info" style="margin-left:6px">v{{ scope.row.version }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column v-if="!showCategoryNav" prop="categoryName" label="分类" width="150" />
          <el-table-column prop="originalName" label="文件名" min-width="180" show-overflow-tooltip />
          <el-table-column label="大小" width="100"><template #default="scope">{{ size(scope.row.sizeBytes) }}</template></el-table-column>
          <el-table-column prop="uploaderName" label="上传人" width="110" />
          <el-table-column prop="createdAt" label="上传时间" width="170" />
          <el-table-column label="操作" width="160">
            <template #default="scope">
              <el-button v-if="previewKind(scope.row.originalName) !== 'none'" link type="primary" @click="openPreview(scope.row)">预览</el-button>
              <el-button link type="primary" @click="save(scope.row)">下载</el-button>
              <el-button v-if="canDeleteRow(scope.row)" link type="danger" @click="remove(scope.row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <AttachmentPreview v-model="previewOpen" :attachment="previewItem" />
  </div>

    <el-dialog v-model="dialog" title="上传文件" width="min(560px, calc(100vw - 24px))" :close-on-click-modal="!uploading" :close-on-press-escape="!uploading" :show-close="!uploading" :before-close="guardClose">
      <el-form label-position="top">
        <el-form-item label="文档分类" required>
          <el-select v-model="form.code" style="width:100%" filterable>
            <el-option-group v-for="group in groups" :key="group" :label="group">
              <el-option v-for="item in groupCategories(group)" :key="item.code" :label="item.name" :value="item.code" />
            </el-option-group>
          </el-select>
        </el-form-item>
        <el-form-item label="标题">
          <el-input v-model="form.title" placeholder="默认使用文件名" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="form.remark" type="textarea" placeholder="版本说明、用途或注意事项" />
        </el-form-item>
        <el-form-item label="文件" required>
          <el-upload :auto-upload="false" :show-file-list="false" :on-change="onPick" drag style="width:100%">
            <div class="upload-hint">{{ form.fileName || '点击或拖拽文件到此处' }}</div>
            <div class="muted" style="font-size:12px">单个文件不超过 50MB，支持文档、图片、压缩包、流程图源文件</div>
          </el-upload>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="uploading" @click="dialog = false">取消</el-button>
        <el-button type="primary" :loading="uploading" @click="submit">上传</el-button>
      </template>
    </el-dialog>

</template>

<style scoped>
.attachment-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.attachment-head h2 { margin: 0 0 4px; }
.attachment-head p { margin: 0 0 14px; font-size: 13px; }
.attachment-body { display: flex; gap: 20px; align-items: flex-start; }
.attachment-nav { width: 210px; flex: none; max-height: 520px; overflow: auto; padding-right: 8px; border-right: 1px solid var(--line); }
.attachment-list { flex: 1; min-width: 0; }
.doc-all, .doc-link { display: flex; justify-content: space-between; width: 100%; border: 0; background: transparent; padding: 5px 8px; border-radius: 6px; cursor: pointer; font-size: 13px; color: var(--muted); text-align: left; }
.doc-all:hover, .doc-link:hover { background: rgba(0, 0, 0, 0.04); color: var(--navy); }
.doc-all.active, .doc-link.active { background: rgba(37, 99, 235, 0.1); color: var(--blue); font-weight: 600; }
.doc-group { margin-top: 10px; }
.doc-group strong { display: block; padding: 4px 8px; font-size: 12px; color: var(--muted); letter-spacing: 0.04em; }
.doc-count { font-size: 12px; opacity: 0.65; }
.doc-toggle { margin-top: 10px; color: var(--blue); }
.title-link { white-space: normal; text-align: left; }
.upload-hint { font-size: 14px; color: var(--navy); }
.compact{border-top:1px solid var(--line);padding:14px 0}
.compact .attachment-head,.compact-files article{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.compact h2{font-size:17px;margin:0}
.compact small{font-size:13px;font-weight:400;color:var(--muted)}
.compact-files article{padding:10px 0}
.compact-files article+article{border-top:1px solid var(--line)}
.compact-files small{display:block;line-height:1.6;overflow-wrap:anywhere}
.file-title{border:0;background:none;color:var(--blue);font:inherit;cursor:pointer;padding:0;text-align:left;overflow-wrap:anywhere;min-height:32px}
@media(max-width:650px){.compact .el-button,.file-title{min-height:44px}}
</style>
