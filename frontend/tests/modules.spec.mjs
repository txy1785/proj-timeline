import { test, expect } from '@playwright/test'
import { prepare } from './helpers/task-fixture.mjs'

const emptyModule = { id: 3, projectId: 1, name: '报表管理', ownerId: 2, ownerName: '李经理', nodes: [] }
function moduleGroup(page) { return page.locator('.work-table tbody').filter({ has: page.locator('.group-row').getByRole('link', { name: emptyModule.name, exact: true }) }) }
function workTab(page) { return page.getByRole('navigation', { name: '当前项目' }).getByRole('link', { name: '任务', exact: true }) }
function groupedView(page) { return page.getByRole('button', { name: '任务分组', exact: true }) }

test('a newly created empty module appears immediately, survives reload and opens its work page', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  await page.route('**/api/projects/1/modules', route => {
    const body = route.request().postDataJSON()
    const module = { ...emptyModule, ...body }
    state.extraModules.push(module)
    return route.fulfill({ json: { code: 0, msg: 'ok', data: module } })
  })
  await page.goto('/projects/1/modules')
  await expect(workTab(page)).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: '新建分组', exact: true }).click()
  const form = page.getByRole('dialog', { name: '新建分组', exact: true })
  await form.getByRole('textbox', { name: '分组名称' }).fill(emptyModule.name)
  await form.getByRole('button', { name: '创建分组', exact: true }).click()
  await expect(form).toBeHidden()
  await expect(groupedView(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL('/projects/1/work-items?group=module')
  await expect(moduleGroup(page)).toBeVisible()
  await expect(page.locator('.quick-create')).toContainText(emptyModule.name)
  await expect(moduleGroup(page).locator('.group-row').getByRole('button', { name: '新建任务', exact: true })).toBeVisible()
  await expect(moduleGroup(page).locator('.group-toggle')).toHaveCount(0)
  const toggle = page.getByRole('button', { name: '展开或收起订单与支付' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('link', { name: '订单接口开发' })).toBeHidden()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('link', { name: '订单接口开发' })).toBeVisible()
  await expect(moduleGroup(page).getByText('还没有任务', { exact: true })).toBeVisible()
  await moduleGroup(page).getByRole('button', { name: '新建任务', exact: true }).click()
  const workForm = page.getByRole('dialog', { name: '新建任务', exact: true })
  await expect(workForm.getByRole('textbox', { name: '任务分组' })).toHaveValue(emptyModule.name)
  await workForm.getByRole('button', { name: '取消', exact: true }).click()
  await page.reload()
  await expect(moduleGroup(page)).toBeVisible()
  await moduleGroup(page).getByRole('link', { name: emptyModule.name, exact: true }).click()
  await expect(page).toHaveURL('/projects/1/modules/3')
  await expect(workTab(page)).toHaveAttribute('aria-current', 'location')
  await expect(page.getByRole('heading', { name: emptyModule.name, exact: true })).toBeVisible()
  await page.getByRole('link', { name: '任务分组', exact: true }).click()
  await expect(page).toHaveURL('/projects/1/work-items?group=module')
  await expect(moduleGroup(page)).toBeVisible()
})

test('one switch on the task page reveals empty groups, owners and whole-group counts', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  state.extraModules.push(emptyModule)
  await page.goto('/projects/1/overview')
  await expect(groupedView(page)).toHaveAttribute('aria-pressed', 'false')
  await groupedView(page).click()
  await expect(moduleGroup(page)).toContainText('负责人 李经理')
  await expect(page.locator('.group-row').filter({ hasText: '订单与支付' })).toContainText('已交付')
  await moduleGroup(page).getByRole('link', { name: emptyModule.name }).click()
  await expect(page).toHaveURL('/projects/1/modules/3')
})

