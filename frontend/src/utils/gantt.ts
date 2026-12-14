import type { NodeItem, StageTarget } from '../api/types'
import { addDays, compareOptionalDates, daysBetween, shortDate, weekday, weekStart } from './date'
import { isNodeClosed } from './permissions'
import { hasWorkItemRisk } from './workItem'

export type TimelineTask = NodeItem & { planNode?: NodeItem }
export type GanttItem =
  | { node:TimelineTask; goal?:never; part:'upcoming'|'late'|'waiting'|'done'; startsNext:boolean }
  | { goal:StageTarget; node?:never; part:'upcoming'|'past' }

type Mark = {
  kind:'plan'|'postponed'|'overdue'|'start'|'deadline'|'opened'|'running'|'actual'|'delivery'|'milestone'
  from:string
  to?:string
  label:string
}

function marksFor(item:GanttItem, today:string):Mark[] {
  if (item.goal) return [{kind:'milestone',from:item.goal.targetDate,label:'阶段目标'}]
  const {planStart,planEnd,postponedFrom,actualStart,actualEnd,status}=item.node
  const marks:Mark[]=[]
  if (planStart && planEnd) marks.push({kind:'plan',from:planStart,to:planEnd,label:'计划'})
  else if (planStart) marks.push({kind:'start',from:planStart,label:'计划开始'})
  else if (planEnd) marks.push({kind:'deadline',from:planEnd,label:'计划截止'})

  // 推迟的是上次截止日，逾期从当前截止日次日算。两段可以同时存在。
  if (planEnd && postponedFrom && postponedFrom<planEnd && !isNodeClosed(item.node)) {
    marks.push({kind:'postponed',from:addDays(postponedFrom,1),to:planEnd,label:'截止日推迟'})
  }
  if (planEnd && today>planEnd && hasWorkItemRisk(item.node,'overdue')) {
    marks.push({kind:'overdue',from:addDays(planEnd,1),to:today,label:'逾期未交'})
  }

  // 进行中只画从实开到业务日的已过时间，不推算完成量或未来结束日。
  if (status==='IN_PROGRESS' && actualStart) {
    marks.push(today && today>=actualStart
      ? {kind:'running',from:actualStart,to:today,label:'实际开始至今'}
      : {kind:'opened',from:actualStart,label:'实际开始'})
  }
  if (status==='DONE') {
    if (actualStart && actualEnd) marks.push({kind:'actual',from:actualStart,to:actualEnd,label:'实际工期'})
    else if (actualStart) marks.push({kind:'opened',from:actualStart,label:'实际开始'})
    if (actualEnd) marks.push({kind:'delivery',from:actualEnd,label:'实际交付'})
  }
  return marks
}

function duration(mark?:Mark) {
  return mark?.to ? daysBetween(mark.from,mark.to)+1 : 0
}

