<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { api } from '../api/client'
import type { Attachment } from '../api/types'
import { useProjectContext } from '../composables/useProjectContext'
import { useAttachmentPreview } from '../composables/useAttachmentPreview'
import { attachmentCategoryLabel, downloadAttachment, formatBytes, previewKind } from '../utils/attachment'
import { formatDateTime } from '../utils/format'
import AttachmentPanel from '../components/AttachmentPanel.vue'
import AttachmentPreview from '../components/AttachmentPreview.vue'
import ProjectDocumentDialog from '../components/ProjectDocumentDialog.vue'

const projectId = Number(useRoute().params.id)
const { project, loading, error, isPm } = useProjectContext(projectId)
const files = ref<Attachment[]>([])
const search = ref('')
const source = ref('ALL')
const category = ref('ALL')
const filesLoading = ref(true)
const filesError = ref('')
const panel = ref<InstanceType<typeof AttachmentPanel>>()
const canManage = computed(() => isPm.value && project.value?.status === 'ACTIVE')
const { previewOpen, previewItem, openPreview } = useAttachmentPreview()
const sources = { PROJECT:'项目共享', MODULE:'任务分组', NODE:'任务', TASK:'Bug 与历史任务' }
const available = computed(() => Object.entries(sources).filter(([key]) => files.value.some(file => file.ownerType === key)))
const categories = computed(() => new Map(files.value.map(file => [file.category, file.categoryName || file.category])))
const visibleFiles = computed(() => {
  const q = search.value.trim().toLowerCase()
  return files.value.filter(file => (source.value === 'ALL' || file.ownerType === source.value)
    && (category.value === 'ALL' || file.category === category.value)
    && (!q || [file.title, file.originalName, file.ownerName, file.categoryName, file.uploaderName, sources[file.ownerType]]
      .join(' ').toLowerCase().includes(q)))
})
function reset() {
  search.value = ''
  source.value = 'ALL'
  category.value = 'ALL'
}
let request = 0
async function loadFiles() {
  const current = ++request
  filesLoading.value = true
  filesError.value = ''
  try {
    const rows = await api<Attachment[]>('GET', `/projects/${projectId}/attachments`)
    if (current !== request) return
    files.value = rows.map(file => file.ownerType === 'MODULE'
      ? { ...file, categoryName: attachmentCategoryLabel(file.category, file.categoryName) } : file)
    if (!available.value.some(([key]) => key === source.value)) source.value = 'ALL'
    if (!categories.value.has(category.value)) category.value = 'ALL'
  } catch (e) {
    if (current === request) filesError.value = (e as Error).message
  } finally {
    if (current === request) filesLoading.value = false
  }
}
function ownerUrl(file: Attachment) {
  if (file.ownerType === 'MODULE') return `/projects/${projectId}/modules/${file.ownerId}`
  if (file.ownerType === 'NODE') return `/nodes/${file.ownerId}`
  if (file.ownerType === 'TASK' && file.nodeId) return `/nodes/${file.nodeId}/tasks/${file.ownerId}`
  return `/projects/${projectId}/work-items`
}
async function save(file: Attachment) {
  try { await downloadAttachment(file) } catch (e) { ElMessage.error((e as Error).message) }
}
const docOpen = ref(false)
const docMode = ref<'new' | 'edit' | 'link'>('new')
const docTarget = ref<Attachment | null>(null)
const canEditDoc = (file: Attachment) => canManage.value && file.ownerType === 'PROJECT' && file.ownerId === projectId && /\.md$/i.test(file.originalName)
function openDoc(mode: 'new' | 'edit' | 'link', file: Attachment | null = null) {
  docMode.value = mode
  docTarget.value = file
  docOpen.value = true
}
function saved() {
  reset()
  void loadFiles()
}
onMounted(loadFiles)
</script>

