import { test, expect } from '@playwright/test'
import { prepare } from './helpers/task-fixture.mjs'

const reply = (route,data) => route.fulfill({json:{code:0,msg:'ok',data}})
const button = (page,name) => page.getByRole('button',{name,exact:true})
async function fit(page,width) {
  await page.setViewportSize({width,height:844})
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
}
async function sample(page,role='USER',id=2,archived=false) {
  const state = await prepare(page,role,id,{archived})
  const project=state.project()
  const task=project.modules[0].nodes[0]
  task.planStart=task.planEnd
  const other=project.projectWorkItems[0]
  other.planStart=other.planEnd=task.planEnd
  other.flags.overdue=true
  const puts=[]
  await page.route('**/api/projects/1/timeline',route=>reply(route,project))
  await page.route('**/api/nodes/106',route=>{
    if(route.request().method()==='PUT') {
      const body=route.request().postDataJSON()
      puts.push(body)
      Object.assign(task,body)
      task.flags.overdue=!!task.planEnd && task.planEnd<'2026-10-27'
    }
    return reply(route,task)
  })
  return {project,task,other,puts}
}

test('日期只写一次，点改期再选一天即归到新日期，原组仍显示延期',async({page})=>{
  const {puts}=await sample(page)
  await page.goto('/projects/1/timeline')
  await expect(page.locator('.date-group')).toHaveCount(1)
  await expect(page.getByText('延期 1 天')).toHaveCount(1)
  await expect(page.locator('.agenda-task')).toHaveCount(2)
  await expect(page.locator('.axis')).toContainText('周一')
  await button(page,'订单接口开发改期').click()
  await page.locator('.el-date-table:visible td.available').filter({has:page.getByText('29',{exact:true})}).first().click()
  await expect(page.locator('.date-group')).toHaveCount(2)
  expect(puts).toEqual([{expectedStatus:'IN_PROGRESS',planEnd:'2026-10-29'}])
  await expect(page.locator('.date-group').last()).toContainText('10月29日')
  await expect(page.locator('.date-group').last()).not.toContainText('延期')
  await button(page,'延期 1').click()
  await expect(page.locator('.agenda-task')).toHaveCount(1)
  await expect(page.locator('.agenda-task')).toContainText('原功能工作项')
})

test('目标、无截止日和已交付任务按实际日期信息显示，筛选无重复',async({page})=>{
  const {project,other}=await sample(page)
  other.planEnd=null
  other.flags={blocked:true,overdue:false,near:false}
  project.stageTargets.push({id:100,name:'第一次演示',targetDate:'2026-10-27',progress:15})
  project.projectWorkItems.push({...other,id:109,status:'DONE',name:'已交付的任务',actualEnd:'2026-10-24'})
  await page.goto('/projects/1/timeline')
  await expect(page.locator('.axis h2')).toHaveText(['10月26日','10月27日','未设截止日'])
  await expect(page.locator('.day-goal')).toContainText('第一次演示')
  await expect(page.locator('.day-goal')).toHaveAttribute('href','/projects/1/settings?tab=targets')
  await expect(page.locator('.date-group').last()).toContainText('2026-10-24 交付')
  await button(page,'待排期 1').click()
  await expect(page.locator('.agenda-task')).toHaveCount(1)
  await expect(page.locator('.agenda-task')).toContainText('受阻')
  await expect(button(page,'原功能工作项定截止日')).toBeVisible()
  await button(page,'已交付 1').click()
  await expect(page.locator('.agenda-task')).not.toContainText('受阻')
  await expect(page.locator('.reschedule')).toHaveCount(0)
})

