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
    if(body.asOverdueReason)task.overdueReason=body.content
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
  await page.goto('/projects/1/timeline?view=chart')
  await page.locator('.schedule-work-item').filter({hasText:'订单接口开发'}).locator('.date-bar').click()
  await day(page,'30').click()
  await expect.poll(()=>puts).toEqual([
    {expectedStatus:'IN_PROGRESS',planEnd:'2026-10-29'},
    {expectedStatus:'IN_PROGRESS',ownerId:6},
    {expectedStatus:'IN_PROGRESS',planEnd:'2026-10-30'}
  ])
  await expect(page).toHaveURL('/projects/1/timeline?view=chart')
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
  await button(page,'更多操作').click()
  await page.getByRole('menuitem',{name:'补记交付'}).click()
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

test('指定或清空负责人后选模块，均保留手动选择',async({page})=>{
  await setup(page)
  const posts=[]
  await page.route('**/api/projects/1/nodes',route=>{
    posts.push(route.request().postDataJSON())
    return reply(route,{id:210+posts.length,...posts.at(-1)})
  })
  await page.goto('/projects/1/work-items')
  const quick=page.locator('.quick-create')
  const target=quick.locator('.el-select').first(), owner=quick.locator('.el-select').last()
  const title=quick.locator('.quick-title input')
  await owner.click()
  await page.getByRole('option',{name:'钱工'}).click()
  await target.click()
  await page.getByRole('option',{name:'订单与支付'}).click()
  await expect(owner).toContainText('钱工')
  await title.fill('退款验收')
  await title.press('Enter')
  await expect(title).toHaveValue('')
  await owner.hover()
  await owner.locator('.el-select__clear').click()
  await target.click()
  await page.getByRole('option',{name:'项目任务'}).click()
  await expect(owner).toContainText('未分配')
  await title.fill('差异核对')
  await title.press('Enter')
  await expect.poll(()=>posts).toEqual([{name:'退款验收',ownerId:6,moduleId:2},{name:'差异核对',ownerId:null,moduleId:null}])
})

test('无开始日保留截止标记，未排期仍显示受阻，详情直接调整计划',async({page})=>{
  const {task,puts}=await setup(page)
  task.planStart=null
  task.flags.blocked=true
  await page.goto('/projects/1/timeline?view=chart')
  const line=page.locator('.schedule-work-item').filter({hasText:task.name})
  await expect(line.locator('.schedule-fixed')).toContainText('延期 1 天')
  await expect(line.locator('.schedule-fixed')).toContainText('受阻')
  await line.locator('.deadline-marker').click()
  await day(page,'29').click()
  await expect.poll(()=>puts).toEqual([{expectedStatus:'IN_PROGRESS',planEnd:'2026-10-29'}])
  await expect(line.locator('.deadline-marker')).toContainText('10/29')
  task.planEnd=null
  await page.reload()
  const waiting=page.locator('.waiting-row').filter({hasText:task.name})
  await expect(waiting).toContainText('受阻')
  await expect(line).toHaveCount(0)
  await waiting.locator('.name').click()
  await button(page,'调整计划').click()
  await expect(page.getByRole('dialog',{name:'编辑任务'}).getByText('计划开始日期',{exact:true})).toBeVisible()
})

test('模块页项目任务全交付时直达全部未取消项目任务',async({page})=>{
  const state=await prepare(page,'USER',2)
  const project=state.project()
  project.projectWorkItems[0].status='DONE'
  await page.route('**/api/projects/1/timeline',route=>reply(route,project))
  await page.goto('/projects/1/modules')
  await page.getByRole('link',{name:/查看项目任务/}).click()
  await expect(page.locator('.task-title')).toHaveText(['原功能工作项'])
  await expect(page.locator('.task-content')).toContainText('已交付')
})

test('详情首屏直接写进展，按业务日算延期，一次提交延期说明与受阻',async({page})=>{
  const {task,notes}=await setup(page)
  task.overdueReason=null
  await page.goto('/nodes/106')
  const editor=page.getByRole('textbox',{name:'进展内容'})
  await expect(editor).toBeVisible()
  await expect(page.locator('.node-page-head button:visible')).toHaveCount(4)
  await expect(page.locator('.node-page .el-tabs')).toHaveCount(0)
  await button(page,'延期 1 天').click()
  await expect(editor).toBeFocused()
  await editor.fill('缺测试环境，明天跟进')
  await page.getByText('同时标记受阻',{exact:true}).click()
  await editor.press('Control+Enter')
  await expect(button(page,'解除受阻')).toBeVisible()
  expect(notes).toEqual([{content:'缺测试环境，明天跟进',title:'进展记录-2026-10-27-1.md',
    block:true,asOverdueReason:true,expectedStatus:'IN_PROGRESS',expectedPlanEnd:'2026-10-26'}])
  await expect(editor).toHaveText('')
  await expect(page.getByRole('checkbox',{name:'同时标记受阻'})).toHaveCount(0)
})