test('group rows fit a 320px viewport without horizontal page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  const state = await prepare(page, 'USER', 2)
  state.extraModules.push(emptyModule)
  await page.goto('/projects/1/modules')
  await expect(moduleGroup(page)).toBeVisible()
  const width = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth }))
  expect(width.content).toBeLessThanOrEqual(width.viewport)
})

test('empty modules respect location, risk and search filters', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  state.extraModules.push(emptyModule)
  await page.goto('/projects/1/work-items?risk=overdue')
  await expect(page.getByRole('heading', { name: '商城系统开发', exact: true })).toBeVisible()
  await expect(moduleGroup(page)).toHaveCount(0)
  await page.getByRole('button', { name: '清除筛选', exact: true }).click()
  await groupedView(page).click()
  await page.getByRole('button', { name: '筛选', exact: true }).click()
  await expect(moduleGroup(page)).toBeVisible()
  await page.locator('.el-select').filter({ has: page.getByRole('combobox', { name: '筛选分组', exact: true }) }).click()
  await page.getByRole('option', { name: emptyModule.name, exact: true }).click()
  await expect(page.locator('.work-table tbody')).toHaveCount(1)
  await expect(moduleGroup(page)).toBeVisible()
  await expect(page.getByRole('heading', { name: '当前筛选下没有任务', exact: true })).toHaveCount(0)
  await page.getByRole('textbox', { name: '搜索任务', exact: true }).fill('不匹配的工作项')
  await expect(page.locator('.work-table tbody')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '当前筛选下没有任务', exact: true })).toBeVisible()
})

