import type { NodeItem, StageTarget } from '../api/types'
import { addDays, compareOptionalDates, daysBetween, shortDate, weekday, weekStart } from './date'
import { hasWorkItemRisk } from './workItem'

export type TimelineTask = NodeItem & { planNode?: NodeItem }
export type GanttItem =
  | { node:TimelineTask; goal?:never; part:'upcoming'|'late'|'waiting'|'done'; startsNext:boolean }
  | { goal:StageTarget; node?:never; part:'upcoming'|'past' }

type Mark = {
  kind:'plan'|'start'|'deadline'|'opened'|'actual'|'delivery'|'milestone'
  from:string
  to?:string
  label:string
}

function marksFor(item:GanttItem):Mark[] {
  if (item.goal) return [{kind:'milestone',from:item.goal.targetDate,label:'阶段目标'}]
  const {planStart,planEnd,actualStart,actualEnd,status}=item.node
  const marks:Mark[]=[]
  if (planStart && planEnd) marks.push({kind:'plan',from:planStart,to:planEnd,label:'计划'})
  else if (planStart) marks.push({kind:'start',from:planStart,label:'计划开始'})
  else if (planEnd) marks.push({kind:'deadline',from:planEnd,label:'计划截止'})

  // 进行中任务没有实际结束日。已有计划时将开工日期放在状态旁，没排期时只标开工点。
  if (status==='IN_PROGRESS' && actualStart && !marks.length) {
    marks.push({kind:'opened',from:actualStart,label:'实际开始'})
  }
  if (status==='DONE') {
    if (actualStart && actualEnd) marks.push({kind:'actual',from:actualStart,to:actualEnd,label:'实际工期'})
    else if (actualStart) marks.push({kind:'opened',from:actualStart,label:'实际开始'})
    if (actualEnd) marks.push({kind:'delivery',from:actualEnd,label:'实际交付'})
  }
  return marks
}

function extent(marks:Mark[]) {
  let first='',last=''
  for (const {from,to} of marks) {
    if (!first || from<first) first=from
    if ((to || from)>last) last=to || from
  }
  return {first,last}
}

export function ganttData(items:GanttItem[],today:string) {
  const rows=items.map(item=>{
    const marks=marksFor(item)
    const {planEnd,postponedFrom,actualStart,actualEnd,status}=item.node || {}
    const late=!!item.node && hasWorkItemRisk(item.node,'overdue')
    const overdueDays=late && planEnd && today>planEnd ? daysBetween(planEnd,today) : 0
    const postponedDays=item.part!=='done' && planEnd && postponedFrom && postponedFrom<planEnd
      ? daysBetween(postponedFrom,planEnd) : 0
    const lateDelivery=actualEnd && status==='DONE' && planEnd && actualEnd>planEnd
      ? '晚交 '+daysBetween(planEnd,actualEnd)+' 天' : ''
    const descriptions=marks.map(mark=>
      mark.label+' '+mark.from+(mark.to && mark.to!==mark.from?' 至 '+mark.to:''))
    if (status==='IN_PROGRESS' && actualStart && marks[0]?.kind!=='opened') descriptions.push('实际开始 '+actualStart)
    if (postponedDays) descriptions.push('截止日从 '+postponedFrom+' 推迟至 '+planEnd)
    if (late) descriptions.push('逾期未交'+(overdueDays?' '+overdueDays+' 天':''))
    if (lateDelivery) descriptions.push(lateDelivery)
    return {
      ...item, marks, late, lateDelivery, overdueDays, postponedDays,
      key:item.node?'n'+item.node.id:'g'+item.goal.id,
      name:item.node?.planNode?.name || item.node?.name || item.goal?.name,
      description:descriptions.join('，')
    }
  })
  const open=rows.filter(row=>row.part!=='done' && row.part!=='past')
  const history=rows.filter(row=>row.marks.length && (row.part==='done' || row.part==='past'))
    .sort((a,b)=>compareOptionalDates(a.marks[0].from,b.marks[0].from))
  const all=[...open,...history]
  const full=extent(all.flatMap(row=>row.marks))
  const upcoming=open.filter(row=>row.part==='upcoming')
  const next=upcoming[0]
  const focus=next?.node ? (next.startsNext?next.node.planStart:next.node.planEnd) : next?.goal?.targetDate

  // 首屏跟着下一次开工、截止或阶段目标走。没有后续安排时回看未完成项的原计划。
  const active=(next?upcoming:open).flatMap(row=>row.marks)
  const plans=active.filter(mark=>mark.kind!=='opened')
  const range=today && open.length ? extent(plans.length?plans:active) : {...full}
  if (today && focus) {
    // 最多两周，始终覆盖下一件事。跨过今天的任务保留最近两天作对照。
    if (daysBetween(range.first,today)>2) range.first=addDays(today,-2)
    if (range.first>today && daysBetween(today,range.first)<7) range.first=today
    if (daysBetween(range.first,focus)>=14) range.first=addDays(focus,-13)
    if (daysBetween(range.first,range.last)>=14) range.last=addDays(range.first,13)
  }
  const originalPlan=!next && open.some(row=>row.part==='late')
  return {all,full,range,focus:focus || range.first,originalPlan}
}

