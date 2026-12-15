import { prepare } from './task-fixture.mjs'

const reply = (route, data) => route.fulfill({ json: { code: 0, msg: 'ok', data } })

export async function projectFixture(page, role='USER', id=2) {
  const state = await prepare(page, role, id)
  const project = state.project()
  const sample = project.modules[0].nodes[0]
  const done = { ...sample, name: '支付签约', id: 508, status: 'DONE', actualEnd: '2026-10-24' }
  project.modules[0].nodes.push(done, { ...done, id: 509, status:'CANCELLED', name:'停用内容' },
    { ...sample, id: 510, ownerId: 6, ownerName:'钱工', name:'对账测试' })
  const other = project.projectWorkItems[0]
  Object.assign(other, { status:'NOT_STARTED', name:'退款核对', planEnd:'2026-10-27', flags:{ blocked:true }, blockedReason:'等待样本' })
  project.projectWorkItems.push({ ...other, name:'无负责人', id: 511, ownerId:null, ownerName:null, flags:{} },
    { ...other, name:'导入报表', id: 512, ownerId:6, ownerName:'钱工', planEnd:null, flags:{} })
  await page.route('**/api/projects/1/timeline', route => reply(route, project))
  await page.route('**/api/projects/1/change-requests*', route => reply(route, []))
  await page.route('**/api/projects/1/users?*', route => reply(route, []))
  return state
}

export async function crossProjectFixture(page, role='ADMIN', userId=6) {
  const state = await projectFixture(page, role, userId)
  const requests = []
  const sample = { ...state.project().modules[0].nodes[0], projectName:'商城系统开发' }
  const doing = { ...sample, latestNote:'接口联调通过，等待复核', latestNoteAt:'2026-10-26T09:00:00', latestNoteBy:'李经理' }
  const next = { ...sample, id:208, projectId:2, projectName:'会员中心', name:'发放优惠券',
    status:'NOT_STARTED', planStart:'2026-10-29', planEnd:'2026-11-06', flags:{} }
  const done = Array.from({ length:5 }, (_, i) => ({ ...sample, id:300+i, name:'已交付任务'+(i+1),
    status:'DONE', planEnd:'2026-10-30', actualEnd:i===4 ? null : '2026-10-'+(26-i), flags:{} }))
  const empty = { deliveryDoneCount:0, deliveryOpenCount:0, deliveryDoingCount:0, deliveryOverdueCount:0,
    deliveryWeekDueCount:0, openBugCount:0, overdueBugCount:0 }
  const people = [
    { ...empty, id:4, name:'赵工', deliveryDoneCount:5, deliveryOpenCount:2, deliveryDoingCount:1, deliveryOverdueCount:1, deliveryWeekDueCount:1, openBugCount:1, overdueBugCount:1 },
    { ...empty, id:2, name:'李经理' },
    { ...empty, id:6, name:'钱工', deliveryOpenCount:1 },
    { ...empty, id:9, name:'钱工' }
  ]
  state.people = people
  state.open = [doing, next]
  state.done = done
  state.summaryReads = 0
  await page.route('**/api/workload**', async route => {
    state.summaryReads++
    const snapshot = state.people.map(p=>({...p}))
    if (state.delaySummary) {
      const pending = state.delaySummary
      state.delaySummary = undefined
      await pending
    }
    return reply(route, { weekStart:'2026-10-26', weekEnd:'2026-11-01', people:snapshot })
  })
  await page.route('**/api/workspace/deliveries**', async route => {
    const params = Object.fromEntries(new URL(route.request().url()).searchParams)
    requests.push(params)
    const { ownerId, scope, status, size, page:requested } = params
    if (ownerId==='4' && status==='IN_PROGRESS' && state.holdDoing) await state.holdDoing
    if (scope==='DONE' && state.failDelivery) {
      state.failDelivery = false
      return route.fulfill({status:503, json:{code:503, msg:'交付记录加载失败'}})
    }
    let open = ownerId==='4' ? state.open : []
    if (ownerId==='6') open = [{...next, id:407, name:'核对订单日期', ownerId:6, planStart:null, planEnd:null}]
    const doneRows = ownerId==='4' && params.overdue!=='true' ? state.done : []
    // #74 先应用 overdue 并统计，再应用 scope、status 与分页。
    if (params.overdue==='true') open = open.filter(node => node.flags?.overdue)
    const counts = {open:open.length, done:doneRows.length, doing:open.filter(n=>n.status==='IN_PROGRESS').length,
      overdue:open.filter(n=>n.flags?.overdue).length}
    let list = scope==='DONE' ? doneRows : open
    if (status) list = list.filter(node => node.status === status)
    return reply(route,{ businessDate:'2026-10-27', counts, total:list.length, page:Number(requested), size:Number(size),
      list:list.slice((Number(requested)-1)*Number(size), Number(requested)*Number(size)) })
  })
  await page.route('**/api/workspace/bugs**', route => {
    requests.push(Object.fromEntries(new URL(route.request().url()).searchParams))
    return reply(route, { total:1, list:[{...state.tasks[0], projectName:sample.projectName}] })
  })
  return {state, requests}
}