for (const persona of [{ role: 'VIEWER', archived: false }, { role: 'USER', archived: true }]) {
  test(`empty modules remain visible without creation actions for ${persona.role} archived=${persona.archived}`, async ({ page }) => {
    const state = await prepare(page, persona.role, 2, { archived: persona.archived })
    state.extraModules.push(emptyModule)
    await page.goto('/projects/1/modules')
    await expect(moduleGroup(page)).toBeVisible()
    await expect(page.getByRole('button', { name: '新建分组', exact: true })).toHaveCount(0)
    await expect(groupedView(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(moduleGroup(page).getByRole('button', { name: '新建任务', exact: true })).toHaveCount(0)
    await moduleGroup(page).getByRole('link', { name: emptyModule.name }).click()
    await expect(page.getByRole('heading', { name: emptyModule.name })).toBeVisible()
    await expect(quickTitle(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /编辑分组|申请修改分组|上传文件|添加任务/ })).toHaveCount(0)
    expect(state.writes).toHaveLength(0)
  })
}

const ok = (route, data) => route.fulfill({ json: { code: 0, msg: 'ok', data } })
const quickTitle = page => page.getByRole('textbox', { name: '快速添加任务' })

test('查看未分组后返回原分组，恢复搜索和折叠，清除筛选不复用旧历史', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  const project = state.project()
  project.projectWorkItems[0].name = '订单确认'
  await page.route('**/api/projects/1/timeline', route => ok(route, project))
  await page.goto('/projects/1/work-items?group=module')
  await page.getByRole('button', { name: '筛选', exact: true }).click()
  const search = page.getByRole('textbox', { name: '搜索任务' })
  await search.fill('订单')
  const toggle = page.getByRole('button', { name: '展开或收起订单与支付' })
  await toggle.click()
  const general = page.getByRole('link', { name: '未分组', exact: true })
  await general.click()
  await expect(page).toHaveURL('/projects/1/work-items?moduleId=project&status=ALL')
  await expect(search).toHaveValue('')
  await expect(page.locator('.task-title')).toHaveText(['订单确认'])
  await page.goBack()
  await expect(groupedView(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(search).toHaveValue('订单')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('.task-title')).toHaveText(['订单确认'])
  await page.goForward()
  await expect(search).toHaveValue('')
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(page).toHaveURL('/projects/1/work-items')
  await expect(page.locator('.task-title')).toHaveCount(2)
  await groupedView(page).click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
})

for (const user of [{ id: 2, remaining: '未分组' }, { id: 4, remaining: '订单与支付' }, { id: 4, remaining: '' }]) {
  test(`快捷录入时分组失效，保留标题并等待重选，剩余目标为${user.remaining || '无'}`, async ({ page }) => {
    const state = await prepare(page, 'USER', user.id)
    const project = state.project()
    if (user.id === 2) {
      const task = project.modules[0].nodes[0]
      project.projectWorkItems = [{ ...task, moduleId: null, moduleName: null, moduleOwnerId: null }]
      project.modules = []
    }
    project.modules.push({ ...emptyModule, ownerId: user.id })
    await page.route('**/api/projects/1/timeline', route => ok(route, project))
    const writes = []
    await page.route('**/api/projects/1/nodes', route => {
      const body = route.request().postDataJSON()
      writes.push(body)
      return ok(route, { id: 701, ...body })
    })
    await page.route('**/api/nodes/106', route => {
      if (route.request().method() !== 'PUT') return route.fallback()
      project.modules.pop()
      if (!user.remaining) project.modules[0].ownerId = 2
      return ok(route, {})
    })
    await page.goto('/projects/1/work-items')
    const picker = page.getByRole('combobox', { name: '新任务分组' })
    const select = page.locator('.el-select').filter({ has: picker })
    await select.click()
    await page.getByRole('option', { name: emptyModule.name, exact: true }).click()
    const title = quickTitle(page)
    await title.fill('生成月报')
    await page.locator('.owner-cell .el-select').filter({ has: page.getByRole('combobox', { name: '订单接口开发负责人' }) }).click()
    await page.getByRole('option', { name: '李经理' }).click()
    await expect(page.getByRole('alert').filter({ hasText: user.remaining ? '原分组已不可用' : '已无添加任务的权限' })).toBeVisible()
    await expect(title).toHaveValue('生成月报')
    await expect(page.getByRole('button', { name: '添加任务', exact: true })).toBeDisabled()
    await title.press('Enter')
    expect(writes).toHaveLength(0)
    if (!user.remaining) {
      await expect(title).toHaveAttribute('readonly', '')
      await expect(picker).toBeDisabled()
      return
    }
    await select.click()
    await page.getByRole('option', { name: user.remaining, exact: true }).click()
    await expect(page.getByRole('button', { name: '添加任务', exact: true })).toBeEnabled()
    await title.press('Enter')
    await expect(title).toHaveValue('')
    expect(writes).toEqual([{ name: '生成月报', moduleId: user.id === 2 ? null : 2 }])
  })
}

test('分组重名时用编号区分，不会把同名分组当作未分组', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  state.extraModules.push({ ...emptyModule, name: '订单与支付' }, { ...emptyModule, id: 4, name: '未分组' })
  const writes = []
  await page.route('**/api/projects/1/nodes', route => {
    const body = route.request().postDataJSON()
    writes.push(body)
    return ok(route, { id: 702, ...body })
  })
  await page.goto('/projects/1/work-items?group=module')
  const expected = ['订单与支付 #2', '订单与支付 #3', '未分组 #4', '未分组']
  await expect(page.locator('.group-name')).toHaveText(expected)
  const verifyChoices = async (selector, labels, choose) => {
    await selector.click()
    await expect(page.getByRole('option')).toHaveText(labels)
    await page.getByRole('option', { name: choose, exact: true }).click()
    await expect(page.getByRole('option')).toHaveCount(0)
  }
  await page.getByRole('button', { name: '筛选', exact: true }).click()
  await verifyChoices(page.locator('.filters-panel .el-select').first(), ['全部分组', ...expected], '全部分组')
  await verifyChoices(page.locator('.quick-create .el-select').first(), expected, '未分组 #4')
  await quickTitle(page).fill('更新导出')
  await quickTitle(page).press('Enter')
  await expect(quickTitle(page)).toHaveValue('')
  expect(writes).toEqual([{ name: '更新导出', moduleId: 4 }])
  for (const name of ['批量录入', '新建任务（详细）']) {
    await page.getByRole('button', { name: '更多操作' }).click()
    await page.getByRole('menuitem', { name }).click()
    const dialog = page.getByRole('dialog')
    await verifyChoices(dialog.locator('.el-select').filter({ has: page.getByRole('combobox', { name: /录入分组|任务分组/ }) }), expected, '未分组')
    await dialog.getByRole('button', { name: name === '批量录入' ? '关闭' : '取消', exact: true }).click()
    await expect(dialog).toBeHidden()
  }
  await page.getByRole('link', { name: '订单与支付 #3' }).click()
  await expect(page.getByRole('heading', { name: '订单与支付 #3' })).toBeVisible()
  await page.getByRole('button', { name: '编辑分组' }).click()
  await expect(page.getByRole('textbox', { name: '分组名称' })).toHaveValue('订单与支付')
})

