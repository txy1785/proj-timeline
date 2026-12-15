import { test, expect } from '@playwright/test'
import { crossProjectFixture } from './helpers/member-progress-fixture.mjs'

const memberUrl = '/workload?ownerId=4'
const button = (page, name) => page.getByRole('button', { name, exact: true })
const statuses = page => page.getByRole('combobox', {name:'筛选任务状态'})
const onlyOverdue = page => page.getByRole('checkbox', {name:'只看逾期'})

async function mixedTasks(page) {
  const {state,requests} = await crossProjectFixture(page)
  const [active, waiting] = state.open
  const late = {flags:{overdue:true}, planStart:'2026-09-04', planEnd:'2026-09-04'}
  const noDate = {flags:{}, planStart:null, planEnd:null, latestNote:null, overdueReason:null}
  state.open = [
    {...waiting, ...late},
    {...active, ...late},
    {...waiting, ...late, id:210, name:'整理清单', planEnd:'2026-09-12'},
    {...active, ...noDate, id:211, name:'补充说明'},
    {...waiting, ...noDate, id:212, name:'测试退款'},
    {...active, ...noDate, id:213, name:'完成验收'}
  ]
  state.done = Array.from({length:11}, (_,i)=>({...state.done[0],id:300+i,
    name:'已交付任务'+(i+1),actualEnd:i===10 ? null : '2026-10-'+(26-i)}))
  Object.assign(state.people[0], {deliveryDoingCount:3,deliveryOpenCount:6,deliveryOverdueCount:3,
    deliveryDoneCount:11,openBugCount:0,overdueBugCount:0})
  return {state, requests}
}

test('桌面默认看完 6 项未交付，其中 3 项逾期都在最前面，历史交付单独查看', async ({page}) => {
  await page.setViewportSize({width:1704,height:912})
  const {state, requests} = await mixedTasks(page)
  await page.goto(memberUrl)
  await expect(page.getByRole('heading',{name:'赵工的工作进度'})).toBeVisible()
  await expect(page.locator('.member-picker')).toContainText('切换成员')
  await expect(page.locator('.person-summary')).toContainText('还剩 6 项未交付，其中 3 项已逾期')
  await expect(page.locator('.person-summary')).toContainText('共负责 17 项任务，已交付 11 项')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','65')
  const table = page.getByRole('table',{name:'未交付任务'})
  await expect(table.getByRole('columnheader')).toHaveText(['任务','所属项目','状态','截止日'])
  await expect(table.locator('.task-name')).toHaveText(state.open.map(n=>n.name))
  await expect(table.locator('.state')).toHaveText(['未开始','进行中','未开始','进行中','未开始','进行中'])
  await expect(table.locator('.dates strong')).toHaveText(['逾期 53 天','逾期 53 天','逾期 45 天'])
  await expect(table.locator('time').first()).toHaveAttribute('datetime','2026-09-04')
  await expect(table.locator('.no-date')).toHaveText(Array(3).fill('未设截止日'))
  await expect(table.getByRole('row').last()).toBeInViewport({ratio:1})
  await expect(page.locator('.profile')).not.toContainText('接下来')
  await expect(page.locator('.profile')).not.toContainText('已交付任务1')
  expect(requests).toEqual([{ownerId:'4',scope:'OPEN',size:'10',page:'1'}])
  await button(page,'已交付 11').click()
  const history = page.getByRole('table',{name:'已交付任务'})
  await expect(history.locator('.task-name')).toHaveCount(10)
  await expect(history.getByRole('columnheader')).toHaveText(['任务','所属项目','实际交付日'])
  await expect(history.locator('time').first()).toHaveAttribute('datetime','2026-10-26')
  await expect(history.locator('time').last()).toHaveAttribute('datetime','2026-10-17')
  await expect(onlyOverdue(page)).toHaveCount(0)
  await button(page,'下一页').click()
  await expect(page).toHaveURL(memberUrl+'&view=done&page=2')
  await expect(history.locator('.task-name')).toHaveText(['已交付任务11'])
  await expect(history).toContainText('交付日期未记录')
  await expect(button(page,'下一页')).toBeDisabled()
  await button(page,'未交付 6').click()
  await expect(page).toHaveURL(memberUrl)
  await expect(table.locator('.task-name')).toHaveCount(6)
  expect(state.writes).toHaveLength(0)
})

