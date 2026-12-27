// Liniendiagramme in Prozentkoordinaten. Ohne Zugriff auf die Seite, deshalb auch in Tests nutzbar.
import {escape,format,number} from './markup.js'

const DAY=86400000
const MONTH=30.4375*DAY
// Ab diesen Spannen in Tagen stehen Jahre oder Monate an der Zeitachse, darunter Handelstage.
const YEARS=550
const MONTHS=62
// Mindestabstand der Beschriftungen in Prozent der Breite.
const SPACING=14.5
const PARTS=4
const STEPS=[1,2,2.5,5,10]
const TOLERANCE=1e-9
const PERIOD=/^(\d{4})(?:-(?:Q([1-4])|(\d\d)(?:-(\d\d))?))?$/
const round=value=>Math.round(value*100)/100

/** Beginn eines Jahres, Quartals, Monats oder Tages. Andere Angaben ergeben NaN. */
export function startOf(time){
  const [,year,quarter,month=1,day=1]=PERIOD.exec(time)??[]
  return year?Date.UTC(year,quarter?quarter*3-3:month-1,day):NaN
}
/** Runde Teilstriche, die alle Werte einschließen. */
export function scale(low,high){
  if(low===high){
    const room=Math.max(Math.abs(low)*.05,.5)
    return scale(low-room,high+room)
  }
  const raw=(high-low)/PARTS
  const digits=Math.floor(Math.log10(raw)+TOLERANCE)
  const factor=STEPS.find(step=>step*10**digits>=raw*(1-TOLERANCE))
  const step=factor*10**digits
  const decimals=Math.max(0,(factor===2.5?1:factor===10?-1:0)-digits)
  const first=Math.floor(low/step+TOLERANCE),last=Math.ceil(high/step-TOLERANCE)
  return {ticks:Array.from({length:last-first+1},(_,i)=>+((first+i)*step).toFixed(decimals)),decimals}
}
/** Monate je Zeitraum. Tageswerte haben durch Wochenenden keinen festen Takt. */
const rhythm=time=>time.length>7?Infinity:time.includes('Q')?3:time.length===4?12:1
const isGap=(before,after)=>Math.round((after.at-before.at)/MONTH)>rhythm(after.time)
function trace(points,steps){
  if(steps)return 'M0 '+points[0].y+points.slice(1).map(p=>'H'+p.x+'V'+p.y).join('')+'H100'
  return points.map((p,i)=>{
    const starts=!i||isGap(points[i-1],p)
    const ends=i===points.length-1||isGap(p,points[i+1])
    return (starts?'M':'L')+p.x+' '+p.y+(starts&&ends?'h0':'')
  }).join('')
}
/** Setzt datierte Werte maßstäblich in den Rahmen, den `frame` aus Tiefst- und Höchstwert ableitet. */
function place(points,{steps,end},frame){
  const known=points.map(p=>({...p,at:startOf(p.time)})).filter(p=>!Number.isNaN(p.at))
  const from=known[0]?.at,to=Math.max(known.at(-1)?.at,startOf(end)||0)
  if(!(to>from))return null
  const values=known.map(p=>p.value)
  const {top,bottom,...axis}=frame(Math.min(...values),Math.max(...values))
  const x=at=>round((at-from)/(to-from)*100),y=value=>round((top-value)/(top-bottom)*100)
  const placed=known.map(p=>({...p,x:x(p.at),y:y(p.value)}))
  return {...axis,points:placed,path:trace(placed,steps),end:{x:100,y:placed.at(-1).y},from,to,x,y}
}
function dates({from,to,points}){
  const days=(to-from)/DAY,[first,last]=[from,to].map(at=>new Date(at))
  const year=first.getUTCFullYear(),years=last.getUTCFullYear()-year
  if(days>YEARS)return Array.from({length:years+1},(_,i)=>({at:Date.UTC(year+i),label:String(year+i)}))
  if(days<=MONTHS)return points.map(({at})=>({at,label:format(at,{day:'numeric',month:'short'})}))
  const style={month:'short',...(years&&{year:'2-digit'})}
  return Array.from({length:Math.ceil(days/28)+1},(_,i)=>Date.UTC(year,first.getUTCMonth()+i)).map(at=>({at,label:format(at,style)}))
}
function columns(view){
  const marks=dates(view).filter(({at})=>at>=view.from&&at<=view.to)
  return marks.reduce((kept,{at,label})=>{
    const x=view.x(at)
    return kept.length&&x-kept.at(-1).x<SPACING?kept:[...kept,{x,label}]
  },[])
}
/** Vollständiges Diagramm als Zahlen: Werte, Linie, waagerechte Teilstriche und Zeitachse. */
export function layout(points,{steps=false,end}={}){
  const view=place(points,{steps,end},(low,high)=>{
    const {ticks,decimals}=scale(low,high)
    return {top:ticks.at(-1),bottom:ticks[0],ticks,decimals}
  })
  return view&&{...view,rows:view.ticks.map(value=>({value,y:view.y(value)})),columns:columns(view)}
}
/** Platz des Werts unter dem Zeiger. Bei Stufen zählt der geltende Wert. */
export function nearest(points,x,steps=false){
  if(steps)return Math.max(0,points.findLastIndex(p=>p.x<=x))
  return points.reduce((best,p,i)=>Math.abs(p.x-x)<Math.abs(points[best].x-x)?i:best,0)
}

const picture=(name,body)=>`<svg class="graph ${name}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`
const path=(name,d)=>`<path class="${name}" d="${d}"/>`
// Ein kurzer Strich mit runden Enden bleibt auch im verzerrten Koordinatensystem ein Kreis.
const spot=({x,y})=>`M${x} ${y}h.01`
/** Diagramm mit Achsen. `describe` liefert zu einem Wert Zahl und Zeitraum als Text. */
export function chart(points,{steps=false,end,unit='',describe}){
  const view=layout(points,{steps,end})
  if(!view)return ''
  const last=view.points.length-1
  const zero=view.rows.find(row=>row.value===0&&row.y<100)
  const lines=path('grid',view.rows.map(row=>'M0 '+row.y+'H100').join(''))+(zero?path('zero','M0 '+zero.y+'H100'):'')
  return `<div class="chart">
    <div class="yaxis" aria-hidden="true">${view.rows.map(row=>`<span style="top:${row.y}%">${number(row.value,view.decimals)+unit}</span>`).join('')}</div>
    <div class="plotarea">${picture('',lines+path('line',view.path)+path('halo',spot(view.end))+path('end',spot(view.end)))}
      <i class="crosshair"></i><i class="marker"></i><div class="tip"><b></b><span></span></div>
      <input type="range" min="0" max="${last}" value="${last}" aria-label="Zeitpunkt" aria-valuetext="${escape(describe(view.points[last]).join(' · '))}"></div>
    <div class="xaxis" aria-hidden="true">${view.columns.map(({x,label})=>`<span style="left:${x}%">${label}</span>`).join('')}</div></div>`
}

const MARGIN=1/8
const airy=(low,high)=>{
  const room=(high-low)*MARGIN||1
  return {top:high+room,bottom:low-room}
}
/** Kurzverlauf ohne Achsen. Mit `area` füllt ein Farbverlauf dieses Namens die Fläche. */
export function sparkline(points,{steps=false,end,area=''}={}){
  const view=place(points,{steps,end},airy)
  if(!view)return ''
  if(!area)return picture('spark',path('line',view.path)+path('end',spot(view.end)))
  return picture('area',`<defs><linearGradient id="g${area}" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".24"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>
    <path d="${view.path}L100 100H0Z" fill="url(#g${area})"/>${path('line',view.path)}`)
}
