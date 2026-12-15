import axios from 'axios'
import type { ApiResponse } from './types'

// 仅转换服务端固定的提示语，保留业务码、状态码以及包含用户输入的原始文案。
const groupMessages = new Map([
  ['模块不存在', '找不到这个分组'],
  ['无权管理该模块', '你没有管理这个分组的权限'],
  ['模块不属于该项目', '分组不属于当前项目'],
  ['目标模块不属于该项目', '目标分组不属于当前项目'],
  ['该成员仍承担模块、工作项或任务责任', '请先交接该成员负责的分组和任务'],
  ['模块排序仅项目经理可调整', '只有项目经理可以调整分组顺序'],
  ['含工作项的模块不能删除', '请先移走分组内的所有任务，再删除分组'],
  ['该模块有待审批的变更申请，请先审批或驳回', '请先处理这个分组的变更申请，再删除分组'],
  ['该模块已有待审批的变更申请', '已有修改分组的申请正在等待审批'],
  ['你已有该模块的直接编辑权限，请直接修改', '你已经可以直接编辑这个分组'],
  ['申请内容与当前模块一致，无需提交', '分组信息没有变化，无需提交申请'],
  ['模块名称不能超过 100 字', '分组名称不能超过 100 字'],
  ['工作项所属模块已变化，请刷新后重试', '任务所属分组已变化，请刷新后重试'],
  ['不能通过更新工作项修改所属模块', '请使用「移动到分组」调整任务分组']
])

export class ApiError extends Error {
  constructor(public readonly originalMessage: string, public readonly status?: number, public readonly code?: number) {
    super(groupMessages.get(originalMessage) ?? originalMessage)
    this.name = 'ApiError'
  }
}

export const http = axios.create({ baseURL: '/api', timeout: 15000 })

http.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('timeline-token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

http.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      sessionStorage.removeItem('timeline-token')
      sessionStorage.removeItem('timeline-user')
      if (location.pathname !== '/login') location.assign('/login')
    }
    return Promise.reject(new ApiError(await messageOf(error), error.response?.status, error.response?.data?.code))
  }
)

/** 错误提示：blob 下载失败时服务端仍返回 {code,msg} 的 JSON，需要先读文本再解析。 */
async function messageOf(error: { response?: { data?: unknown }; message?: string }): Promise<string> {
  const data = error.response?.data
  if (data instanceof Blob) {
    try {
      const text = await data.text()
      const parsed = JSON.parse(text) as ApiResponse<unknown>
      if (parsed?.msg) return parsed.msg
    } catch { /* 非 JSON 错误体，回退到通用提示 */ }
    return error.message || '请求失败'
  }
  const response = data as ApiResponse<unknown> | undefined
  return response?.msg || error.message || '请求失败'
}

export async function api<T>(method: string, url: string, data?: unknown, params?: unknown): Promise<T> {
  const response = await http.request<ApiResponse<T>>({ method, url, data, params })
  if (response.data.code !== 0) throw new ApiError(response.data.msg, response.status, response.data.code)
  return response.data.data
}

/** 上传文件：multipart 请求不走默认 15s 超时。 */
export async function upload<T>(url: string, form: FormData): Promise<T> {
  const response = await http.request<ApiResponse<T>>({ method: 'POST', url, data: form, timeout: 300000 })
  if (response.data.code !== 0) throw new ApiError(response.data.msg, response.status, response.data.code)
  return response.data.data
}

/** 下载文件：以 blob 拉取，Authorization 头由拦截器自动带上，避免 token 出现在 URL 中。 */
export async function download(url: string, filename: string): Promise<void> {
  const response = await http.request<Blob>({ method: 'GET', url, responseType: 'blob', timeout: 300000 })
  const objectUrl = URL.createObjectURL(response.data)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // 立即 revoke 会中断部分浏览器的下载，延迟释放
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}
