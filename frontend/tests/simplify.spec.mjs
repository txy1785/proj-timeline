import { test, expect } from '@playwright/test'
import { prepare } from './helpers/task-fixture.mjs'

const reply = (route, data) => route.fulfill({ json: { code: 0, msg: 'ok', data } })
const row = page => page.locator('.node-row').filter({hasText:'订单接口开发'})
const button = (page,name) => page.getByRole('button',{name,exact:true})
const day = (page,date) => page.locator('.el-date-table:visible td.available').filter({has:page.getByText(date,{exact:true})}).first()

async function setup(page, role='USER', id=2, archived=false) {
  const state = await prepare(page, role, id, {archived})
  const project = state.project()
  const task = project.modules[0].nodes[0]
  Object.assign(project.projectWorkItems[0],{planEnd:null})
  project.projectWorkItems.push({...project.projectWorkItems[0],id:108,name:'支付验收',planEnd:'2026-10-27'})
  const puts = [], notes = []
  await page.route('**/api/projects/1/timeline',route=>reply(route,project))
  await page.route('**/api/nodes/106',route=>{
    if (route.request().method()==='PUT') {
      const body=route.request().postDataJSON()
      puts.push(body)
      Object.assign(task,body)
      task.flags.overdue=!!task.planEnd && task.planEnd<'2026-10-27'
    }
    return reply(route,task)
  })
  await page.route('**/api/nodes/106/notes',route=>{
    if (route.request().method()==='GET') return reply(route,[])
    const body=route.request().postDataJSON()
    notes.push(body)
    Object.assign(task,{latestNote:body.content,latestNoteBy:'李经理',latestNoteAt:'2026-10-27T11:30:00'})
    if(body.block){task.flags.blocked=true;task.blockedReason=body.content}
    return reply(route,{id:300,...body})
  })
  return { puts, notes, task }
}

test('概览直达任务，风险数字独立切换，从详情回来恢复搜索，重新进延期不带老条件',async({page})=>{
  await setup(page)
  await page.goto('/projects/1/overview')
  await expect(page.locator('.task-title')).toHaveText(['订单接口开发','支付验收','原功能工作项'])
  await button(page,'待排期 1').click()
  await expect(page.locator('.task-title')).toHaveText(['原功能工作项'])
  await button(page,'延期 1').click()
  await expect(page.locator('.task-title')).toHaveText(['订单接口开发'])
  await button(page,'未交付 3').click()
  await button(page,'筛选').click()
  const search=page.getByRole('textbox',{name:'搜索任务'})
  await search.fill('订单')
  await row(page).locator('.task-title').click()
  await expect(page).toHaveURL('/nodes/106')
  await page.goBack()
  await expect(search).toHaveValue('订单')
  await page.goto('/projects/1/work-items?risk=overdue')
  await expect(page.locator('.task-title')).toHaveText(['订单接口开发'])
  await expect(search).toHaveCount(0)
  await button(page,'今天到期 1').click()
  await expect(page.locator('.task-title')).toHaveText(['支付验收'])
})

test('清单和时间线均可两次点击改期，换人仅提交负责人',async({page})=>{
  const {puts}=await setup(page)
  await page.goto('/projects/1/work-items')
  await row(page).locator('.date-cell input').click()
  await day(page,'29').click()
  await expect(row(page).locator('.date-cell input')).toHaveValue('2026-10-29')
  await row(page).locator('.owner-cell .el-select').click()
  await page.getByRole('option',{name:'钱工'}).click()
  await expect(row(page).locator('.owner-cell')).toContainText('钱工')
  await page.goto('/projects/1/timeline')
  await page.locator('.schedule-work-item').filter({hasText:'订单接口开发'}).locator('.date-bar').click()
  await day(page,'30').click()
  await expect.poll(()=>puts).toEqual([
    {expectedStatus:'IN_PROGRESS',planEnd:'2026-10-29'},
    {expectedStatus:'IN_PROGRESS',ownerId:6},
    {expectedStatus:'IN_PROGRESS',planEnd:'2026-10-30'}
  ])
  await expect(page).toHaveURL('/projects/1/timeline')
})