<template>
  <div v-loading="loading" class="library">
    <header class="library-head">
      <h1>项目资料<span v-if="files.length && !filesError">{{ files.length }} 份</span></h1>
      <div v-if="canManage" class="doc-actions">
        <el-button @click="openDoc('new')">新建文档</el-button>
        <el-button @click="openDoc('link')">添加链接</el-button>
        <el-button type="primary" @click="panel?.openUpload()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/></svg>上传文件
        </el-button>
      </div>
    </header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <section v-if="project" v-loading="filesLoading" class="surface library-body" aria-label="资料库">
      <el-alert v-if="filesError" :title="filesError" type="error" :closable="false"><el-button link type="primary" @click="loadFiles">重新加载文件</el-button></el-alert>
      <template v-else-if="files.length">
        <div class="file-filters">
          <el-input v-model="search" clearable placeholder="搜索资料、任务或上传人" aria-label="搜索资料" />
          <el-select v-if="available.length > 1" v-model="source" aria-label="资料来源">
            <el-option label="全部来源" value="ALL" />
            <el-option v-for="[key,label] in available" :key="key" :value="key" :label="label" />
          </el-select>
          <el-select v-if="categories.size > 1" v-model="category" filterable aria-label="资料分类">
            <el-option label="全部分类" value="ALL" />
            <el-option v-for="[key,label] in categories" :key="key" :value="key" :label="label" />
          </el-select>
        </div>
        <div v-if="!visibleFiles.length" class="no-matches">没找到匹配的资料 <el-button link type="primary" @click="reset">清除筛选</el-button></div>
        <ul v-else class="file-list">
          <li v-for="file in visibleFiles" :key="file.id">
            <div class="file-name">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h8l5 5v15H5V2zM14 2v6h5M9 12h6m-6 4h4"/></svg>
              <div>
                <button class="doc-title" :title="previewKind(file.originalName)==='none'?'下载':'预览'" @click="previewKind(file.originalName)==='none'?save(file):openPreview(file)">{{ file.title || file.originalName }}</button>
                <span v-if="file.version > 1" class="version">v{{file.version}}</span>
                <small><template v-if="file.title && file.title!==file.originalName">{{file.originalName}} · </template>{{formatBytes(file.sizeBytes)}} · {{ file.uploaderName }} · {{formatDateTime(file.createdAt)}}</small>
              </div>
            </div>
            <div class="origin">
              <span v-if="file.ownerType==='PROJECT'">项目共享</span>
              <RouterLink v-else :to="ownerUrl(file)">{{sources[file.ownerType]}} · {{file.ownerName || '查看来源'}} ↗</RouterLink>
              <small>{{file.categoryName || file.category}}</small>
            </div>
            <div class="file-actions">
              <el-button v-if="previewKind(file.originalName)!=='none'" link type="primary" @click="openPreview(file)">预览</el-button>
              <el-button v-if="canEditDoc(file)" link type="primary" @click="openDoc('edit',file)">编辑</el-button>
              <el-button link type="primary" @click="save(file)">下载</el-button>
              <el-button v-if="panel?.canDeleteRow(file)" link type="danger" @click="panel.remove(file)">删除</el-button>
            </div>
          </li>
        </ul>
      </template>
      <div v-else-if="!filesLoading" class="library-empty">
        <svg viewBox="0 0 96 76" aria-hidden="true">
          <path fill="#dce8ff" d="M8 14q0-6 7-6h21l9 10h36q7 0 7 7v37H8z"/>
          <rect x="27" y="6" width="43" height="49" rx="5" fill="white" stroke="#89acf4" stroke-width="2" transform="rotate(8 48 26)"/>
          <path d="m38 17 21 3m-22 5 16 2" stroke="#adc5fa" stroke-width="3" stroke-linecap="round"/>
          <path fill="#5283ee" d="M10 29h76q7 0 5 7l-7 27q-1 4-6 4H18q-5 0-6-4L5 36q-2-7 5-7"/>
          <path d="M40 44h17" stroke="white" stroke-width="4" stroke-linecap="round"/>
        </svg>
        <h2>还没有资料</h2>
        <p>项目共享的文档、链接和各任务里的附件都会出现在这里。</p>
      </div>
      <AttachmentPanel ref="panel" owner-type="PROJECT" :owner-id="projectId" :can-manage="canManage" :archived="project.status === 'ARCHIVED'" actions-only @changed="saved" />
    </section>
    <AttachmentPreview v-model="previewOpen" :attachment="previewItem" />
    <ProjectDocumentDialog v-model="docOpen" :project-id="projectId" :mode="docMode" :attachment="docTarget" :can-manage="canManage" @saved="saved" />
  </div>
</template>

<style scoped>
.library-head,.doc-actions,.file-filters,.file-actions,.file-name{display:flex;align-items:center;gap:10px}
.library-head{justify-content:space-between;flex-wrap:wrap;margin-bottom:20px}
.library-head h1{font-size:25px;margin:0}
.library-head h1 span,.library small{font-size:13px;color:var(--muted);font-weight:400}
.library-head h1 span{margin-left:12px}
.doc-actions .el-button+.el-button,.file-actions .el-button+.el-button{margin-left:0}
.doc-actions svg,.file-name svg{flex:none;width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;margin-right:6px}
.library-body{min-height:130px;padding:0;overflow-wrap:anywhere}
.file-filters{padding:16px 20px;flex-wrap:wrap}
.file-filters .el-input{flex:1 1 210px;max-width:460px;margin-right:auto}
.file-filters .el-select{width:164px}
.file-list{list-style:none;margin:0;padding:0}
.file-list li{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr) 170px;align-items:center;gap:18px;padding:18px 20px;border-top:1px solid var(--line)}
.file-list li:hover{background:#f8faff}
.file-name svg{width:36px;height:40px;padding:6px;background:#eef4ff;color:var(--blue);border-radius:6px}
.doc-title{display:inline;padding:0;color:var(--navy);font:inherit;font-weight:600;border:0;background:transparent;cursor:pointer;text-align:left;overflow-wrap:anywhere}
.doc-title:hover,.origin a{color:var(--blue)}
.version{font-size:12px;color:var(--muted);margin-left:6px}
.library small{display:block;margin-top:5px;line-height:1.6}
.origin{font-size:14px}
.file-actions{justify-content:flex-end;gap:8px;flex-wrap:wrap}
.library-empty,.no-matches{text-align:center;padding:65px 18px;color:var(--muted)}
.library-empty svg{width:82px}
.library-empty h2{margin:14px 0 6px;color:var(--navy)}
.library-empty p{margin:0;line-height:1.8;font-size:14px}
@media(max-width:780px){
  .file-filters,.file-list li{padding:14px}
  .file-list li{grid-template-columns:minmax(0,1fr);gap:9px}
  .file-filters .el-input{flex-basis:100%;max-width:none}
  .file-filters .el-select{flex:1;min-width:0}
  .origin{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .origin small{margin:0}
  .file-actions{justify-content:flex-start;gap:12px}
  .file-actions .el-button,.doc-actions .el-button,.file-filters :deep(.el-input__wrapper),.file-filters :deep(.el-select__wrapper){min-height:44px;min-width:44px}
  .doc-actions{gap:6px;flex-wrap:wrap}
  .doc-actions .el-button{padding:0 10px}
  .doc-actions svg{display:none}
}
</style>