export function ganttData(items:GanttItem[],today:string) {
  let first='',last=''
  const rows=items.map(item=>{
    const marks=marksFor(item,today)
    for (const {from,to} of marks) {
      if (!first || from<first) first=from
      if ((to || from)>last) last=to || from
    }
    const {planEnd,postponedFrom,actualEnd,status}=item.node || {}
    const lateDelivery=actualEnd && status==='DONE' && planEnd && actualEnd>planEnd
      ? '晚交 '+daysBetween(planEnd,actualEnd)+' 天' : ''
    const split=marks.some(mark=>mark.kind==='plan' || mark.kind==='start' || mark.kind==='deadline')
      && marks.some(mark=>mark.kind==='running' || mark.kind==='opened' || mark.kind==='actual' || mark.kind==='delivery')
    const overdueDays=duration(marks.find(mark=>mark.kind==='overdue'))
    const postponedDays=duration(marks.find(mark=>mark.kind==='postponed'))
    const descriptions=marks.map(mark=>{
      const range=mark.from+(mark.to && mark.to!==mark.from?' 至 '+mark.to:'')
      if (mark.kind==='postponed') return '截止日从 '+postponedFrom+' 推迟至 '+mark.to
      if (mark.kind==='overdue') return '逾期未交 '+overdueDays+' 天，'+range
      return mark.label+' '+range
    })
    if (lateDelivery) descriptions.push(lateDelivery)
    return {
      ...item, marks, split, lateDelivery, overdueDays, postponedDays,
      key:item.node?'n'+item.node.id:'g'+item.goal.id,
      name:item.node?.planNode?.name || item.node?.name || item.goal?.name,
      late:item.node && hasWorkItemRisk(item.node,'overdue'),
      description:descriptions.join('，')
    }
  })
  const dated=rows.filter(row=>row.marks.length)
  const open=rows.filter(row=>row.part!=='done' && row.part!=='past')
  const history=dated.filter(row=>row.part==='done' || row.part==='past')
  const firstMark=(row:typeof rows[number])=>row.marks[0]?.from
  history.sort((a,b)=>compareOptionalDates(firstMark(a),firstMark(b)))
  // 第一次放大优先看下一件事。只有历史排期时，缩放到记录密集的日期。
  const next=open.find(row=>row.part==='upcoming')
  const dates=dated.map(row=>row.marks[0].from).sort()
  const focus=next?.node ? (next.startsNext?next.node.planStart:next.node.planEnd) : next?.goal?.targetDate
  return {open,history,first,last,focus:focus || dates[Math.floor(dates.length/2)]}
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
  const crossYear=start.slice(0,4)!==end.slice(0,4)
  // 周刻度可以容纳月份时分两层读。更长的项目保留稀疏的完整日期，避免逐月铺满整张图。
  const months:{date:string;left:number;width:number;label:string}[]=[]
  if (!daily && dayWidth*28>=86) {
    let cursor=start
    while (cursor && cursor<=end) {
      const next=addDays(cursor.slice(0,8)+'01',32).slice(0,8)+'01'
      if (next<=cursor) break
      const left=position(cursor)
      const size=Math.min(100,position(next))-left
      const label=(crossYear?cursor.slice(0,4)+'年':'')+Number(cursor.slice(5,7))+'月'
      if (size*width/100>=(crossYear?83:44)) months.push({date:cursor,left,width:size,label})
      cursor=next
    }
  }
  const visibleMonths=new Set(months.map(month=>month.date.slice(0,7)))
  // 贴边的标签会向内移动，按实际显示的位置为今天留出空间。
  const todayLabel=visibleMonths.has(today.slice(0,7)) ? Number(today.slice(8))+'日' : shortDate(today)
  const todayWidth=months.length ? (todayLabel.includes('/')?74:64) : 44
  const inset=(center:number,size:number)=>{
    const edge=size/2+3
    return Math.max(edge,Math.min(center*width/100,width-edge))
  }
  const todayCenter=todayX!=null ? inset(todayX,todayWidth) : undefined
  const todayTick=todayCenter==null?undefined:{left:todayCenter*100/width,label:todayLabel,width:todayWidth}
  let previousRight=-Infinity
  // 周刻度从周一开始，长项目按可用宽度抽样，不逐日生成 DOM。
  const monday=weekStart(start)
  const weekdayIndex=daysBetween(monday,start)
  const offset=step%7===0 ? (7-weekdayIndex)%7 : 0
  for(let i=offset;i<count;i+=step) {
    const date=addDays(start,i)
    const isToday=today===date
    let left=position(date,0.5)
    const week=weekday(date)
    if (!daily) {
      const center=inset(left,44)
      if (todayCenter!=null && Math.abs(center-todayCenter)<todayWidth/2+26) continue
      if (center-22<previousRight+4) continue
      previousRight=center+22
      left=center*100/width
    }
    const inMonth=visibleMonths.has(date.slice(0,7))
    const shortDay=daily && dayWidth<49 && i!==0 && !date.endsWith('-01') && week!=='周一'
    ticks.push({
      date,left,
      label:inMonth ? Number(date.slice(8))+'日' : shortDay ? date.slice(8) : shortDate(date),
      sub:isToday?'今天':daily?week:crossYear && !months.length?date.slice(0,4):'',
      weekend:daily && (week==='周六' || week==='周日'),isToday
    })
  }
  function markStyle(mark:Mark) {
    const instant=!mark.to
    const actual=mark.kind==='running' || mark.kind==='actual'
    const left=position(mark.from,instant || actual?0.5:0)
    return {left:left+'%',width:mark.to?(position(mark.to,actual || mark.kind==='overdue'?0.5:1)-left)+'%':undefined}
  }
  // 用重复背景绘制纵线和周末底色，使每个任务的元素数量与排期跨度无关。
  const grid={
    '--spacing':step*dayWidth+'px',
    '--origin':daily?'0px':(offset+0.5)*dayWidth+'px',
    '--week':7*dayWidth+'px',
    '--monday':-weekdayIndex*dayWidth+'px'
  }
  return {start,count,ticks,months,todayX,todayTick,daily,markStyle,position,grid}
}