// 全程按实际日数等距绘制，两端留出标记空间。对单日计划至少展示一周。
export function ganttScale(first:string,last:string,today:string,width:number) {
  const span=daysBetween(first,last)+1
  const pad=span<15?0:Math.ceil(span/24)
  const count=Math.max(7,span+2*pad)
  const start=addDays(first,-Math.floor((count-span)/2))
  const end=addDays(start,count-1)
  const position=(date:string,offset=0)=>(daysBetween(start,date)+offset)*100/count
  const todayX=today && today>=start && today<=end ? position(today,0.5) : undefined
  const dayWidth=width/count
  const daily=dayWidth>=37
  const ticks:{date:string;left:number;label:string;sub:string;weekend:boolean;isToday:boolean}[]=[]
  const step=daily?1:[2,3,7,14,28].find(n=>n*dayWidth>=56) || 28*Math.ceil(56/(28*dayWidth))
  const crossYear=first.slice(0,4)!==last.slice(0,4)
  // 贴边的标签会向内移动，按实际显示的位置为今天留出空间。
  const todayWidth=72
  const inset=(center:number,size:number)=>{
    const edge=size/2+3
    return Math.max(edge,Math.min(center*width/100,width-edge))
  }
  const todayCenter=todayX!=null ? inset(todayX,todayWidth) : undefined
  const todayTick=todayCenter==null?undefined:{left:todayCenter*100/width,label:shortDate(today),width:todayWidth}
  let previousRight=-Infinity
  // 周刻度从周一开始，长项目按可用宽度抽样，不逐日生成 DOM。
  const monday=weekStart(start)
  const weekdayIndex=daysBetween(monday,start)
  const offset=step%7===0 ? (7-weekdayIndex)%7 : 0
  // 一行直接读月日。优先标出真实起止日和今天，不把两端留白当成项目日期。
  const firstDay=daily?0:daysBetween(start,first)
  const lastDay=daily?count-1:firstDay+span-1
  const lastCenter=inset(position(last,0.5),44)
  const showLast=todayCenter==null || Math.abs(lastCenter-todayCenter)>=todayWidth/2+26
  const indices=[firstDay]
  for(let i=offset;i<lastDay;i+=step) {
    if (i>firstDay) indices.push(i)
  }
  if (lastDay>firstDay) indices.push(lastDay)
  for (const i of indices) {
    const date=addDays(start,i)
    const isToday=today===date
    let left=position(date,0.5)
    const week=weekday(date)
    if (!daily) {
      const center=inset(left,44)
      if (todayCenter!=null && Math.abs(center-todayCenter)<todayWidth/2+26) continue
      if (i!==lastDay && showLast && lastCenter-center<48) continue
      if (center-22<previousRight+4) continue
      previousRight=center+22
      left=center*100/width
    }
    ticks.push({
      date,left,label:shortDate(date),
      sub:isToday?'今天':daily?week:crossYear?date.slice(0,4)+'年':'',
      weekend:daily && (week==='周六' || week==='周日'),isToday
    })
  }
  function markStyle(mark:Mark) {
    const instant=!mark.to
    const actual=mark.kind==='actual'
    const left=Math.max(0,position(mark.from,instant || actual?0.5:0))
    const right=mark.to ? Math.min(100,position(mark.to,actual?0.5:1)) : left
    return {left:left+'%',width:mark.to?(right-left)+'%':undefined}
  }
  // 用重复背景绘制纵线和周末底色，使每个任务的元素数量与排期跨度无关。
  const grid={
    '--spacing':step*dayWidth+'px',
    '--origin':daily?'0px':(offset+0.5)*dayWidth+'px',
    '--week':7*dayWidth+'px',
    '--monday':-weekdayIndex*dayWidth+'px'
  }
  return {start,end,count,ticks,todayX,todayTick,daily,markStyle,position,grid}
}