test('没有分组时直接录入，筛选、批量和详细表单均无需选择分组', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  const project = { ...state.project(), modules: [], projectWorkItems: [] }
  await page.route('**/api/projects/1/timeline', route => ok(route, project))
  let body
  await page.route('**/api/projects/1/nodes', route => {
    body = route.request().postDataJSON()
    const item = { ...body, id: 801, ownerId: 2, ownerName: '李经理', status: 'NOT_STARTED', flags: {} }
    project.projectWorkItems.push(item)
    return ok(route, item)
  })
  await page.goto('/projects/1/work-items')
  await expect(groupedView(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: '新建分组' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: '新任务分组' })).toHaveCount(0)
  await quickTitle(page).fill('核对演示数据')
  await quickTitle(page).press('Enter')
  await expect(page.getByRole('link', { name: '核对演示数据' })).toBeVisible()
  expect(body).toEqual({ name: '核对演示数据', moduleId: null })
  await page.getByRole('button', { name: '筛选', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '筛选分组' })).toHaveCount(0)
  await page.locator('.work-table .el-checkbox').click()
  await expect(page.getByText('已选 1 项')).toBeVisible()
  await expect(page.getByRole('button', { name: '移动到分组' })).toHaveCount(0)
  for (const name of ['新建任务（详细）', '批量录入']) {
    await page.getByRole('button', { name: '更多操作' }).click()
    await page.getByRole('menuitem', { name }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('任务分组')).toHaveCount(0)
    await expect(dialog.getByRole('combobox', { name: '录入分组' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  }
})

test('组负责人只输标题即可在当前组建任务，交付和取消分开统计，历史仍能打开', async ({ page }) => {
  const state = await prepare(page, 'USER', 4)
  const project = state.project()
  const group = project.modules[0]
  const original = group.nodes[0]
  group.nodes.push({ ...original, id: 301, name: '已上线的接口', status: 'DONE', actualEnd: '2026-10-18' },
    { ...original, id: 302, name: '停用的接口', status: 'CANCELLED' })
  await page.route('**/api/projects/1/timeline', route => ok(route, project))
  const writes = []
  await page.route('**/api/projects/1/nodes', route => {
    const body = route.request().postDataJSON()
    writes.push(body)
    const item = { ...body, id: 803, ownerId: group.ownerId, ownerName: group.ownerName, status: 'NOT_STARTED', flags: {} }
    group.nodes.push(item)
    return ok(route, item)
  })
  await page.goto('/projects/1/modules/2')
  await expect(page.getByRole('heading', { name: '订单与支付' })).toBeVisible()
  await expect(page.locator('.summary')).toContainText('已交付 1 / 2')
  await expect(page.getByRole('button', { name: '编辑分组' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: '新任务分组' })).toHaveCount(0)
  await expect(page.locator('.quick-create')).toContainText('赵工')
  await expect(page.getByRole('link', { name: /已上线的接口/ })).toHaveCount(0)
  await page.locator('.history summary').click()
  await expect(page.getByRole('link', { name: /已上线的接口/ })).toHaveAttribute('href', '/nodes/301')
  await expect(page.getByRole('link', { name: /停用的接口/ })).toContainText('已取消')
  await quickTitle(page).fill('对账回调')
  await quickTitle(page).press('Enter')
  await expect(page.getByRole('link', { name: '对账回调' })).toHaveAttribute('href', '/nodes/803')
  await expect(page.locator('.summary')).toContainText('已交付 1 / 3')
  await expect(page.getByRole('button', { name: '开始工作' })).toBeVisible()
  expect(writes).toEqual([{ name: '对账回调', moduleId: 2 }])
  await expect(page).toHaveURL('/projects/1/modules/2')
  await page.getByRole('button', { name: '编辑分组' }).click()
  await expect(page.getByRole('dialog', { name: '编辑分组' })).toBeVisible()
  await expect(page.getByRole('button', { name: '删除分组' })).toHaveCount(0)
})

test('组内发布进展结果未确认时不自动重试，保留草稿', async ({ page }) => {
  await prepare(page, 'USER', 4)
  let writes = 0
  await page.route('**/api/nodes/106/notes', route => {
    writes++
    return route.fulfill({ status: 200, json: { code: 5000, msg: '写入异常', data: null } })
  })
  await page.goto('/projects/1/modules/2')
  await page.getByRole('button', { name: '写进展' }).click()
  const note = page.getByRole('textbox', { name: '本次进展' })
  await note.fill('联调已完成')
  await page.getByRole('button', { name: '发布进展' }).click()
  await expect(page.getByText('结果未确认，请刷新核对后再操作')).toBeVisible()
  await expect(note).toHaveValue('联调已完成')
  expect(writes).toBe(1)
})

test('非负责人可以申请修改并看见待审批状态，不能操作组内任务或文件', async ({ page }) => {
  await prepare(page, 'USER', 6)
  const pending = []
  await page.route('**/api/projects/1/change-requests*', route => ok(route, pending))
  await page.route('**/api/modules/2/change-requests', route => {
    const body = route.request().postDataJSON()
    pending.push({ ...body, id: 901, moduleId: 2, requestedBy: 6, status: 'PENDING' })
    return ok(route, pending[0])
  })
  await page.goto('/projects/1/modules/2')
  await page.getByRole('button', { name: '申请修改分组' }).click()
  const dialog = page.getByRole('dialog', { name: '申请修改分组' })
  await dialog.getByRole('textbox', { name: '分组名称' }).fill('交易管理')
  await dialog.getByRole('button', { name: '提交申请' }).click()
  await expect(page.getByRole('link', { name: '查看我的申请' })).toHaveAttribute('href', '/projects/1/settings?tab=requests&requestId=901')
  await page.reload()
  await expect(page.getByRole('link', { name: '查看我的申请' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '订单与支付' })).toBeVisible()
  await expect(page.getByRole('button', { name: /编辑分组|申请修改分组|上传文件|添加任务|确认交付|写进展/ })).toHaveCount(0)
  expect(pending).toHaveLength(1)
  expect(pending[0]).toMatchObject({ name: '交易管理', ownerId: 4 })
})

test('分组文件使用原归属和分类编码，窄屏显示文件操作，名称里的模块二字保持原样', async ({ page }) => {
  const state = await prepare(page, 'USER', 4)
  await page.setViewportSize({ width: 320, height: 810 })
  const file = { id: 771, projectId: 1, ownerType: 'MODULE', ownerId: 2, title: '模块化设计', category: 'MODULE_DESIGN',
    categoryName: '模块设计文档', originalName: 'test_stack_document_for_design_v3_2026.md', sizeBytes: 225, version: 1,
    uploaderName: '赵工', uploaderId: 4, createdAt: '2026-10-23T08:20:20' }
  await page.route('**/api/attachments/categories', route => ok(route, [
    { ownerType: 'MODULE', group: '模块开发', code: 'MODULE_DESIGN', name: '模块设计文档' }
  ]))
  let payload = ''
  let query
  await page.route('**/api/attachments*', route => {
    const request = route.request()
    if (request.method() === 'POST') {
      payload = request.postDataBuffer().toString()
      state.files.push(file)
      return ok(route, file)
    }
    query = Object.fromEntries(new URL(request.url()).searchParams)
    return ok(route, state.files)
  })
  await page.goto('/projects/1/modules/2')
  await expect(page.locator('.attachment-panel .el-table')).toHaveCount(0)
  await page.getByRole('button', { name: '上传文件' }).click()
  const upload = page.getByRole('dialog', { name: '上传文件' })
  await expect(upload.locator('.el-select')).toContainText('设计文档')
  await expect(upload.locator('.el-select')).not.toContainText('模块设计文档')
  await upload.locator('input[type=file]').setInputFiles({ name: file.originalName, mimeType: 'text/markdown', buffer: Buffer.from('test') })
  await upload.getByRole('button', { name: '上传', exact: true }).click()
  await expect(page.getByRole('button', { name: file.title, exact: true })).toBeVisible()
  expect(query).toEqual({ ownerType: 'MODULE', ownerId: '2' })
  expect(payload).toMatch(/name="ownerType"\r\n\r\nMODULE/)
  expect(payload).toMatch(/name="ownerId"\r\n\r\n2/)
  expect(payload).toMatch(/name="category"\r\n\r\nMODULE_DESIGN/)
  await expect(page.getByRole('button', { name: '下载' })).toBeVisible()
  await expect(page.locator('.compact-files')).not.toContainText('模块设计文档')
  const width = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(width).toBeLessThanOrEqual(0)
})

test('空分组删除需单独确认，待审批时保留分组并显示可处理的原因', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  state.extraModules.push(emptyModule)
  let deletes = 0
  await page.route('**/api/modules/3', route => {
    if (route.request().method() !== 'DELETE') return route.fallback()
    deletes++
    if (deletes === 1) return route.fulfill({ status: 409, json: { code: 4090, msg: '该模块有待审批的变更申请，请先审批或驳回', data: null } })
    state.extraModules.length = 0
    return ok(route, null)
  })
  await page.goto('/projects/1/modules/3')
  const prompt = async () => {
    await page.getByRole('button', { name: '编辑分组' }).click()
    const dialog = page.getByRole('dialog', { name: '编辑分组' })
    await dialog.getByRole('button', { name: '删除分组' }).click()
    const warning = page.locator('.el-message-box')
    await expect(warning).toContainText('组内文件和变更申请')
    await warning.getByRole('button', { name: '删除分组' }).click()
  }
  await prompt()
  await expect(page.getByText('请先处理这个分组的变更申请，再删除分组')).toBeVisible()
  await expect(page.getByRole('heading', { name: emptyModule.name })).toBeVisible()
  await prompt()
  await expect(page).toHaveURL('/projects/1/work-items?group=module')
  await expect(groupedView(page)).toHaveAttribute('aria-pressed','true')
  await expect(moduleGroup(page)).toHaveCount(0)
  expect(deletes).toBe(2)
})