test('实际改期导致说明冲突，保留草稿且不把旧说明应用到新日期',async({page})=>{
  const { task }=await setup(page)
  let attempts=0
  await page.route('**/api/nodes/106/notes',route=>{
    if(route.request().method()==='GET')return reply(route,[])
    attempts++
    task.planEnd='2026-10-30'
    task.flags.overdue=false
    return route.fulfill({status:409,json:{code:4090,msg:'截止日已变化',data:null}})
  })
  await page.goto('/nodes/106')
  const editor=page.getByRole('textbox',{name:'进展内容'})
  await editor.fill('等待接口')
  await page.getByText('同时更新延期说明').click()
  await button(page,'发布并说明延期').click()
  await expect(page.locator('.plan-fields .el-date-editor input')).toHaveValue('2026-10-30')
  await expect(editor).toContainText('等待接口')
  await expect(button(page,'发布进展')).toBeEnabled()
  await expect(page.getByText('同时更新延期说明')).toHaveCount(0)
  expect(attempts).toBe(1)
})

test('未开工短任务直接交付，只有一次状态请求，保留交付确认与撤销',async({page})=>{
  const {task}=await setup(page)
  task.status='NOT_STARTED'
  const statuses=[]
  await page.route('**/api/nodes/106/status',route=>{
    statuses.push(route.request().postDataJSON())
    task.status='DONE'
    task.actualEnd='2026-10-27'
    return reply(route,task)
  })
  await page.goto('/nodes/106')
  await expect(button(page,'开始工作')).toBeVisible()
  await button(page,'更多操作').click()
  await page.getByRole('menuitem',{name:'今天已完成'}).click()
  const dialog=page.getByRole('dialog',{name:'确认交付'})
  await expect(dialog).toContainText('未登记的开工日会留空')
  await expect(dialog).toContainText('1 个未解决')
  expect(statuses).toEqual([])
  await button(dialog,'确认已交付').click()
  await expect(button(page,'撤销交付')).toBeVisible()
  await expect(page.locator('.plan-fields')).toContainText('2026-10-27')
  await expect(page.locator('.plan-fields')).not.toContainText('实际开始')
  expect(statuses).toEqual([{status:'DONE',expectedStatus:'NOT_STARTED'}])
})