test('进行中、未开始与逾期取交集，结果数使用服务端筛选总数，详情返回保留条件', async ({page}) => {
  const {requests,state} = await mixedTasks(page)
  await page.goto(memberUrl)
  const names = page.locator('.task-name')
  await expect(names).toHaveCount(6)
  await expect(statuses(page)).toContainText('进行中 (3)')
  await onlyOverdue(page).check()
  await expect(names).toHaveText(['发放优惠券','订单接口开发','整理清单'])
  await expect(statuses(page)).not.toContainText('(3)')
  await expect(page.getByRole('status')).toContainText('筛选出 3 项')
  await statuses(page).selectOption('next')
  await expect(names).toHaveText(['发放优惠券','整理清单'])
  expect(requests.at(-1)).toMatchObject({ownerId:'4',status:'NOT_STARTED',overdue:'true',scope:'OPEN',page:'1'})
  await statuses(page).selectOption('doing')
  await expect(names).toHaveText(['订单接口开发'])
  await expect(page.getByRole('status')).toContainText('筛选出 1 项')
  expect(requests.at(-1)).toMatchObject({ownerId:'4',status:'IN_PROGRESS',overdue:'true',scope:'OPEN',page:'1'})
  await names.click()
  await button(page,'返回列表').click()
  await expect(page).toHaveURL(memberUrl+'&view=doing&overdue=1')
  await expect(onlyOverdue(page)).toBeChecked()
  await expect(statuses(page)).toHaveValue('doing')
  await expect(names).toHaveText(['订单接口开发'])
  await onlyOverdue(page).uncheck()
  await expect(names).toHaveText(['订单接口开发','补充说明','完成验收'])
  await statuses(page).selectOption('open')
  await expect(names).toHaveCount(6)
  await expect(page).toHaveURL(memberUrl)
  expect(state.writes).toHaveLength(0)
})