test('单日排期有完整的星期和日期，宽屏填满，手机默认聚焦有任务的列',async({page})=>{
  await sample(page)
  await page.goto('/projects/1/timeline')
  for(const width of [320,390,780,1366]) {
    await fit(page,width)
    await expect(button(page,'订单接口开发改期')).toBeInViewport()
  }
  await button(page,'排期图').click()
  await expect(page.locator('.schedule-period')).toHaveCount(7)
  await expect(page.locator('.schedule-period').first()).toHaveText('周一10/26')
  await expect(page.locator('.schedule-goals')).toHaveCount(0)
  await expect(page.locator('.date-bar span')).toHaveText(['10/26','10/26'])
  await expect.poll(()=>page.locator('.schedule-scroll').evaluate(el=>Math.abs(el.clientWidth-el.firstElementChild.offsetWidth))).toBeLessThanOrEqual(1)
  for(const width of [390,320]) {
    await fit(page,width)
    await expect(page.locator('.date-bar').first()).toBeInViewport()
    expect(await page.locator('.date-bar').first().evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
  }
})

const common = {projectId:1,category:'DOC',categoryName:'需求文档',version:1,createdAt:'2026-10-26T12:30:00',sizeBytes:200,uploaderName:'李经理',uploaderId:2}
async function library(page,role='USER',id=2,archived=false) {
  await prepare(page,role,id,{archived})
  const rows=[
    {...common,id:1,ownerType:'PROJECT',ownerId:1,title:'验收方案',originalName:'验收方案.md',version:2},
    {...common,id:2,ownerType:'MODULE',ownerId:2,ownerName:'订单与支付',title:'需求讨论',originalName:'需求讨论.zip'},
    {...common,id:3,ownerType:'NODE',ownerId:106,ownerName:'订单接口开发',title:'联调计划',originalName:'联调计划.md'},
    {...common,id:4,ownerType:'TASK',ownerId:11,nodeId:106,ownerName:'库存扣减',title:'错误复现',category:'BUG',categoryName:'截图',originalName:'case.png'}
  ]
  await page.route('**/api/projects/1/attachments',route=>reply(route,rows))
  await page.route('**/api/attachments/categories',route=>reply(route,[{ownerType:'PROJECT',group:'需求',code:'DOC',name:'需求文档'}]))
  await page.route('**/api/attachments/1/content',route=>route.fulfill({body:'readme',contentType:'text/plain'}))
  return rows
}

test('资料只展示一个列表，可按真实来源检索，任务附件保留来源链接',async({page})=>{
  await library(page)
  await page.goto('/projects/1/docs')
  const rows=page.locator('.file-list li')
  await expect(rows).toHaveCount(4)
  await expect(page.getByRole('tab')).toHaveCount(0)
  await expect(rows.nth(0)).toContainText('项目共享')
  await expect(rows.nth(0)).toContainText('v2')
  await expect(rows.nth(1).getByRole('link')).toHaveAttribute('href','/projects/1/modules/2')
  await expect(rows.nth(2).getByRole('link')).toHaveAttribute('href','/nodes/106')
  await expect(rows.nth(3).getByRole('link')).toHaveAttribute('href','/nodes/106/tasks/11')
  await expect(button(page,'编辑')).toHaveCount(1)
  await expect(button(page,'删除')).toHaveCount(1)
  await page.getByRole('textbox',{name:'搜索资料'}).fill('订单接口')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('联调计划')
  await page.locator('.file-filters .el-select').first().click()
  await page.getByRole('option',{name:'项目共享'}).click()
  await button(page,'清除筛选').click()
  await expect(rows).toHaveCount(4)
  await fit(page,320)
  await expect(rows.first().getByRole('button',{name:'预览'})).toBeInViewport()
})

test('资料为空时不出现空表和筛选，上传自动回显，删除需确认',async({page})=>{
  const rows=await library(page)
  rows.length=0
  let uploadBody='', deletes=0
  await page.route('**/api/attachments',route=>{
    uploadBody=route.request().postDataBuffer().toString()
    const file={...common,id:15,ownerType:'PROJECT',ownerId:1,title:'brief',originalName:'brief.txt'}
    rows.push(file)
    return reply(route,file)
  })
  await page.route('**/api/attachments/15',route=>{
    if(route.request().method()==='DELETE'){deletes++;rows.length=0}
    return reply(route,null)
  })
  await page.goto('/projects/1/docs')
  await expect(page.getByText('还没有资料')).toBeVisible()
  await expect(page.locator('.file-filters,table')).toHaveCount(0)
  await button(page,'上传文件').click()
  const dialog=page.getByRole('dialog',{name:'上传文件'})
  await dialog.locator('input[type=file]').setInputFiles({name:'brief.txt',mimeType:'text/plain',buffer:Buffer.from('local')})
  await button(dialog,'上传').click()
  await expect(page.locator('.file-list')).toContainText('brief')
  expect(uploadBody).toMatch(/name="ownerType"\s+PROJECT/)
  expect(uploadBody).toMatch(/name="ownerId"\s+1/)
  await button(page,'删除').click()
  const confirm=page.locator('.el-message-box')
  await expect(confirm).toContainText('确定删除')
  expect(deletes).toBe(0)
  await confirm.locator('.el-button--primary').click()
  await expect(page.getByText('还没有资料')).toBeVisible()
  expect(deletes).toBe(1)
})

for(const [role,id,archived] of [['VIEWER',6,false],['USER',2,true]]) {
  test('只读项目保留时间线和资料入口，隐藏写入操作 '+role,async({page})=>{
    await library(page,role,id,archived)
    await page.goto('/projects/1/docs')
    await expect(page.locator('.file-list li')).toHaveCount(4)
    await expect(page.locator('.doc-actions')).toHaveCount(0)
    await expect(button(page,'删除')).toHaveCount(0)
    await expect(button(page,'编辑')).toHaveCount(0)
    await page.getByRole('navigation',{name:'当前项目'}).getByRole('link',{name:'时间线'}).click()
    await expect(page.locator('.agenda-task')).toHaveCount(2)
    await expect(page.locator('.reschedule')).toHaveCount(0)
    await expect(button(page,'新建任务')).toHaveCount(0)
  })
}

test('项目导航直接进入每周进展与设置，模块入口和分组操作在一起',async({page})=>{
  await prepare(page,'USER',2)
  await page.goto('/projects/1/work-items')
  const tabs=page.getByRole('navigation',{name:'当前项目'})
  await expect(tabs.getByRole('link')).toHaveText(['任务清单','时间线','资料','每周进展','成员与设置'])
  await expect(button(tabs,'更多')).toHaveCount(0)
  await button(page,'按模块分组').click()
  await page.getByRole('link',{name:'管理分组',exact:true}).click()
  await expect(page.getByRole('heading',{name:'任务分组',exact:true})).toBeVisible()
  await fit(page,320)
  await tabs.getByRole('link',{name:'成员与设置'}).click()
  await expect(page.getByRole('tab',{name:'项目成员'})).toBeVisible()
  await tabs.getByRole('link',{name:'每周进展'}).click()
  await expect(page).toHaveURL(/\/projects\/1\/reports/)
  await expect(tabs.getByRole('link',{name:'每周进展'})).toHaveAttribute('aria-current','page')
})

test('改期保存期间保留当前行且不能切换视图，返回后两个视图日期一致',async({page})=>{
  const {task}=await sample(page)
  let release
  let gate
  const waitForSave=()=>{ gate=new Promise(resolve=>{release=resolve}) }
  await page.route('**/api/nodes/106',async route=>{
    const body=route.request().postDataJSON()
    await gate
    Object.assign(task,body)
    task.flags.overdue=false
    await reply(route,task)
  })
  await page.goto('/projects/1/timeline')
  const change=button(page,'订单接口开发改期')
  const chart=button(page,'排期图')
  const days=button(page,'按截止日')
  const selectDay=async day=>page.locator('.el-date-table:visible td.available').filter({has:page.getByText(day,{exact:true})}).first().click()
  await change.click()
  await expect(page.locator('.el-date-table:visible')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(change).toBeVisible()
  waitForSave()
  await change.click()
  await selectDay('28')
  await expect(chart).toBeDisabled()
  await expect(button(page,'延期 2')).toBeDisabled()
  release()
  await expect(page.locator('.axis h2').last()).toHaveText('10月28日')
  await chart.click()
  const row=page.locator('.schedule-work-item').filter({hasText:'订单接口开发'})
  await expect(row.locator('.date-bar')).toContainText('10/28')
  waitForSave()
  await row.locator('.date-bar').click()
  await selectDay('29')
  await expect(days).toBeDisabled()
  release()
  await expect(row.locator('.date-bar')).toContainText('10/29')
  await days.click()
  await expect(page.locator('.axis h2').last()).toHaveText('10月29日')
})

test('历史周报不把当时没统计的进展报成零，空数组显示真实零项',async({page})=>{
  await prepare(page,'VIEWER',6)
  const report={id:80,weekStart:'2026-10-19',weekEnd:'2026-10-25',projectId:1,status:'PUBLISHED',note:'已发布',content:{completedNodes:[],exceptionNodes:[],nextWeekDueNodes:[]}}
  await page.route('**/api/projects/1/reports**',route=>reply(route,route.request().url().endsWith('/history')?[report]:report))
  await page.goto('/projects/1/reports?week=2026-10-19')
  const summary=page.locator('.week-summary')
  await expect(summary).toBeVisible()
  await expect(summary).not.toContainText('有进展')
  report.content.progressNotes=[]
  await page.reload()
  await expect(summary).toContainText('有进展 0')
  await expect(button(page,'发布周报')).toHaveCount(0)
})

test('排期图分开待排任务、实际交付和原计划，缺日期不补造时间条',async({page})=>{
  const {project,task,other}=await sample(page)
  for (const item of [task,other]) Object.assign(item,{planStart:null,planEnd:null,flags:{blocked:false,overdue:false,near:false}})
  project.projectWorkItems.push({...other,id:108,name:'未开始的任务',status:'NOT_STARTED'})
  for(let i=0;i<11;i++) {
    project.projectWorkItems.push({...other,id:200+i,name:'历史交付 '+i,status:'DONE',
      planStart:i<6?'2026-09-28':null,planEnd:i<6?'2026-09-30':null,
      actualEnd:i===0?'2026-10-03':i<9?'2026-10-05':'2026-10-06',
      flags:{blocked:true,overdue:true,near:false}})
  }
  await page.goto('/projects/1/timeline?view=chart')
  await expect(page.locator('.chart-progress')).toContainText('已交付 11 / 14')
  await expect(page.locator('.waiting-row')).toHaveCount(3)
  await expect(page.locator('.schedule-grid')).toHaveCount(0)
  await expect(page.locator('.delivery-day summary strong')).toHaveText(['1 项','8 项','2 项'])
  await expect(page.locator('.delivery-day time')).toHaveText(['2026-10-03','2026-10-05','2026-10-06'])
  const day=page.locator('.delivery-day').nth(1)
  await day.locator('summary').click()
  await expect(day.getByRole('link')).toHaveCount(8)
  await expect(day.getByRole('link',{name:'历史交付 8'})).toHaveAttribute('href','/nodes/208')
  await expect(day).not.toContainText('受阻')
  await button(page,'查看原排期').click()
  await expect(page.locator('.history .date-bar')).toHaveCount(6)
  await expect(page.locator('.history .missing-plan')).toContainText('5 项')
  await expect(page.locator('.history .change-date')).toHaveCount(0)
  await expect(page.locator('.history')).not.toContainText('历史交付 8')
  await button(page,'返回实际交付').click()
  for(const width of [320,390,780,1366]) await fit(page,width)
})

test('待排期直接定截止日，同步移到排期图，只有截止日时不画工期',async({page})=>{
  const {project,task,puts}=await sample(page)
  task.planStart=null
  task.planEnd=null
  task.flags={blocked:true,overdue:false,near:false}
  project.projectWorkItems=[]
  await page.goto('/projects/1/timeline?view=chart')
  await expect(page.locator('.waiting-row')).toContainText('受阻')
  await button(page,'订单接口开发定截止日').click()
  await page.locator('.el-date-table:visible td.available').nth(10).click()
  await expect(page.locator('.deadline-marker')).toBeVisible()
  await expect(page.locator('.waiting')).toHaveCount(0)
  await expect(page.locator('.date-bar')).toHaveCount(0)
  await expect(page.locator('.schedule-fixed').getByText('受阻')).toHaveCount(1)
  expect(puts).toEqual([{expectedStatus:'IN_PROGRESS',planEnd:expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)}])
})

test('已取消和只有实际交付的记录不拉长排期，目标仍保留日期和入口',async({page})=>{
  const {project,task,other}=await sample(page)
  other.status='CANCELLED'
  other.planStart='2011-06-01'
  Object.assign(task,{status:'DONE',actualEnd:'2026-10-26',planStart:null,planEnd:null})
  project.stageTargets=[{id:55,projectId:1,targetDate:'2026-11-18',name:'验收',progress:70}]
  await page.goto('/projects/1/timeline?view=chart')
  await expect(page.locator('.schedule-period')).toHaveCount(7)
  await expect(page.locator('.schedule-goals .deadline-marker')).toHaveText('11/18')
  await expect(page.getByRole('link',{name:'验收',exact:true})).toHaveAttribute('href','/projects/1/settings?tab=targets')
  await expect(page.locator('.schedule-work-item,.waiting-row')).toHaveCount(0)
  await expect(button(page,'查看原排期')).toHaveCount(0)
  await expect(page.locator('.chart-progress')).toContainText('已交付 1 / 1')
  await expect(page.locator('.closed summary')).toContainText('已取消')
  await expect(page.locator('.delivery-day time')).toHaveText('2026-10-26')
})

test('排期范围内无任务时提示恢复全部，不渲染整列空格',async({page})=>{
  const {task,other}=await sample(page)
  for(const item of [task,other]) item.planStart=item.planEnd='2026-05-20'
  await page.goto('/projects/1/timeline?view=chart')
  await page.locator('.ranges .el-select').first().click()
  await page.getByRole('option',{name:'本月'}).click()
  await expect(page.locator('.empty-period')).toContainText('没有排期')
  await expect(page.locator('.schedule-scroll')).toHaveCount(0)
  await button(page,'查看全部排期').click()
  await expect(page.locator('.date-bar')).toHaveCount(2)
})

for (const [role,archived] of [['VIEWER',false],['USER',true]]) {
  test('排期图在只读状态下不暴露改期操作 '+role,async({page})=>{
    const {task}=await sample(page,role,role==='VIEWER'?6:2,archived)
    task.planEnd=null
    await page.goto('/projects/1/timeline?view=chart')
    await expect(page.locator('.waiting-row')).toHaveCount(1)
    await expect(page.locator('.date-bar')).toHaveCount(1)
    await expect(page.locator('.change-date,.task-plan')).toHaveCount(0)
    await expect(page.locator('.date-bar')).toHaveAccessibleName(/查看任务/)
  })
}

test('改到当前范围以外自动展示新排期，避免保存后任务从图上消失',async({page})=>{
  const {task,puts}=await sample(page)
  await page.goto('/projects/1/timeline?view=chart')
  await page.locator('.ranges .el-select').first().click()
  await page.getByRole('option',{name:'本月'}).click()
  const row=page.locator('.active-chart .schedule-work-item').filter({hasText:task.name})
  await row.locator('.date-bar').click()
  const picker=row.locator('input')
  await picker.fill('2026-12-09')
  await picker.press('Enter')
  await expect.poll(()=>puts).toEqual([{expectedStatus:'IN_PROGRESS',planEnd:'2026-12-09'}])
  await expect(page.locator('.ranges')).toContainText('全部排期')
  await expect(row.locator('.date-bar')).toHaveAccessibleName(/2026-12-09/)
  await expect(row.locator('.date-bar')).toBeInViewport()
})

test('不同模块同名任务显示归属，窄屏本月内改期后标记仍在可视区域',async({page})=>{
  const {project,task,other}=await sample(page)
  Object.assign(task,{planStart:null,planEnd:'2026-10-25'})
  Object.assign(other,{name:task.name,planStart:null,planEnd:task.planEnd})
  project.modules.push({id:3,projectId:1,name:'会员中心',ownerId:4,ownerName:'赵工',nodes:[{...task,id:311}]})
  await page.setViewportSize({width:390,height:844})
  await page.goto('/projects/1/timeline?view=chart')
  await expect(page.locator('.schedule-node-label a')).toHaveText(['订单接口开发 · 订单与支付','订单接口开发 · 项目任务','订单接口开发 · 会员中心'])
  await page.locator('.ranges .el-select').first().click()
  await page.getByRole('option',{name:'本月'}).click()
  const row=page.locator('.schedule-work-item').filter({hasText:'订单与支付'})
  await button(page,'订单接口开发 · 订单与支付改期').click()
  await page.locator('.el-date-table:visible td.available').filter({has:page.getByText('3',{exact:true})}).first().click()
  await expect(page.locator('.ranges')).toContainText('本月')
  const marker=row.locator('.deadline-marker')
  await expect(marker).toContainText('10/03')
  await expect.poll(()=>marker.evaluate(el=>{
    const box=el.getBoundingClientRect()
    const fixed=el.closest('.schedule-work-item').querySelector('.schedule-fixed').getBoundingClientRect()
    return box.left>=fixed.right && box.right<=el.closest('.schedule-scroll').getBoundingClientRect().right
  })).toBe(true)
})
