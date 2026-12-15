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

test('一天的计划逾期 53 天仍只占一格，状态和风险不产生额外工期',async({page})=>{
  const {task,other}=await sample(page)
  for (const node of [task,other]) Object.assign(node,{planStart:'2026-10-23',planEnd:'2026-10-23'})
  task.actualStart='2026-10-23'
  Object.assign(other,{status:'NOT_STARTED',actualStart:null})
  await page.route('**/api/context',route=>reply(route,{businessDate:'2026-12-15',timeZone:'Asia/Shanghai',unreadCount:0}))
  await page.goto('/projects/1/timeline')
  const chart=page.locator('.gantt')
  await expect(page.locator('.next')).toContainText('暂无后续排期')
  await expect(page.locator('.risks')).toContainText('逾期未交 2 项')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','0')
  await expect(chart.locator('.event')).toHaveText(['逾期 53 天','逾期 53 天'])
  await expect(chart.locator('.keys')).toHaveText('计划工期')
  await expect(chart.locator('.chart-tools small')).toHaveText('原计划 2026/10/23')
  await expect(chart.locator('.dates').first()).toContainText('计划开始 10/23')
  await expect(chart.locator('.change-date').first()).toContainText('截止日 10/23')
  await expect(chart.locator('.mark')).toHaveCount(2)
  await expect(chart.locator('.plan.instant .bar-label')).toHaveText(['1 天','1 天'])
  await expect(chart.locator('.opened-date')).toHaveText('10/23 开工')
  await expect(chart.locator('.plot').first()).toHaveAccessibleName(/计划 2026-10-23，实际开始 2026-10-23，逾期未交 53 天/)
  await expect(chart.locator('.today-line,.running,.overdue,.zoom')).toHaveCount(0)
  for (const width of [1366,1097,390,320]) {
    await fit(page,width)
    await expect(chart.locator('.tick')).toHaveCount(7)
    await expect(chart.locator('.plan .bar-label').first()).toBeVisible()
    await expect.poll(()=>chart.evaluate(root=>{
      const date=root.querySelector('.tick time[datetime="2026-10-23"]')
      const day=date.closest('.tick').getBoundingClientRect()
      return [...root.querySelectorAll('.plan')].every(mark=>{
        const b=mark.getBoundingClientRect()
        return Math.abs(b.left-day.left)<1 && Math.abs(b.width-day.width)<1
      })
    })).toBe(true)
  }
})