test('超过一页的任务从详情返回时仍在原页，旧的进行中、未开始链接可继续使用', async ({page}) => {
  await page.setViewportSize({width:320,height:812})
  const {state,requests} = await crossProjectFixture(page)
  const [doing,next] = state.open
  state.open = [...Array.from({length:10},(_,i)=>({...doing,id:400+i,name:'验收单'+i})),doing,next]
  Object.assign(state.people[0],{deliveryOpenCount:12,deliveryDoingCount:11,deliveryOverdueCount:11})
  await page.goto(memberUrl)
  await statuses(page).selectOption('doing')
  expect(await button(page,'下一页').evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
  await button(page,'下一页').click()
  await page.getByRole('link',{name:'订单接口开发',exact:true}).click()
  await button(page,'返回列表').click()
  await expect(page).toHaveURL(memberUrl+'&view=doing&page=2')
  await expect(page.locator('.task-name')).toHaveText(['订单接口开发'])
  expect(requests.at(-1)).toMatchObject({page:'2',status:'IN_PROGRESS',size:'10'})
  await statuses(page).selectOption('next')
  await expect(page).toHaveURL(memberUrl+'&view=next')
  await expect(page.locator('.task-name')).toHaveText(['发放优惠券'])
  await page.goto(memberUrl+'&doingPage=3')
  await expect(page.locator('.task-name')).toHaveText(['验收单8','验收单9','订单接口开发'])
  await page.goto(memberUrl+'&nextPage=1')
  await expect(page.locator('.task-name')).toHaveText(['发放优惠券'])
  expect(requests.at(-1)).toMatchObject({page:'1',status:'NOT_STARTED',size:'4'})
})

test('手机单列显示项目、截止日和状态，长标题、跨年日期、受阻和无结果可恢复', async ({page}) => {
  await page.setViewportSize({width:320,height:812})
  const {state} = await crossProjectFixture(page,'VIEWER')
  const [doing,next] = state.open
  Object.assign(doing, {planStart:'2025-12-30',planEnd:'2025-12-31',flags:{overdue:true,blocked:true},
    blockedReason:'等待确认',name:'非常长的功能名称'+'abcdefghijk'.repeat(5)})
  Object.assign(next,{planStart:'2026-10-27',planEnd:'2026-10-27',projectName:'测试项目'.repeat(8)})
  await page.goto(memberUrl)
  const table = page.getByRole('table',{name:'未交付任务'})
  await expect(table).toContainText('受阻 · 等待确认')
  await expect(table).toContainText('2025-12-31 截止')
  await expect(table.locator('.today')).toHaveText('今天到期')
  await expect(table.locator('.project .mobile-label').first()).toBeVisible()
  const checkWidth = async () => {
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    expect(await page.locator('.profile').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(0)
  }
  await checkWidth()
  for (const control of [page.locator('.task-filters label'), statuses(page)]) {
    expect(await control.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
  }
  await statuses(page).selectOption('next')
  await onlyOverdue(page).check()
  await expect(page.getByText('没有符合条件的任务')).toBeVisible()
  await checkWidth()
  expect(await button(page,'清除筛选').evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
  await button(page,'清除筛选').click()
  await expect(table.locator('.task-name')).toHaveCount(2)
  await expect(page).toHaveURL(memberUrl)
  expect(state.writes).toHaveLength(0)
})

test('任务全部交付时默认查看实际成果，不请求空的待办列表', async ({page}) => {
  const {state,requests} = await crossProjectFixture(page)
  state.open = []
  Object.assign(state.people[0],{deliveryOpenCount:0,deliveryDoingCount:0,deliveryOverdueCount:0,openBugCount:0,overdueBugCount:0})
  await page.goto(memberUrl)
  await expect(page.getByRole('heading',{name:'5 项任务已全部交付'})).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','100')
  await expect(button(page,'已交付 5')).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.task-name')).toHaveCount(5)
  expect(requests.map(q=>q.scope)).toEqual(['DONE'])
  await button(page,'未交付 0').click()
  await expect(page.getByText('暂无未交付任务',{exact:true})).toBeVisible()
  expect(requests.at(-1)).toMatchObject({scope:'OPEN',ownerId:'4'})
})

test('全部逾期不重复提供无效筛选，进展只显示附件说明，点击仍可查看原记录', async ({page}) => {
  const {state} = await crossProjectFixture(page)
  const [active, waiting] = state.open
  const downloads = []
  page.on('request', request => {
    if (/\/attachments\/\d+/.test(request.url())) downloads.push(request.url())
  })
  active.latestNote = '![image.png](attachment:11)'
  active.overdueReason = active.latestNote
  Object.assign(waiting,{flags:{overdue:true}, planStart:'2026-10-25',planEnd:'2026-10-26',
    overdueReason:'[延期说明.pdf](attachment:12)',latestNote:'请检查 [表\\[1\\].xlsx](attachment:13) ![图](attachment:1',
    latestNoteBy:'赵工',latestNoteAt:'2026-10-24T10:30:00'})
  state.people[0].deliveryOverdueCount = 2
  await page.goto(memberUrl)
  await expect(page.locator('.person-summary')).toContainText('还剩 2 项未交付，全部已逾期')
  await expect(onlyOverdue(page)).toHaveCount(0)
  const notes = page.locator('.latest-note')
  await expect(notes).toHaveText(['李经理 · 10-26 09:00 ［图片］','赵工 · 10-24 10:30 请检查 ［附件］表[1].xlsx ［图片］'])
  await expect(page.locator('.member-tasks')).toContainText('逾期 · ［附件］延期说明.pdf')
  await expect(page.locator('.member-tasks')).not.toContainText('attachment:')
  expect(downloads).toEqual([])
  await notes.first().click()
  await expect(page).toHaveURL('/nodes/106?tab=records')
  expect(state.writes).toHaveLength(0)
})

test('默认已交付翻到第 2 页后，查看详情期间新增未交付任务，返回仍在交付记录原页', async ({page}) => {
  const {state, requests} = await mixedTasks(page)
  const assigned = state.open[3]
  state.open = []
  state.status = 'DONE'
  Object.assign(state.done[10],{id:106, name:'订单接口开发', actualEnd:'2026-10-12'})
  Object.assign(state.people[0],{deliveryOpenCount:0, deliveryDoingCount:0, deliveryOverdueCount:0})
  await page.goto(memberUrl)
  await expect(button(page,'已交付 11')).toHaveAttribute('aria-pressed','true')
  await button(page,'下一页').click()
  await page.getByRole('link',{name:'订单接口开发',exact:true}).click()
  await expect(page).toHaveURL('/nodes/106')
  // 模拟其他人在此期间新分配了任务，个人汇总随之变化。
  state.open = [assigned]
  Object.assign(state.people[0],{deliveryOpenCount:1, deliveryDoingCount:1})
  await button(page,'返回列表').click()
  await expect(page.locator('.person-summary')).toContainText('还剩 1 项未交付')
  await expect(page.locator('.task-name')).toHaveText(['订单接口开发'])
  await expect(button(page,'已交付 11')).toHaveAttribute('aria-pressed','true')
  await expect(page).toHaveURL(memberUrl+'&view=done&page=2')
  expect(requests.at(-1)).toMatchObject({scope:'DONE',page:'2'})
  expect(state.writes).toHaveLength(0)
})

test('别人交付后切换记录时更新汇总，逾期交集不会缩小总量或触发反复请求', async ({page}) => {
  const {state,requests} = await crossProjectFixture(page)
  const owner = state.people[0]
  const summary = page.locator('.person-summary')
  owner.deliveryDoneCount = 0
  state.done = []
  await page.goto(memberUrl)
  await expect(page.locator('.task-name')).toHaveCount(2)
  await onlyOverdue(page).check()
  await expect(page.locator('.task-name')).toHaveText(['订单接口开发'])
  await expect(summary).toContainText('共负责 2 项任务，已交付 0 项')
  expect(state.summaryReads).toBe(1)
  const [finished, pending] = state.open
  state.open = [pending]
  state.done = [{...finished, status:'DONE', flags:{}, actualEnd:'2026-10-27'}]
  Object.assign(owner,{deliveryOpenCount:1, deliveryDoingCount:0, deliveryOverdueCount:0, deliveryDoneCount:1})
  await button(page,'已交付 0').click()
  await expect(page.getByRole('table',{name:'已交付任务'})).toContainText('订单接口开发')
  await expect(summary).toContainText('共负责 2 项任务，已交付 1 项')
  await expect(summary).not.toContainText('已逾期')
  await expect(button(page,'已交付 1')).toHaveAttribute('aria-pressed','true')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','50')
  expect(state.summaryReads).toBe(2)
  expect(requests.map(q=>q.scope)).toEqual(['OPEN','OPEN','DONE'])
  expect(state.writes).toHaveLength(0)
})

test('后台核对发现成员已不可见时关闭该成员的明细并移除旧页面', async ({page}) => {
  const {state} = await crossProjectFixture(page,'USER',2)
  await page.goto(memberUrl)
  await expect(page.locator('.task-name')).toHaveCount(2)
  state.people = state.people.filter(person => person.id!==4)
  state.open = []
  state.done = []
  let finishSummary
  state.delaySummary = new Promise(resolve=>{finishSummary=resolve})
  await button(page,'已交付 5').click()
  await expect.poll(()=>!!state.delaySummary).toBe(false)
  await button(page,'待处理 Bug 1').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  finishSummary()
  await expect(page.getByRole('heading',{name:'找不到这位成员，或你没有查看权限'})).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.profile')).toHaveCount(0)
  expect(state.summaryReads).toBe(2)
  expect(state.writes).toHaveLength(0)
})
