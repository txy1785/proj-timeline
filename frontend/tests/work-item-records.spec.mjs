import { test, expect } from '@playwright/test'
import { prepare } from './helpers/task-fixture.mjs'

/** 工作项记录接口的内存实现；附件上传沿用共享夹具，归属按请求里的 ownerType 记录。 */
async function mockNodeNotes(page, state, userId) {
  state.nodeNotes = []
  state.nodeUploads = []
  await page.route(/\/api\/(nodes\/106\/notes|node-notes\/\d+)$/, async route => {
    const req = route.request(), path = new URL(req.url()).pathname.slice(4), method = req.method()
    const reply = (data, status = 200) => route.fulfill({ status, json: { code: status === 200 ? 0 : 4004, msg: 'ok', data } })
    if (method !== 'GET') state.writes.push({ method, path, body: method === 'DELETE' ? null : req.postDataJSON() })
    if (path === '/nodes/106/notes' && method === 'GET') return reply(state.nodeNotes)
    if (path === '/nodes/106/notes' && method === 'POST') {
      const body = req.postDataJSON()
      const note = { id: 500 + state.nodeNotes.length, nodeId: 106, title: body.title, content: body.content, authorId: userId, authorName: '李经理', createdAt: '2026-10-27T09:30:00' }
      state.nodeNotes.unshift(note); return reply(note)
    }
    const note = state.nodeNotes.find(item => item.id === Number(path.split('/').pop()))
    if (!note) return reply(null, 404)
    if (method === 'PUT') { Object.assign(note, req.postDataJSON(), { updatedAt: '2026-10-27T10:00:00', updatedByName: '李经理' }); return reply(note) }
    state.nodeNotes = state.nodeNotes.filter(item => item !== note); return reply(null)
  })
  await page.route('**/api/attachments', async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    const raw = route.request().postDataBuffer()?.toString('binary') || ''
    state.nodeUploads.push({ ownerType: (raw.match(/name="ownerType"\r\n\r\n([^\r\n]+)/) || [])[1], category: (raw.match(/name="category"\r\n\r\n([^\r\n]+)/) || [])[1] })
    return route.fallback()
  })
}

async function pasteImage(page) {
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File([new Uint8Array([137, 80, 78, 71])], '流程图.png', { type: 'image/png' }))
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: data })
    document.querySelector('[role="textbox"][aria-label="进展内容"]').dispatchEvent(event)
  })
}

test('work item manager writes, edits and deletes named Markdown records with pasted files', async ({ page }) => {
  test.setTimeout(30_000)
  const state = await prepare(page, 'USER', 2)
  await mockNodeNotes(page, state, 2)
  await page.goto('/nodes/106')
  await page.getByRole('button', { name: '标题',exact:true }).click()
  const name = page.getByRole('textbox', { name: '进展标题' })
  await expect(name).toHaveValue('进展记录-2026-10-27-1')
  await name.fill('接口设计')
  const draft = page.getByRole('textbox', { name: '进展内容' })
  await draft.click()
  await draft.pressSequentially('## 订单接口')
  await pasteImage(page)
  await expect(draft.locator('img')).toHaveCount(1)
  expect(state.nodeUploads).toContainEqual({ ownerType: 'NODE', category: 'NODE_RECORD' })
  await page.getByRole('button', { name: '发布进展', exact: true }).click()
  await expect(page.getByText('📄 接口设计.md')).toBeVisible()
  await expect(page.locator('.md-upload-chip')).toHaveCount(0)
  const saved = state.writes.find(item => item.method === 'POST' && item.path === '/nodes/106/notes')
  expect(saved.body.title).toBe('接口设计.md')
  expect(saved.body.content).toMatch(/订单接口[\s\S]*attachment:900/)
  await expect(page.getByRole('heading', { name: '进展记录 1', exact: true })).toBeVisible()

  await page.getByRole('button',{name:'进展选项'}).click()
  await page.getByRole('menuitem', { name: '编辑', exact: true }).click()
  await expect(page.getByText('编辑已保存记录', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '格式', exact:true }).click()
  await page.getByRole('button', { name: '源码', exact: true }).click()
  await page.getByRole('textbox', { name: '进展内容' }).fill('改为联调结论')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.locator('.task-note')).toContainText('改为联调结论')
  expect(state.writes.find(item => item.method === 'PUT' && item.path === '/node-notes/500').body.content).toBe('改为联调结论')

  await page.getByRole('button',{name:'进展选项'}).click()
  await page.getByRole('menuitem', { name: '删除', exact: true }).click()
  await page.getByRole('dialog', { name: '删除记录' }).getByRole('button', { name: '删除', exact: true }).click()
  await expect(page.locator('.task-note')).toHaveCount(0)
})