test('审批通知只改系统前缀，点击后直达分组申请', async ({ page }) => {
  await prepare(page, 'USER', 2)
  await page.route('**/api/notifications?*', route => ok(route, { page: 1, size: 20, total: 1, list: [
    { id: 12, type: 'CHANGE_REQUEST_SUBMITTED', title: '模块「模块化设计」变更待审批', link: '/projects/1/settings',
      readAt: '2026-10-23T12:04:25', createdAt: '2026-10-23T09:00:00' }
  ] }))
  await page.route('**/api/projects/1/change-requests*', route => ok(route, []))
  await page.route('**/api/projects/1/users?*', route => ok(route, []))
  await page.goto('/notifications')
  await page.getByText('分组「模块化设计」变更待审批').click()
  await expect(page).toHaveURL('/projects/1/settings?tab=requests')
  await expect(page.getByRole('tab', { name: '分组变更申请' })).toHaveAttribute('aria-selected', 'true')
})

test('首个分组建好即可继续录入，再建分组不更改正在填写的任务', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  const project = { ...state.project(), modules: [], projectWorkItems: [] }
  await page.route('**/api/projects/1/timeline', route => ok(route, project))
  await page.route('**/api/projects/1/modules', route => {
    const group = { ...emptyModule, ...route.request().postDataJSON(), id: 5 + project.modules.length }
    project.modules.push(group)
    return ok(route, group)
  })
  await page.goto('/projects/1/work-items')
  const create = async name => {
    await page.getByRole('button', { name: '新建分组', exact: true }).click()
    const form = page.getByRole('dialog', { name: '新建分组' })
    await form.getByRole('textbox', { name: '分组名称' }).fill(name)
    await form.getByRole('button', { name: '创建分组' }).click()
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible()
  }
  await create('需求整理')
  const entry = page.locator('.quick-create')
  await expect(entry).toContainText('需求整理')
  await quickTitle(page).fill('整理用户反馈')
  await create('界面设计')
  await expect(entry).toContainText('需求整理')
  await expect(quickTitle(page)).toHaveValue('整理用户反馈')
})

