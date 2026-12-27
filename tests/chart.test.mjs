import test from 'node:test'
import assert from 'node:assert/strict'
import {chart,layout,nearest,scale,sparkline,startOf} from '../public/chart.js'

const months=(from,count,value=i=>i)=>Array.from({length:count},(_,i)=>({time:new Date(Date.UTC(from,i)).toISOString().slice(0,7),value:value(i)}))
const days=(from,count,value=i=>i)=>Array.from({length:count},(_,i)=>new Date(Date.parse(from)+i*864e5)).filter(d=>d.getUTCDay()%6).map((d,i)=>({time:d.toISOString().slice(0,10),value:value(i)}))
const labels=view=>view.columns.map(c=>c.label)

test('Zeitangaben: Jahr, Quartal, Monat und Tag beginnen am ersten Tag',()=>{
  assert.equal(startOf('2025'),Date.UTC(2025,0,1))
  assert.equal(startOf('2026-Q3'),Date.UTC(2026,6,1))
  assert.equal(startOf('2026-11'),Date.UTC(2026,10,1))
  assert.equal(startOf('2026-12-24'),Date.UTC(2026,11,24))
  for(const time of ['','heute','2026-Q5','2026-11<b>'])assert.ok(Number.isNaN(startOf(time)),time)
})
test('Teilstriche sind runde Werte und schließen alle Beobachtungen ein',()=>{
  assert.deepEqual(scale(2.4,9.1),{ticks:[2,4,6,8,10],decimals:0})
  assert.deepEqual(scale(0,9),{ticks:[0,2.5,5,7.5,10],decimals:1})
  assert.deepEqual(scale(0,.4),{ticks:[0,.1,.2,.3,.4],decimals:1})
  assert.deepEqual(scale(1.0512,1.0987),{ticks:[1.04,1.06,1.08,1.1],decimals:2})
  assert.deepEqual(scale(-1.2,3.4),{ticks:[-2,0,2,4],decimals:0})
  assert.deepEqual(scale(6712,7034).ticks,[6700,6800,6900,7000,7100])
})
test('Unveränderte Werte liegen in der Mitte einer lesbaren Achse',()=>{
  for(const value of [0,2,6000]){
    const {ticks}=scale(value,value)
    assert.ok(ticks.length>=3&&ticks[0]<value&&ticks.at(-1)>value,String(value))
  }
})
test('Die Zeitachse ist maßstäblich',()=>{
  const view=layout([{time:'2026-01',value:1},{time:'2026-02',value:2},{time:'2026-12',value:3}])
  assert.deepEqual(view.points.map(p=>p.x),[0,9.28,100])
  assert.ok(view.points[0].y>view.points[2].y)
})
test('Fehlende Monate unterbrechen die Linie, Wochenenden nicht',()=>{
  const gap=months(2025,12).filter(p=>p.time!=='2025-10')
  assert.equal(layout(gap).path.match(/M/g).length,2)
  assert.equal(layout(months(2025,12)).path.match(/M/g).length,1)
  assert.equal(layout(days('2026-12-01',24)).path.match(/M/g).length,1)
  // Ein einzelner Wert zwischen zwei Lücken bleibt als Punkt sichtbar.
  const alone=months(2025,12).filter(p=>!['2025-06','2025-08'].includes(p.time))
  assert.match(layout(alone).path,/M[\d.]+ [\d.]+h0M/)
  const quarters=['2025-Q3','2026-Q1','2026-Q2'].map((time,value)=>({time,value}))
  assert.equal(layout(quarters).path.match(/M/g).length,2)
})
test('Leitzinsen gelten als Stufen bis zum Datenstand',()=>{
  const points=[{time:'2026-01-01',value:4},{time:'2026-07-02',value:3}]
  const {path,points:[,cut],end}=layout(points,{steps:true,end:'2026-12-31'})
  assert.equal(cut.x,50)
  assert.equal(path,'M0 0H50V100H100')
  assert.deepEqual(end,{x:100,y:cut.y})
})
test('Beschriftung der Zeitachse: Jahre, Monate oder Handelstage',()=>{
  assert.deepEqual(labels(layout(months(2022,59))),['2022','2023','2024','2025','2026'])
  assert.deepEqual(labels(layout(days('2026-08-20',127))),['Sep','Okt','Nov','Dez'])
  // Über den Jahreswechsel hinweg gehört das Jahr dazu.
  assert.ok(labels(layout(months(2025,19).slice(3))).every(label=>/\d\d$/.test(label)))
  const month=layout(days('2026-11-24',31))
  assert.equal(labels(month)[0],'24. Nov.')
  assert.ok(month.columns.every(c=>month.points.some(p=>p.x===c.x)))
  for(const view of [month,layout(days('2026-12-17',8)),layout(months(2022,59)),layout(months(2025,19))]){
    const gaps=view.columns.slice(1).map((c,i)=>c.x-view.columns[i].x)
    assert.ok(Math.min(...gaps)>=14,JSON.stringify(view.columns))
  }
})
test('Unbekannte Zeitangaben entfallen, unter zwei Werten gibt es kein Diagramm',()=>{
  const known={time:'2026-01',value:1}
  assert.equal(layout([known]),null)
  assert.equal(layout([known,known]),null)
  assert.equal(layout([known,{time:'bald',value:2}]),null)
  assert.equal(chart([known],{describe:()=>['','']}),'')
  assert.equal(sparkline([known]),'')
})
test('Zeiger: nächster Wert, bei Stufen der geltende',()=>{
  const points=[{x:0},{x:40},{x:100}]
  assert.equal(nearest(points,19),0)
  assert.equal(nearest(points,21),1)
  assert.equal(nearest(points,99),2)
  assert.equal(nearest(points,39,true),0)
  assert.equal(nearest(points,40,true),1)
  assert.equal(nearest(points,-3,true),0)
})
test('Diagramm: Achsen, Nulllinie und Regler für die Tastatur',()=>{
  const html=chart(months(2025,12,i=>i-3),{unit:' %',describe:p=>[p.value,'"im" '+p.time]})
  assert.match(html,/>-5 %</)
  assert.match(html,/class="zero"/)
  assert.match(html,/<input type="range" min="0" max="11" value="11"[^>]*aria-valuetext="8 · &quot;im&quot; 2025-12"/)
  assert.doesNotMatch(chart(months(2025,12),{describe:()=>['','']}),/class="zero"/)
})
test('Kurzverlauf nutzt die volle Höhe und bleibt für Vorlesehilfen stumm',()=>{
  const html=sparkline(months(2025,3))
  assert.match(html,/^<svg class="graph spark"[^>]*aria-hidden="true"/)
  assert.match(html,/d="M0 90L[\d.]+ 50L100 10"/)
  assert.match(sparkline(months(2025,3,()=>4)),/d="M0 50L[\d.]+ 50L100 50"/)
})