test('进展和受阻只发一次，列表展示最新一句，手机可直接操作',async({page})=>{
  await page.setViewportSize({width:320,height:820})
  const {notes}=await setup(page)
  await page.goto('/projects/1/overview')
  const task=row(page)
  await button(task,'写进展').click()
  const content='支付回调已接通，还缺测试账号'
  await page.getByRole('textbox',{name:'本次进展'}).fill(content)
  await page.locator('.quick-progress:visible').getByText('同时标记受阻').click()
  await button(page,'发布并报受阻').click()
  await expect(task.locator('.latest-note')).toContainText(content)
  await expect(button(task,'解除受阻')).toBeVisible()
  await expect(button(page,'受阻 1')).toBeVisible()
  expect(notes).toEqual([{content,block:true,expectedStatus:'IN_PROGRESS'}])
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await expect(task.locator('.latest-note')).toHaveAttribute('href','/nodes/106?tab=records')
})

test('新任务可一次填好负责人和日期，筛选范围外的结果提供直达链接',async({page})=>{
  await setup(page)
  const posts=[]
  await page.route('**/api/projects/1/nodes',route=>{
    posts.push(route.request().postDataJSON())
    return reply(route,{id:209,...posts[0]})
  })
  await page.goto('/projects/1/work-items?risk=overdue')
  const quick=page.locator('.quick-create')
  await quick.locator('.quick-title input').fill('复核差异')
  await quick.locator('.el-select').last().click()
  await page.getByRole('option',{name:'钱工'}).click()
  await quick.locator('.el-date-editor input').fill('2026-10-30')
  await quick.locator('.el-date-editor input').press('Enter')
  await button(quick,'添加任务').click()
  await expect(page.getByRole('link',{name:/查看刚添加/})).toHaveAttribute('href','/nodes/209')
  expect(posts).toEqual([{name:'复核差异',ownerId:6,moduleId:null,planEnd:'2026-10-30'}])
})

test('在原任务一次补记交付，保留实际开始未知',async({page})=>{
  const {task}=await setup(page)
  const posts=[]
  task.status='NOT_STARTED'
  await page.route('**/api/nodes/106/record-delivery',route=>{
    posts.push(route.request().postDataJSON())
    task.status='DONE'
    return reply(route,task)
  })
  await page.goto('/nodes/106')
  await button(page,'补记交付').click()
  const dialog=page.getByRole('dialog',{name:'补记交付'})
  const end=dialog.locator('.el-form-item').filter({hasText:'实际完成日期'}).locator('input')
  await end.fill('2026-10-26')
  await end.press('Enter')
  await dialog.locator('textarea').fill('昨日完成验收')
  await button(dialog,'补记交付').click()
  await expect(dialog).toBeHidden()
  expect(posts).toEqual([{actualStart:null,actualEnd:'2026-10-26',expectedStatus:'NOT_STARTED',reason:'昨日完成验收'}])
})

for (const [role,id,archived] of [['VIEWER',6,false],['USER',6,false],['USER',2,true]]) {
  test('不显示越权操作 '+role+' / 归档 '+archived,async({page})=>{
    await setup(page,role,id,archived)
    await page.goto('/projects/1/overview')
    await expect(row(page)).toBeVisible()
    await expect(page.locator('.quick-create,.task-actions,.task-plan')).toHaveCount(0)
    await expect(row(page)).toContainText('赵工')
    await expect(row(page)).toContainText('2026-10-26')
  })
}

test('我的任务与清单共享进展草稿，返回个人页保留筛选', async({page})=>{
  const { task, notes }=await setup(page,'USER',4)
  await page.route('**/api/workspace/**',route=>{
    if (route.request().url().includes('/management')) return reply(route,{nodes:[],requests:[],nodeTotal:0,requestTotal:0})
    return reply(route,{list:[{...task,projectName:'商城系统开发'}],total:1,page:1,size:20,businessDate:'2026-10-27',counts:{open:1,doing:1,overdue:1}})
  })
  await page.route('**/api/projects?**',route=>reply(route,{list:[],total:0,page:1,size:100}))
  await page.goto('/projects/1/work-items')
  await button(row(page),'写进展').click()
  const content='退款接口联调完成'
  await page.getByRole('textbox',{name:'本次进展'}).fill(content)
  await page.goto('/work')
  const mine=page.locator('.personal-delivery-row')
  await button(mine,'继续写').click()
  await expect(page.getByRole('textbox',{name:'本次进展'})).toHaveValue(content)
  await button(page,'发布进展').click()
  await expect(mine.locator('.latest-note')).toContainText(content)
  expect(notes).toEqual([{content}])
  await button(page,'筛选').click()
  const search=page.getByRole('textbox',{name:'搜索我的工作'})
  await search.fill('订单')
  await search.press('Enter')
  await mine.locator('.task-name-link').click()
  await expect(page).toHaveURL('/nodes/106')
  await page.goBack()
  await expect(search).toHaveValue('订单')
  await expect(button(mine,'写进展')).toBeVisible()
})