test('只在有权分组内显示快速添加和移动入口，切换视图保留筛选', async ({ page }) => {
  const state = await prepare(page, 'USER', 4)
  state.extraModules.push(emptyModule)
  await page.goto('/projects/1/work-items?moduleId=3')
  await expect(moduleGroup(page)).toBeVisible()
  await expect(quickTitle(page)).toBeHidden()
  await expect(page.getByRole('button', { name: '新建任务', exact: true })).toHaveCount(0)
  await groupedView(page).click()
  await expect(moduleGroup(page)).toBeVisible()
  await expect(page.locator('.work-table tbody')).toHaveCount(1)
  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(quickTitle(page)).toBeVisible()
  await expect(page.locator('.quick-create')).toContainText('订单与支付')
  await page.getByRole('link', { name: '订单接口开发' }).click()
  await expect(page.getByRole('heading', { name: '订单接口开发', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '更多操作' }).click()
  await expect(page.getByRole('menuitem', { name: '编辑任务' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: '移动到分组' })).toHaveCount(0)
})

test('任务详情可以移回未分组，原任务和负责人保留', async ({ page }) => {
  const state = await prepare(page, 'USER', 2)
  const project = state.project()
  const node = project.modules[0].nodes[0]
  let body
  await page.route('**/api/projects/1/timeline', route => ok(route, project))
  await page.route('**/api/nodes/106', route => ok(route, node))
  await page.route('**/api/nodes/106/move', route => {
    body = route.request().postDataJSON()
    project.modules[0].nodes = []
    Object.assign(node, { moduleId: null, moduleName: null, moduleOwnerId: null })
    project.projectWorkItems.push(node)
    return ok(route, node)
  })
  await page.goto('/nodes/106')
  await expect(page.locator('.module-field')).toContainText('分组')
  await page.getByRole('button', { name: '更多操作' }).click()
  await page.getByRole('menuitem', { name: '移动到分组' }).click()
  const dialog = page.getByRole('dialog', { name: '移动到分组' })
  await dialog.locator('.el-select').click()
  await page.getByRole('option', { name: '未分组' }).click()
  await dialog.getByRole('textbox', { name: '原因' }).fill('改为全项目使用')
  await dialog.getByRole('button', { name: '确认', exact: true }).click()
  await expect(dialog).toBeHidden()
  expect(body).toEqual({ moduleId: null, expectedModuleId: 2, reason: '改为全项目使用' })
  await expect(page.locator('.module-field')).toHaveCount(0)
  await expect(page).toHaveURL('/nodes/106')
  await expect(page.locator('.plan-fields')).toContainText('赵工')
})
