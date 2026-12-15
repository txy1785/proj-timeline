import { onBeforeUnmount, onMounted } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ApiError } from '../api/client'

export const UNKNOWN_HINT = '可能已创建，请刷新核对'
export function errorText(err: unknown) {
  const failure = err as { response?: { data?: { msg?: string } }; message?: string }
  return failure?.response?.data?.msg || failure?.message || '保存失败'
}
// 只有 4xx 能确认服务端未创建；超时、断网、5xx 与 HTTP 200 的业务错误码都可能已写入
export function isDefiniteFailure(err: unknown) { return err instanceof ApiError && !!err.status && err.status >= 400 && err.status < 500 }

export function useTaskEntryGuard(anyRunning: () => boolean) {
  function guardLeave() {
    if (!anyRunning()) return true
    ElMessage.warning('操作执行中，请等待完成后再离开')
    return false
  }
  function onBeforeUnload(event: BeforeUnloadEvent) { if (anyRunning()) event.preventDefault() }
  onBeforeRouteLeave(guardLeave)
  onBeforeRouteUpdate(guardLeave)
  onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))
}