test('单项详情标明当前位置，创建记录直接显示中文，任务入口返回项目清单', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  await mockNodeNotes(page, state, 2)
  const task = state.project().modules[0].nodes[0]
  task.logs = [{
    id: 1, action: 'CREATE', detail: '创建工作项', userName: '管理员', createdAt: '2026-10-23T11:02:00',
    beforeValue: {}, afterValue: JSON.stringify({ name: '多轮面试', type: 'FEATURE', futureField: { extra: '内部数据' } })
  }]
  await page.route('**/api/nodes/106', route => route.fulfill({ json: { code: 0, data: task } }))
  await page.setViewportSize({ width: 1097, height: 883 })
  await page.goto('/nodes/106')
  await page.getByRole('heading', { name: task.name, exact: true }).waitFor()
  const tab = page.getByRole('navigation', { name: '当前项目' }).getByRole('link', { name: '任务', exact: true })
  await expect(tab).toHaveAttribute('aria-current', 'location')
  await expect(page.locator('.topbar-crumbs [aria-current]')).toHaveText('/ 任务详情')
  const entry = page.locator('.node-log')
  await expect(entry).not.toBeVisible()
  await page.locator('.activity > summary').click()
  await expect(entry.locator('strong')).toHaveText('创建任务')
  await expect(entry.locator('dt')).toHaveText(['名称', '类型'])
  await expect(entry.locator('dd')).toHaveText(['多轮面试', '功能开发'])
  await expect(entry.locator('time')).toHaveText('2026-10-23 11:02')
  await expect(entry).not.toContainText(/→|—|before|after|FEATURE|内部数据|futureField/)
  await expect(entry.locator('pre,details')).toHaveCount(0)
  await tab.click()
  await expect(page).toHaveURL('/projects/1/work-items')
  await expect(tab).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.work-table .task-title')).toHaveCount(2)
  await expect(page.locator('.topbar-crumbs')).not.toContainText('任务详情')
  expect(state.writes).toEqual([])
})