test('最近的安排优先，旧任务可改期，历史与逾期不挤占近期排期',async({page})=>{
  const {task,other,project}=await sample(page)
  Object.assign(task,{name:'多轮面试改造',ownerName:'管理员',planStart:'2026-10-23',planEnd:'2026-10-23',actualStart:'2026-10-23'})
  Object.assign(other,{name:'多轮面试',status:'NOT_STARTED',ownerId:null,ownerName:null,planStart:'2026-12-16',planEnd:'2026-12-18',flags:{overdue:false}})
  project.projectWorkItems.push({...other,id:108,name:'旧版发布',status:'DONE',planStart:null,planEnd:null,actualEnd:'2025-01-03'})
  project.stageTargets.push({id:333,name:'验收',targetDate:'2026-12-19'})
  await page.route('**/api/context',route=>reply(route,{businessDate:'2026-12-15',timeZone:'Asia/Shanghai',unreadCount:0}))
  await page.setViewportSize({width:1097,height:883})
  await page.goto('/projects/1/timeline')
  const chart=page.locator('.gantt')
  await chart.waitFor()
  const row=chart.locator('[data-task="106"]')
  await expect(chart.locator('.gantt-head .fixed>span')).toHaveText(['任务','负责人'])
  await expect(row.locator('.state')).toHaveText('进行中')
  await expect(row.locator('.task-title')).not.toContainText(/管理员|订单与支付/)
  await expect(row.locator('.fixed>.owner')).toContainText('管理员')
  await expect(chart.locator('[data-task="107"] .owner')).toContainText('未分配')
  await expect(chart.locator('.ruler .month')).toHaveCount(0)
  await expect(page.locator('.next')).toContainText('明天开始 · 多轮面试')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','33')
  await expect(chart.locator('.ruler')).not.toContainText(/10\/|11\//)
  await expect(chart.locator('.ruler .today')).toContainText('12/15')
  await expect(chart.locator('.task-name').first()).toHaveText('多轮面试')
  await expect(chart.locator('.mark.plan')).toHaveAttribute('data-from','2026-12-16')
  await expect(chart.locator('.mark.milestone')).toHaveAttribute('data-from','2026-12-19')
  await expect(row.locator('.event')).toHaveText('逾期 53 天')
  await expect(row.locator('.change-date')).toBeVisible()
  await expect(row.locator('.lane')).toHaveCount(0)
  await expect(page.locator('.delivery-day time')).toHaveText('2025-01-03')
  await button(page,'查看全部排期').click()
  await expect(row.locator('.mark.plan')).toHaveAttribute('data-to','2026-10-23')
  await expect(chart.locator('.delivery')).toHaveAttribute('data-from','2025-01-03')
  await expect(chart.locator('.mark.running,.mark.overdue')).toHaveCount(0)
  await button(page,'聚焦近期').click()
  await expect(row.locator('.lane')).toHaveCount(0)
  await fit(page,320)
  await expect(row.locator('.task-info .owner')).toHaveText('负责人 管理员')
  await expect(row.locator('.fixed>.owner')).toHaveCount(0)
  await expect(row.locator('.task-name')).toHaveAttribute('href','/nodes/106')
})

test('跨月甘特图每个刻度都带月日，悬停、聚焦不遮住刻度，任务链接保留完整起止日期',async({page})=>{
  await page.clock.install()
  const {task,other}=await sample(page)
  for(const node of [task,other]) Object.assign(node,{planStart:'2026-11-02',planEnd:'2026-12-14',actualStart:'2026-11-02',flags:{overdue:false}})
  await page.route('**/api/context',route=>reply(route,{businessDate:'2026-11-12',timeZone:'Asia/Shanghai',unreadCount:0}))
  await page.goto('/projects/1/timeline')
  const chart=page.locator('.gantt')
  await expect(chart.locator('.date-head span')).toHaveText(['计划开始','截止日'])
  await button(page,'查看全部排期').click()
  await expect(chart.locator('.ruler time').first()).toHaveText('11/02')
  await expect(chart.locator('.ruler .today time')).toHaveText('11/12')
  const plot=chart.locator('.plot').first()
  await expect(plot).toHaveAccessibleName(/计划 2026-11-02 至 2026-12-14，实际开始 2026-11-02/)
  await plot.hover()
  await page.clock.fastForward(500)
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await plot.focus()
  await page.clock.fastForward(500)
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await expect(chart.locator('.keys')).toBeVisible()
  for (const width of [1440,1024,900,851,768,390,320]) {
    await fit(page,width)
    await expect.poll(()=>chart.evaluate(root=>{
      const bounds=root.querySelector('.ruler').getBoundingClientRect()
      const ticks=Array.from(root.querySelectorAll('.tick'),el=>el.getBoundingClientRect()).sort((a,b)=>a.x-b.x)
      const interval=root.querySelector('.plan').getBoundingClientRect()
      const today=root.querySelector('.today-line').getBoundingClientRect()
      return Array.from(root.querySelectorAll('.tick time')).every(el=>el.textContent===el.dateTime.slice(5).replace('-','/'))
        && ticks.length>1 && ticks.every((tick,i)=>tick.left>=bounds.left-1 && tick.right<=bounds.right+1
        && (i===0 || ticks[i-1].right<=tick.left+1)) && Math.abs(interval.left+interval.width*10.5/43-today.left)<1.5
    })).toBe(true)
  }
})

test('手机操作有足够的触控高度，放大和无计划时也能直接改截止日',async({page})=>{
  const {task,other}=await sample(page)
  Object.assign(task,{planEnd:'2026-11-04',flags:{overdue:false}})
  await fit(page,390)
  await page.goto('/projects/1/timeline')
  await expect(button(page,'放大时间轴')).toBeVisible()
  const targets=page.locator('.schedule-actions button,.risks a,.zoom button,.gantt .change-date,.gantt .task-name,.gantt .task-info a,.gantt .plot')
  async function checkTaps(){
    await expect.poll(()=>targets.evaluateAll(links=>links.length && Math.min(...links.map(link=>link.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44)
  }
  await checkTaps()
  await button(page,'放大时间轴').click()
  await expect(button(page,'恢复缩放')).toBeVisible()
  await checkTaps()
  for(const node of [task,other]) Object.assign(node,{planStart:null,planEnd:null,actualStart:null,flags:{overdue:false}})
  await page.reload()
  await expect(page.locator('.gantt.undated .change-date')).toHaveCount(2)
  await checkTaps()
})

test('推迟截止和逾期可同时发生，晚交不计入当前风险',async({page})=>{
  const {project,task,other}=await sample(page)
  Object.assign(task,{planStart:'2026-10-20',postponedFrom:'2026-10-23'})
  Object.assign(other,{planEnd:'2026-10-29',postponedFrom:'2026-10-27',flags:{overdue:false}})
  project.projectWorkItems.push({...other,id:109,status:'DONE',name:'已交付的任务',planEnd:'2026-10-24',actualEnd:'2026-10-26'})
  await page.goto('/projects/1/timeline')
  const chart=page.locator('.gantt')
  await expect(chart.locator('.keys')).not.toContainText('截止日推迟')
  await expect(chart.locator('.late .shift')).toContainText('原截止日 10/23，推迟 3 天')
  await expect(chart.locator('.late .event')).toHaveText('逾期 1 天')
  await expect(chart.locator('.mark.postponed,.mark.overdue')).toHaveCount(0)
  await expect(chart.locator('.upcoming .shift')).toContainText('推迟 2 天')
  await expect(chart.locator('.upcoming .overdue,.done .overdue,.done .postponed')).toHaveCount(0)
  await expect(chart.locator('.done .delayed-delivery')).toHaveText('晚交 2 天')
  await expect(page.locator('.risks')).toContainText('逾期未交 1 项')
})

test('推迟只显示原截止日和天数，图中保留新计划或截止点，开工日单列',async({page})=>{
  const {task,other}=await sample(page)
  Object.assign(task,{planStart:'2026-10-26',planEnd:'2026-10-29',actualStart:'2026-10-26',postponedFrom:'2026-10-23',flags:{overdue:false}})
  Object.assign(other,{status:'NOT_STARTED',planStart:null,planEnd:'2026-10-28',postponedFrom:'2026-10-27',flags:{overdue:false}})
  await page.goto('/projects/1/timeline')
  const chart=page.locator('.gantt')
  await expect(chart.locator('.shift')).toHaveCount(2)
  await expect(chart.locator('.mark')).toHaveCount(2)
  await expect(chart.locator('.plan')).toHaveAttribute('data-from','2026-10-26')
  await expect(chart.locator('.deadline')).toHaveAttribute('data-from','2026-10-28')
  await expect(chart.locator('.opened-date')).toHaveText('10/26 开工')
  await expect(chart.locator('.chart-tools small')).toHaveText('2026/10/26 – 10/29')
  for (const width of [1366,390,320]) {
    await fit(page,width)
    await expect(chart.locator('.shift').first()).toBeVisible()
    await expect(chart.locator('.plan')).toBeVisible()
  }
})

test('同日甘特条上下对齐，改期后进度摘要和任务位置一起刷新',async({page})=>{
  const {puts}=await sample(page)
  await page.goto('/projects/1/timeline')
  await expect(page.locator('.mark.plan')).toHaveCount(2)
  expect(await page.locator('.mark.plan').evaluateAll(marks=>new Set(marks.map(m=>m.getBoundingClientRect().x)).size)).toBe(1)
  await expect(page.getByText('逾期 1 天')).toHaveCount(2)
  await expect(page.locator('.agenda-task')).toHaveCount(2)
  await expect(page.locator('.ruler .tick').filter({hasText:'10/26'})).toContainText('周一')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','0')
  await expect(page.locator('.track span')).toHaveCSS('width','0px')
  await button(page,'订单接口开发改截止日').click()
  await page.locator('.el-date-table:visible td.available').filter({has:page.getByText('29',{exact:true})}).first().click()
  await expect(page.locator('.upcoming .plan')).toHaveAttribute('data-to','2026-10-29')
  expect(puts).toEqual([{expectedStatus:'IN_PROGRESS',planEnd:'2026-10-29'}])
  await expect(page.locator('.upcoming')).toContainText('10/29')
  await expect(page.locator('.upcoming')).not.toContainText('逾期')
  await expect(page.locator('.next')).toContainText('10月29日截止 · 订单接口开发')
  await expect(page.locator('.late.agenda-task')).toHaveCount(1)
  await expect(page.locator('.late')).toContainText('原功能工作项')
  await expect(page.locator('.risks')).toContainText('逾期未交 1 项')
})

test('今天的阶段目标、待安排、逾期和交付各有归属，保留历史风险但不当成新风险',async({page})=>{
  const {project,other}=await sample(page)
  other.planEnd=null
  other.flags={blocked:true,overdue:false,near:false}
  project.stageTargets.push({id:100,name:'第一次演示',targetDate:'2026-10-27',progress:15})
  project.projectWorkItems.push({...other,id:109,status:'DONE',name:'已交付的任务',actualEnd:'2026-10-24'})
  await page.goto('/projects/1/timeline')
  await expect(page.locator('.next')).toContainText('今天阶段目标 · 第一次演示')
  await expect(page.locator('.milestone')).toHaveAttribute('data-from','2026-10-27')
  await expect(page.locator('.late .plan')).toHaveAttribute('data-from','2026-10-26')
  await expect(page.locator('.day-goal')).toContainText('第一次演示')
  await expect(page.locator('.day-goal')).toHaveAttribute('href','/projects/1/settings?tab=targets')
  await expect(page.locator('.delivery-day time')).toHaveText('2026-10-24')
  await expect(page.locator('.waiting.agenda-task')).toHaveCount(1)
  await expect(page.locator('.waiting')).toContainText('受阻')
  await expect(button(page,'原功能工作项定截止日')).toBeVisible()
  await expect(page.locator('.risks .purple')).toHaveAttribute('href','/projects/1/work-items?risk=blocked')
  await expect(page.locator('.history')).not.toContainText('受阻')
  await expect(page.locator('.history .reschedule')).toHaveCount(0)
})

test('旧链接也只打开一条时间线，各宽度无需横向滚动或切换视图',async({page})=>{
  await sample(page)
  await page.goto('/projects/1/timeline?view=chart')
  await expect(page.getByRole('region',{name:'项目甘特图'})).toBeVisible()
  await expect(page.locator('.plan').first()).toHaveAttribute('data-from','2026-10-26')
  await expect(page.getByRole('button',{name:/排期图|按截止日/})).toHaveCount(0)
  for(const width of [320,390,780,1366]) {
    await fit(page,width)
    await expect(button(page,'订单接口开发改截止日')).toBeInViewport()
    await expect(page.getByRole('region',{name:'项目进度'})).toBeInViewport()
    await expect(page.locator('.mark.plan').first()).toBeInViewport()
    await expect.poll(()=>page.locator('.gantt-scroll').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
  }
})

test('未开工提示最近开始日并同列截止日，同一天的到期和开始不重复，跨年不丢年份',async({page})=>{
  const {project,task,other}=await sample(page)
  Object.assign(task,{planStart:null,planEnd:'2026-10-28',flags:{overdue:false}})
  Object.assign(other,{status:'NOT_STARTED',planStart:'2026-10-28',planEnd:'2027-01-02',flags:{overdue:false}})
  project.projectWorkItems.push({...other,id:108,name:'仅计划开始',planStart:'2027-01-03',planEnd:null})
  project.stageTargets.push({id:100,name:'旧目标',targetDate:'2026-10-01',progress:55})
  await page.goto('/projects/1/timeline')
  await expect(page.locator('.next')).toContainText('明天 · 1 项到期，1 项开始')
  await expect(page.locator('.chart-tools h2')).not.toContainText('2027/01/03')
  await expect(page.locator('.upcoming .plan.later')).toHaveAttribute('data-to','2027-01-02')
  await expect(page.locator('.outside .task-name')).toHaveText('仅计划开始')
  await button(page,'查看全部排期').click()
  await expect(page.locator('.chart-tools h2')).toContainText('2027/01/03')
  await expect(page.locator('.upcoming .start')).toHaveAttribute('data-from','2027-01-03')
  await expect(page.locator('.upcoming .event')).toHaveText(['明天截止','明天开始','2027/01/03 开始'])
  await expect(page.locator('.agenda-task')).toHaveCount(3)
  await expect(page.locator('.agenda-task').nth(1)).toContainText('2027/01/02')
  await expect(page.locator('.agenda-task').last()).toContainText('定截止日')
  await expect(button(page,'原功能工作项改截止日')).toBeVisible()
  await expect(button(page,'仅计划开始定截止日')).toBeVisible()
  await expect(page.locator('.next a')).toHaveAttribute('href','/projects/1/work-items?pending=unscheduled')
  await expect(page.locator('.closed')).toContainText('旧目标')
  await expect(page.locator('.late,.waiting')).toHaveCount(0)
})

test('手机跨年同一天有开工、到期和阶段目标时完整显示三项安排',async({page})=>{
  const {project,task,other}=await sample(page)
  const targetDate='2027-12-20'
  Object.assign(task,{planStart:null,planEnd:targetDate,flags:{overdue:false}})
  Object.assign(other,{status:'NOT_STARTED',planStart:targetDate,planEnd:'2027-12-21',flags:{overdue:false}})
  project.stageTargets.push({id:101,name:'验收',targetDate})
  await page.setViewportSize({width:320,height:844})
  await page.goto('/projects/1/timeline')
  const next=page.locator('.next strong')
  await expect(next).toHaveText('2027年12月20日 · 1 项到期，1 项开始，1 个阶段目标')
  await expect.poll(()=>next.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
  await expect(page.locator('.chart-tools small')).toHaveText('2027/12/20 – 12/21')
  await fit(page,320)
})

test('业务日期读取失败不把过去的任务和目标说成未来，恢复后重新分组',async({page})=>{
  const {project}=await sample(page)
  project.stageTargets.push({id:101,name:'已经过去的目标',targetDate:'2026-10-15'})
  let offline=true
  await page.route('**/api/context',route=>offline
    ? route.fulfill({status:500,json:{code:500,msg:'日期读取失败'}})
    : reply(route,{businessDate:'2026-10-27',timeZone:'Asia/Shanghai',unreadCount:0}))
  await page.goto('/projects/1/timeline')
  await expect(page.locator('.next')).toContainText('业务日期暂不可用')
  await expect(page.locator('.timeline')).not.toContainText('最近安排')
  await expect(page.locator('.agenda-task .event')).toHaveText(['已逾期','已逾期'])
  await expect(page.locator('.today-line')).toHaveCount(0)
  offline=false
  await button(page,'重新读取').click()
  await expect(page.locator('.late .event')).toHaveText(['逾期 1 天','逾期 1 天'])
  await expect(page.locator('.upcoming')).toHaveCount(0)
  await expect(page.locator('.closed')).toContainText('已经过去的目标')
})

test('页面保持打开跨过业务日，顶部逾期数和任务分组同步',async({page})=>{
  await page.clock.install()
  const {task}=await sample(page)
  let businessDate='2026-10-27'
  task.planEnd=businessDate
  task.flags.overdue=false
  await page.route('**/api/context',route=>reply(route,{businessDate,timeZone:'Asia/Shanghai',unreadCount:0}))
  await page.goto('/projects/1/timeline')
  await expect(page.locator('.next')).toContainText('今天截止 · 订单接口开发')
  await expect(page.locator('.risks')).toContainText('逾期未交 1 项')
  task.flags.overdue=true
  businessDate='2026-10-28'
  await page.clock.fastForward(61000)
  await expect(page.locator('.risks')).toContainText('逾期未交 2 项')
  await expect(page.locator('.late.agenda-task')).toHaveCount(2)
  await expect(page.locator('.upcoming')).toHaveCount(0)
})


test('甘特图计划含起止两天，已开工不估算进度，交付与目标落在实际日期',async({page})=>{
  const {project,task,other}=await sample(page)
  Object.assign(task,{planStart:'2026-10-25',planEnd:'2026-10-29',actualStart:'2026-10-26',flags:{overdue:false}})
  Object.assign(other,{planStart:'2026-10-25',planEnd:'2026-10-25',status:'DONE',actualStart:'2026-10-25',actualEnd:'2026-10-27'})
  project.stageTargets=[{id:500,projectId:1,name:'交付验收',targetDate:'2026-10-27'}]
  await page.goto('/projects/1/timeline')
  const graph=page.getByRole('region',{name:'项目甘特图'})
  const planned=graph.locator('.upcoming .mark.plan')
  const actual=graph.locator('.opened-date')
  await expect(planned).toHaveCount(1)
  await expect(graph.locator('.item')).toHaveCount(3)
  await expect(graph.locator('.ruler .today')).toContainText('今天')
  await expect(actual).toHaveText('10/26 开工')
  await expect(graph.locator('.upcoming.agenda-task .mark')).toHaveCount(1)
  await expect(graph.locator('.goal .milestone')).toHaveCount(1)
  await expect(graph.locator('.done .actual')).toHaveAttribute('data-from','2026-10-25')
  await expect(graph.locator('.done .delivery')).toHaveAttribute('data-from','2026-10-27')
  await expect(graph.locator('.done .plot')).toHaveAttribute('href','/nodes/107')
  await expect(graph.locator('.done .plot')).toHaveAccessibleName(/计划 2026-10-25，实际工期 2026-10-25 至 2026-10-27，实际交付 2026-10-27/)
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','50')
  for (const width of [1366,860,390,320]) {
    await fit(page,width)
    await expect.poll(()=>graph.evaluate(el=>{
      const box=selector=>el.querySelector(selector).getBoundingClientRect()
      const mid=selector=>{const b=box(selector);return b.x+b.width/2}
      const x=mid('.milestone')
      return Math.max(Math.abs(box('.upcoming .plan').width-5*box('.done .plan').width),
        Math.abs(mid('.delivery')-x),Math.abs(mid('.ruler .today')-x))
    })).toBeLessThan(1.5)
  }
})

test('长项目放大到近期任务，横移时固定任务名，全程恢复后所有标记可见',async({page})=>{
  const {project,task,other}=await sample(page)
  Object.assign(task,{planStart:'2026-10-26',planEnd:'2026-10-28',flags:{overdue:false}})
  Object.assign(other,{status:'DONE',planStart:null,planEnd:null,actualEnd:'2025-08-01'})
  project.stageTargets=[{id:502,projectId:1,name:'最终验收',targetDate:'2027-10-01'}]
  await page.setViewportSize({width:1366,height:824})
  await page.goto('/projects/1/timeline')
  const scroller=page.locator('.gantt-scroll')
  const row=page.locator('.agenda-task')
  await expect(row).toBeVisible()
  const fixed=await row.locator('.fixed').boundingBox()
  await expect(scroller.locator('.mark')).toHaveCount(1)
  await expect(scroller.locator('.outside .day-goal')).toContainText('最终验收')
  await button(page,'查看全部排期').click()
  await expect(scroller.locator('.mark')).toHaveCount(3)
  for (let i=0;i<2;i++) await button(page,'放大时间轴').click()
  await expect.poll(()=>scroller.evaluate(el=>el.scrollWidth/el.clientWidth)).toBeGreaterThan(2)
  await expect.poll(()=>row.evaluate(el=>el.querySelector('.plan').getBoundingClientRect().left>=el.querySelector('.fixed').getBoundingClientRect().right)).toBe(true)
  await expect(row.locator('.plan')).toBeInViewport()
  const before=await scroller.evaluate(el=>el.scrollLeft)
  await button(page,'往后查看').click()
  await expect.poll(()=>scroller.evaluate(el=>el.scrollLeft)).toBeGreaterThan(before)
  expect((await row.locator('.fixed').boundingBox()).x).toBeCloseTo(fixed.x,0)
  await button(page,'恢复缩放').click()
  await expect.poll(()=>scroller.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
  await fit(page,320)
  await expect.poll(()=>scroller.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
  for(const marker of await scroller.locator('.mark').all()) {
    expect(await marker.evaluate(el=>{
      const b=el.getBoundingClientRect(), lane=el.closest('.lane').getBoundingClientRect()
      return b.left>=lane.left && b.right<=lane.right
    })).toBe(true)
  }
})

test('手机在业务日期缺失时也可分辨计划、实际开工和交付',async({page})=>{
  const {task,other}=await sample(page)
  Object.assign(task,{planStart:'2026-10-18',planEnd:null,actualStart:'2026-10-19',flags:{overdue:false}})
  Object.assign(other,{status:'DONE',planStart:'2026-10-22',planEnd:null,actualStart:null,actualEnd:'2026-10-25'})
  await page.route('**/api/context',route=>route.fulfill({status:500,json:{code:500,msg:'日期读取失败'}}))
  await page.setViewportSize({width:320,height:824})
  await page.goto('/projects/1/timeline')
  const current=page.locator('.agenda-task')
  await expect(current.locator('.dates')).toContainText('计划开始 10/18')
  await expect(current.locator('.opened-date')).toContainText('10/19 开工')
  await expect(button(page,'订单接口开发定截止日')).toBeVisible()
  await expect(current.locator('.mark.start')).toHaveAttribute('data-from','2026-10-18')
  await expect(current.locator('.actual,.running,.delivery')).toHaveCount(0)
  await expect(current.locator('.plot')).toHaveAccessibleName(/实际开始 2026-10-19/)
  await expect(page.locator('.done .dates')).toContainText('计划开始 10/22')
  await expect(page.locator('.done .event')).toHaveText('10/25 交付')
  await fit(page,320)
})

test('没有日期就不画工期，只有实际开始日也能跟进，补截止日后仍不虚构计划开始',async({page})=>{
  const {task,other,puts}=await sample(page)
  for(const node of [task,other]) Object.assign(node,{planStart:null,planEnd:null,flags:{overdue:false}})
  await page.goto('/projects/1/timeline')
  await expect(page.locator('.gantt.undated')).toBeVisible()
  await expect(page.locator('.ruler,.lane')).toHaveCount(0)
  task.actualStart='2026-10-10'
  await page.reload()
  await expect(page.locator('.waiting .opened')).toHaveAttribute('data-from',task.actualStart)
  await expect(page.locator('.mark.plan,.mark.start,.mark.deadline')).toHaveCount(0)
  await expect(page.locator('.keys')).toContainText('实际开工')
  await button(page,'订单接口开发定截止日').click()
  const picker=page.locator('.reschedule input')
  await picker.fill('2026-11-09')
  await picker.press('Enter')
  await expect(page.locator('.upcoming .deadline')).toHaveAttribute('data-from','2026-11-09')
  await expect(page.locator('.mark.plan,.mark.start')).toHaveCount(0)
  await expect(page.locator('.upcoming .opened-date')).toHaveText('10/10 开工')
  await expect(page.locator('.upcoming .mark')).toHaveCount(1)
  await expect(button(page,'恢复缩放')).toHaveCount(0)
  expect(puts).toEqual([{expectedStatus:'IN_PROGRESS',planEnd:'2026-11-09'}])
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

test('项目导航直接进入每周进展与设置，任务页直接查看分组',async({page})=>{
  await prepare(page,'USER',2)
  await page.goto('/projects/1/work-items')
  const tabs=page.getByRole('navigation',{name:'当前项目'})
  await expect(tabs.getByRole('link')).toHaveText(['任务','时间线','资料','每周进展','成员与设置'])
  await expect(button(tabs,'更多')).toHaveCount(0)
  await button(page,'任务分组').click()
  await expect(page.getByRole('link',{name:'订单与支付',exact:true})).toHaveAttribute('href','/projects/1/modules/2')
  await expect(button(page,'新建分组')).toBeVisible()
  await fit(page,320)
  await tabs.getByRole('link',{name:'成员与设置'}).click()
  await expect(page.getByRole('tab',{name:'项目成员'})).toBeVisible()
  await tabs.getByRole('link',{name:'每周进展'}).click()
  await expect(page).toHaveURL(/\/projects\/1\/reports/)
  await expect(tabs.getByRole('link',{name:'每周进展'})).toHaveAttribute('aria-current','page')
})

test('改期保存期间保留当前行、锁住并行编辑，刷新后可继续改截止日',async({page})=>{
  const {task}=await sample(page)
  let release
  let gate
  await page.route('**/api/nodes/106',async route=>{
    const body=route.request().postDataJSON()
    await gate
    Object.assign(task,body)
    task.flags.overdue=false
    await reply(route,task)
  })
  await page.goto('/projects/1/timeline')
  const change=button(page,'订单接口开发改截止日')
  await change.click()
  await expect(page.locator('.el-date-table:visible')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(change).toBeVisible()
  for (const day of ['28','29']) {
    gate=new Promise(resolve=>{release=resolve})
    await change.click()
    await page.locator('.el-date-table:visible td.available').filter({has:page.getByText(day,{exact:true})}).first().click()
    await expect(button(page,'阶段目标')).toBeDisabled()
    await expect(button(page,'原功能工作项改截止日')).toBeDisabled()
    await expect(page.locator('.agenda-task')).toHaveCount(2)
    release()
    await expect(page.locator('.upcoming .mark.plan')).toHaveAttribute('data-to','2026-10-'+day)
    await expect(change).toBeEnabled()
  }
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

test('首屏展示真实交付率和三项待安排，实际交付按日展开可见原计划',async({page})=>{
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
  await expect(page.locator('.overview')).toContainText('已交付 11 / 14')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','79')
  await expect(page.locator('.overview')).toContainText('3 项待定截止日')
  await expect(page.locator('.risks')).not.toContainText('逾期')
  await expect(page.locator('.agenda-task')).toHaveCount(3)
  await expect(page.locator('.agenda-task').last()).toBeInViewport()
  await expect(page.locator('.waiting.agenda-task')).toHaveCount(3)
  await expect(page.locator('.waiting .mark')).toHaveCount(0)
  await expect(page.locator('.gantt.undated')).toBeVisible()
  await expect(page.locator('.gantt .done,.ruler')).toHaveCount(0)
  await expect(page.locator('.history .record-list li')).toHaveCount(11)
  await expect(page.locator('.history .record-list li').filter({hasText:'原计划 2026-09-28 至 2026-09-30'})).toHaveCount(6)
  await button(page,'查看历史排期').click()
  await expect(page.locator('.done .mark.plan')).toHaveCount(6)
  await expect(page.locator('.done .mark.delivery')).toHaveCount(11)
  await expect(page.locator('.done.late,.done .change-date')).toHaveCount(0)
  await button(page,'返回待安排').click()
  await expect(page.locator('.agenda-task').last()).toBeInViewport()
  await expect(page.locator('.delivery-day summary strong')).toHaveText(['2 项','8 项','1 项'])
  await expect(page.locator('.delivery-day time')).toHaveText(['2026-10-06','2026-10-05','2026-10-03'])
  const day=page.locator('.delivery-day').nth(1)
  await day.locator('summary').click()
  await expect(day.getByRole('link')).toHaveCount(8)
  await expect(day.getByRole('link',{name:'历史交付 8'})).toHaveAttribute('href','/nodes/208')
  await expect(day).not.toContainText('受阻')
  await expect(day.locator('li').first()).toContainText('原计划 2026-09-28 至 2026-09-30')
  await expect(day.locator('li').last()).not.toContainText('原计划')
  await expect(page.locator('.history .change-date')).toHaveCount(0)
  for(const width of [320,390,780,1366]) await fit(page,width)
})

test('待排期直接定截止日，同步移入甘特图，只有截止日时不画工期',async({page})=>{
  const {project,task,puts}=await sample(page)
  task.planStart=null
  task.planEnd=null
  task.flags={blocked:true,overdue:false,near:false}
  project.projectWorkItems=[]
  await page.goto('/projects/1/timeline?view=chart')
  await expect(page.locator('.waiting.agenda-task')).toContainText('受阻')
  await button(page,'订单接口开发定截止日').click()
  await page.locator('.el-date-table:visible td.available').nth(10).click()
  await expect(page.locator('.mark.deadline')).toBeVisible()
  await expect(page.locator('.waiting')).toHaveCount(0)
  await expect(page.locator('.mark.plan,.mark.start')).toHaveCount(0)
  await expect(page.locator('.task-info').getByText('受阻')).toHaveCount(1)
  expect(puts).toEqual([{expectedStatus:'IN_PROGRESS',planEnd:expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)}])
  await expect(page.locator('.mark.deadline')).toHaveAttribute('data-from',puts[0].planEnd)
})

test('已取消和只有实际交付的记录不拉长排期，目标仍保留日期和入口',async({page})=>{
  const {project,task,other}=await sample(page)
  other.status='CANCELLED'
  other.planStart='2011-06-01'
  Object.assign(task,{status:'DONE',actualEnd:'2026-10-26',planStart:null,planEnd:null})
  project.stageTargets=[{id:55,projectId:1,targetDate:'2026-11-18',name:'验收',progress:70}]
  await page.goto('/projects/1/timeline?view=chart')
  await expect(page.locator('.goal time')).toHaveText('11/18')
  await expect(page.locator('.gantt .item')).toHaveCount(1)
  await expect(page.locator('.gantt .delivery')).toHaveCount(0)
  await expect(page.locator('.chart-tools')).not.toContainText('2011')
  await expect(page.locator('.day-goal')).toHaveAttribute('href','/projects/1/settings?tab=targets')
  await expect(page.locator('.agenda-task')).toHaveCount(0)
  await expect(page.locator('.overview')).toContainText('已交付 1 / 1')
  await expect(page.locator('.overview')).toContainText('100%')
  await expect(page.locator('.closed summary')).toContainText('已取消')
  await expect(page.locator('.delivery-day time')).toHaveText('2026-10-26')
})

test('空项目、只有取消项和全部完成分别显示，阶段目标仍能从旧链接展开',async({page})=>{
  const {project,task}=await sample(page)
  project.modules[0].nodes=[]
  project.projectWorkItems=[]
  await page.goto('/projects/1/timeline?view=chart&targets=open')
  await expect(button(page,'收起阶段目标')).toBeVisible()
  await expect(page.locator('.empty')).toContainText('还没有任务')
  project.projectWorkItems.push({...task,status:'CANCELLED'})
  await page.reload()
  await expect(page.locator('.empty')).toContainText('现有任务均已取消')
  await expect(page.getByRole('progressbar')).toHaveCount(0)
  project.projectWorkItems[0].status='DONE'
  await page.reload()
  await expect(page.locator('.next')).toContainText('全部任务已交付')
  await expect(page.locator('.delivery-day')).toContainText('未记录交付日')
  await expect(page.locator('.agenda-task,.empty,.risks')).toHaveCount(0)
})

for (const [role,archived] of [['VIEWER',false],['USER',true]]) {
  test('待安排和有日期的任务在只读状态下都不暴露改期操作 '+role,async({page})=>{
    const {task}=await sample(page,role,role==='VIEWER'?6:2,archived)
    task.planEnd=null
    task.flags.overdue=false
    await page.goto('/projects/1/timeline?view=chart')
    await expect(page.locator('.waiting.agenda-task')).toHaveCount(1)
    await expect(page.locator('.late.agenda-task')).toHaveCount(1)
    await expect(page.locator('.change-date,.task-plan')).toHaveCount(0)
    await expect(page.locator('.waiting .task-name')).toHaveAttribute('href','/nodes/106')
  })
}

test('改到两个月后仍定位到新日期下的任务',async({page})=>{
  const {task,project,puts}=await sample(page)
  for(let i=1;i<=15;i++) project.projectWorkItems.push({...task,id:202+i,name:'任务 '+i,planEnd:'2026-11-'+String(i).padStart(2,'0'),flags:{overdue:false}})
  await page.goto('/projects/1/timeline')
  const row=page.locator('.agenda-task').filter({hasText:task.name})
  await row.locator('.change-date').click()
  const picker=row.locator('input')
  await picker.fill('2026-12-09')
  await picker.press('Enter')
  await expect.poll(()=>puts).toEqual([{expectedStatus:'IN_PROGRESS',planEnd:'2026-12-09'}])
  await expect(row.locator('.mark.plan')).toHaveAttribute('data-to','2026-12-09')
  await expect(row.locator('.mark.plan')).toBeInViewport()
  await expect(row).toBeInViewport()
})

test('不同模块同名任务显示归属，窄屏改期后日期仍在可视区域',async({page})=>{
  const {project,task,other}=await sample(page)
  Object.assign(task,{planStart:null,planEnd:'2026-10-25'})
  Object.assign(other,{name:task.name,planStart:null,planEnd:task.planEnd})
  project.modules.push({id:3,projectId:1,name:'会员中心',ownerId:4,ownerName:'赵工',nodes:[{...task,id:311}]})
  await page.setViewportSize({width:390,height:844})
  await page.goto('/projects/1/timeline?view=chart')
  await expect(page.locator('.task-name')).toHaveText([task.name,task.name,task.name])
  await expect(page.locator('.task-info')).toContainText(['订单与支付','会员中心','未分组'])
  await expect(page.locator('.task-info .origin')).toContainText(['分组 订单与支付','分组 会员中心'])
  await expect(page.getByRole('link',{name:'订单接口开发 · 会员中心',exact:true})).toHaveAttribute('href','/nodes/311')
  await expect(page.getByRole('link',{name:'会员中心',exact:true})).toHaveAttribute('href','/projects/1/modules/3')
  await expect(page.getByRole('link',{name:'订单与支付',exact:true})).toHaveAttribute('href','/projects/1/modules/2')
  await button(page,'订单接口开发 · 订单与支付改截止日').click()
  await page.locator('.el-date-table:visible td.available').filter({has:page.getByText('3',{exact:true})}).first().click()
  const marker=page.locator('.agenda-task').filter({hasText:'订单与支付'}).locator('.mark.deadline')
  await expect(marker).toHaveAttribute('data-from','2026-10-03')
  await expect(marker).toBeInViewport()
  await fit(page,390)
})