test('清单草稿可在详情继续，打开和关闭资料不丢失正文，发布后清除原草稿',async({page})=>{
  const {notes}=await setup(page)
  await page.goto('/projects/1/work-items')
  await button(row(page),'写进展').click()
  await page.getByRole('textbox',{name:'本次进展'}).fill('清单草稿')
  await page.goto('/nodes/106')
  const editor=page.getByRole('textbox',{name:'进展内容'})
  await expect(editor).toHaveText('清单草稿')
  await editor.fill('补充联调结果')
  await button(page,'交付资料').click()
  await expect(page.getByRole('dialog',{name:'交付资料'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog',{name:'交付资料'})).toHaveCount(0)
  await expect(editor).toHaveText('补充联调结果')
  await button(page,'发布进展').click()
  await expect(editor).toHaveText('')
  await button(page,'返回列表').click()
  await expect(button(row(page),'写进展')).toBeVisible()
  expect(notes).toHaveLength(1)
})

test('详情页直接改派改期，手机、平板无页面横向溢出和多余导航',async({page})=>{
  const { puts }=await setup(page)
  await page.goto('/nodes/106?tab=activity')
  const fields=page.locator('.plan-fields')
  await fields.locator('.el-select').click()
  await page.getByRole('option',{name:'钱工'}).click()
  await expect(fields).toContainText('钱工')
  await fields.locator('.el-date-editor input').click()
  await day(page,'30').click()
  await expect(fields.locator('.el-date-editor input')).toHaveValue('2026-10-30')
  expect(puts).toEqual([{ownerId:6,expectedStatus:'IN_PROGRESS'},{planEnd:'2026-10-30',expectedStatus:'IN_PROGRESS'}])
  for(const width of [320,390,780]){
    await page.setViewportSize({width,height:844})
    await expect(button(page,'打开菜单')).toBeVisible()
    await expect(page.locator('.sidebar')).toBeHidden()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await expect(button(page,'发布进展')).toBeInViewport()
  }
})

test('详情无授权时可看进展、交付和问题，不能操作任务或填写风险',async({page})=>{
  await setup(page,'VIEWER',6)
  await page.goto('/nodes/106?tab=materials')
  await expect(page.getByRole('dialog',{name:'交付资料'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.node-page .task-plan,.task-commands,.note-composer,.progress-flags')).toHaveCount(0)
  await expect(page.locator('.plan-fields')).toContainText('赵工')
  await page.goto('/nodes/106?tab=bugs')
  await expect(page.getByRole('dialog',{name:'问题与修复'})).toBeVisible()
  await expect(button(page,'报告 Bug')).toHaveCount(0)
})

test('直接从旧看板链接进入的历史任务可切换筛选并关闭',async({page})=>{
  await setup(page)
  await page.goto('/nodes/106/kanban')
  const panel=page.getByRole('dialog',{name:'历史任务'})
  await expect(panel.getByRole('button',{name:'接口说明',exact:true})).toBeVisible()
  await panel.locator('.status-filter').click()
  await page.getByRole('option',{name:'未完成任务'}).click()
  await expect(page).toHaveURL(/\/nodes\/106\/kanban\?.*status=OPEN/)
  await expect(panel.getByRole('button',{name:'接口联调',exact:true})).toBeVisible()
  await expect(panel.getByRole('button',{name:'接口说明',exact:true})).toHaveCount(0)
  await page.reload()
  await expect(panel.getByRole('button',{name:'接口联调',exact:true})).toBeVisible()
  await expect(panel.getByRole('button',{name:'接口说明',exact:true})).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/nodes/106')
  await expect(panel).toBeHidden()
})

test('刷新失败重试后发布详情的新内容，不再恢复已提交的旧清单草稿',async({page})=>{
  const {task,notes}=await setup(page)
  task.status='NOT_STARTED'
  await page.goto('/projects/1/work-items')
  await button(row(page),'写进展').click()
  await page.getByRole('textbox',{name:'本次进展'}).fill('旧草稿')
  await page.goto('/nodes/106')
  const editor=page.getByRole('textbox',{name:'进展内容'})
  await expect(editor).toHaveText('旧草稿')
  await editor.fill('修订后的进展')
  await page.route('**/api/nodes/106/status',route=>{
    task.status='IN_PROGRESS'
    return reply(route,task)
  })
  await page.route('**/api/nodes/106',route=>route.fulfill({status:500,json:{code:5000,msg:'刷新失败'}}),{times:1})
  await button(page,'开始工作').click()
  await button(page,'重新加载').click()
  await expect(editor).toHaveText('修订后的进展')
  await button(page,'发布进展').click()
  await expect(editor).toHaveText('')
  await button(page,'返回列表').click()
  await expect(button(row(page),'写进展')).toBeVisible()
  expect(notes.map(n=>n.content)).toEqual(['修订后的进展'])
})

test('负责人停用后可改派，未改派时不提供开工和直接交付',async({page})=>{
  const {task}=await setup(page)
  task.status='NOT_STARTED'
  await page.route('**/api/projects/1/members',route=>reply(route,[
    {id:2,name:'李经理',globalRole:'USER',projectRole:'PM',active:true},
    {id:4,name:'赵工',globalRole:'USER',projectRole:'MEMBER',active:false}
  ]))
  await page.goto('/nodes/106')
  await expect(page.getByText('负责人不可用，请改派')).toBeVisible()
  await expect(button(page,'开始工作')).toHaveCount(0)
  await button(page,'更多操作').click()
  await expect(page.getByRole('menuitem',{name:'编辑任务'})).toBeVisible()
  await expect(page.getByRole('menuitem',{name:'今天已完成'})).toHaveCount(0)
  await button(page,'更多操作').click()
  const owner=page.locator('.plan-fields .el-select')
  await expect(owner).toContainText('赵工')
  await owner.click()
  await expect(page.getByRole('option',{name:'赵工'})).toBeDisabled()
  await page.getByRole('option',{name:'李经理'}).click()
  await expect(button(page,'开始工作')).toBeVisible()
})