test('操作记录只比较已改字段，兼容日期数组、交付要求和不完整的历史数据', async ({ page }) => {
  const state = await prepare(page, 'VIEWER', 6)
  await mockNodeNotes(page, state, 6)
  const task = state.project().modules[0].nodes[0]
  task.logs = [
    { id: 5, action: 'RESCHEDULE', detail: '更新工作项',
      beforeValue: { type: 'TEST', planStart: '2026-10-22', planEnd: [2026,10,23], ownerId: 4, description: '旧说明' },
      afterValue: { type: 'TEST', start: [2026,10,22], end: '2026-11-02', owner: 2, description: null } },
    { id: 4, action: 'STATUS_CHANGE', detail: '工作项状态变更为 IN_PROGRESS', beforeValue: { status: 'NOT_STARTED' },
      afterValue: { status: 'IN_PROGRESS', requirements: [{ name: '验收单', status: 'PROVIDED', ownerId: 4, attachmentIds: [22] }] } },
    { id: 3, action: 'COMPLETE', detail: '工作项状态变更为 DONE', beforeValue: {status: 'IN_PROGRESS'}, afterValue: {status: 'DONE'} },
    { id: 2, action: 'DELIVERABLE_DELETE', detail: '删除交付物', beforeValue: { name: '验收单' }, afterValue: { reason: '取消验收' } },
    { id: 1, action: 'CREATE', detail: '创建项目级工作项', beforeValue: null, afterValue: '{invalid}' }
  ]
  await page.route('**/api/nodes/106', route => route.fulfill({ json: { code: 0, data: task } }))
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/nodes/106?tab=activity')
  await page.getByRole('heading', { name: task.name, exact: true }).waitFor()
  const entries = page.locator('.node-log')
  await expect(entries.first()).toBeVisible()
  await expect(entries.first().locator('dt')).toHaveText(['说明', '负责人', '截止日'])
  await expect(entries.first().locator('dd')).toContainText([/旧说明.*已清空/, /赵工.*李经理/, /2026-10-23.*2026-11-02/])
  await expect(entries.nth(1)).toContainText(/未开始.*进行中.*验收单.*已提供.*赵工.*#22/s)
  await expect(entries.nth(2).locator('strong')).toContainText('已交付')
  await expect(entries.nth(3).locator('dd')).toHaveText(['验收单', '取消验收'])
  await expect(entries.last().locator('dl')).toHaveCount(0)
  await expect(page.locator('.activity')).not.toContainText(/invalid|IN_PROGRESS|PROVIDED|attachmentIds|DONE|\[2026/)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  expect(state.writes).toEqual([])
})

test('同名改派和移动以编号区分，交付要求只改状态时仍能认出对象', async ({page}) => {
  const state = await prepare(page, 'USER', 2)
  await mockNodeNotes(page, state, 2)
  const task = state.project().modules[0].nodes[0]
  task.logs = [
    {id: 3, action: 'RESCHEDULE', detail: '更新工作项',
      beforeValue: {ownerId: 4, ownerName: '小王'}, afterValue: {owner: 6, ownerName: '小王'}},
    {id: 2, action: 'RESCHEDULE', detail: '移动工作项',
      beforeValue: {moduleId: null}, afterValue: {moduleId: 3, moduleName: '项目任务'}},
    {id: 1, action: 'DELIVERABLE_UPDATE', detail: '更新交付物',
      beforeValue: {name: '测试报告', status: 'WANTED'}, afterValue: {name: '测试报告', status: 'PROVIDED'}}
  ]
  await page.route('**/api/nodes/106', route => route.fulfill({ json: { code: 0, data: task } }))
  await page.goto('/nodes/106?tab=activity')
  await page.getByRole('heading', { name: task.name, exact: true }).waitFor()
  const entries = page.locator('.node-log')
  await expect(entries.nth(0).locator('dd')).toHaveText(/小王 #4.*小王 #6/)
  await expect(entries.nth(1).locator('dd')).toHaveText(/项目任务.*项目任务 #3/)
  await expect(entries.nth(2).locator('strong')).toHaveText('更新交付物「测试报告」')
  await expect(entries.nth(2).locator('dd')).toHaveText(/待提供.*已提供/)
})

test('unsaved work item record blocks leaving until the user decides', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  await mockNodeNotes(page, state, 2)
  await page.goto('/nodes/106?tab=records')
  const draft = page.getByRole('textbox', { name: '进展内容' })
  await draft.click()
  await draft.pressSequentially('还没保存')
  await page.getByRole('navigation', { name: '当前项目' }).getByRole('link', { name: '任务', exact: true }).click()
  const prompt = page.getByRole('dialog', { name: '未保存的进展记录' })
  await expect(prompt).toBeVisible()
  await prompt.getByRole('button', { name: '放弃并关闭', exact: true }).click()
  await expect(page).toHaveURL('/projects/1/work-items')
})

test('members without work item rights read records but cannot write them', async ({ page }) => {
  const state = await prepare(page, 'USER', 6)
  await mockNodeNotes(page, state, 6)
  state.nodeNotes.push({ id: 700, nodeId: 106, title: '验收说明.md', content: '已验收', authorId: 4, authorName: '赵工', createdAt: '2026-10-26T09:00:00' })
  await page.goto('/nodes/106?tab=records')
  await expect(page.getByText('📄 验收说明.md')).toBeVisible()
  await expect(page.getByRole('textbox', { name: '进展内容' })).toHaveCount(0)
  await page.getByRole('button',{name:'进展选项'}).click()
  await expect(page.getByRole('menuitem', { name: '编辑', exact: true })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: '下载 .md', exact: true })).toBeVisible()
})
test('a work item record draft survives a failed reload and still guards leaving', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  await mockNodeNotes(page, state, 2)
  await page.goto('/nodes/106?tab=records')
  const draft = page.getByRole('textbox', { name: '进展内容' })
  await draft.click()
  await draft.pressSequentially('重新加载前的草稿')
  await page.route('**/api/nodes/106', route => route.request().method() === 'GET'
    ? route.fulfill({ status: 404, json: { code: 4004, msg: '工作项不存在', data: null } }) : route.fallback())
  await page.getByRole('button', { name: '确认交付', exact: true }).click()
  await page.getByRole('dialog', { name: '确认交付' }).getByRole('button', { name: '确认已交付', exact: true }).click()
  await expect(page.getByRole('heading', { name: '工作项暂时不可用' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '未保存的记录草稿' })).toHaveValue('重新加载前的草稿')
  await page.getByRole('button', { name: '返回项目', exact: true }).click()
  const prompt = page.getByRole('dialog', { name: '未保存的进展记录' })
  await expect(prompt).toBeVisible()
  await prompt.getByRole('button', { name: '返回保留草稿', exact: true }).click()
  await expect(page).toHaveURL(/\/nodes\/106/)
})

test('task page keeps the record draft on its error page after a failed reload', async ({ page }) => {
  const state = await prepare(page)
  await page.goto('/nodes/106/tasks/11')
  await page.getByRole('tab', { name: /进展记录/ }).click()
  const draft = page.getByRole('textbox', { name: '进展内容' })
  await draft.click()
  await draft.pressSequentially('出错前的修复草稿')
  state.failNextStatus = true
  await page.route('**/api/nodes/106', route => route.request().method() === 'GET'
    ? route.fulfill({ status: 404, json: { code: 4004, msg: '任务已删除', data: null } }) : route.fallback())
  await page.locator('.task-detail-page').getByRole('button', { name: '标记已解决', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '未保存的记录草稿' })).toHaveValue('出错前的修复草稿')
  await page.locator('.task-detail-error').getByRole('button', { name: '返回工作项', exact: true }).click()
  const prompt = page.getByRole('dialog', { name: '未保存的进展记录' })
  await expect(prompt).toBeVisible()
  await expect(prompt.getByRole('button', { name: '放弃并关闭', exact: true })).toBeVisible()
  await prompt.getByRole('button', { name: '返回保留草稿', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '未保存的记录草稿' })).toHaveValue('出错前的修复草稿')
})
