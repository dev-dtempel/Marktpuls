import test from 'node:test'
import assert from 'node:assert/strict'
import {change,dayKey,defaultDay,eventDays,findEvents,health,holidayLabel,inCurrencies,lastMove,nextEvents} from '../public/logic.js'

const at=text=>Date.parse(text)
const event=(time,impact,title=time)=>({time:at(time),impact,title})
const wednesday=[
  event('2026-12-30T08:00+01:00','Low'),event('2026-12-30T09:00+01:00','Low'),
  event('2026-12-30T09:00+01:00','Low'),event('2026-12-30T10:00+01:00','Low'),
  event('2026-12-30T10:00+01:00','Low'),event('2026-12-30T15:45+01:00','Low'),
  event('2026-12-30T16:30+01:00','Medium'),event('2026-12-30T20:00+01:00','High','FOMC')
]

test('Renditen ändern sich in Basispunkten, Kurse in Prozent',()=>{
  assert.deepEqual(change(4.92,5.02,true),{value:10,unit:'Bp',decimals:0})
  assert.deepEqual(change(5,4.999,true),{value:0,unit:'Bp',decimals:0})
  const price=change(200,210,false)
  assert.equal(price.unit,'%')
  assert.equal(price.value.toFixed(6),'5.000000')
})

test('Wichtiger Abendtermin bleibt trotz voller Tagesliste sichtbar',()=>{
  const {shown,more}=nextEvents(wednesday,at('2026-12-30T07:00+01:00'))
  assert.equal(shown.length,5)
  assert.equal(shown.at(-1).title,'FOMC')
  assert.equal(more,3)
  assert.deepEqual(shown,shown.toSorted((a,b)=>a.time-b.time))
})
test('Am Nachmittag verschwinden erledigte Termine',()=>{
  const {shown,more}=nextEvents(wednesday,at('2026-12-30T16:40+01:00'))
  assert.deepEqual(shown.map(e=>e.impact),['Medium','High'])
  assert.equal(more,0)
})
test('Ein vergangener Tag zeigt weiterhin seine Termine',()=>{
  assert.equal(nextEvents(wednesday,at('2026-12-31T12:00+01:00')).shown.length,5)
})

test('Standardtag folgt dem nächsten Termin und springt am Wochenende nicht zurück',()=>{
  const events=[event('2026-12-28T00:50+01:00','Low'),...wednesday,event('2026-12-31T16:30+01:00','Low')]
  const days=eventDays(events,[{date:'2027-01-01',currency:'USD'}])
  assert.deepEqual(days,['2026-12-28','2026-12-30','2026-12-31','2027-01-01'])
  assert.equal(defaultDay(days,events,at('2026-12-27T14:00+01:00')),'2026-12-28')
  assert.equal(defaultDay(days,events,at('2026-12-30T21:00+01:00')),'2026-12-31')
  assert.equal(defaultDay(days,events,at('2026-12-31T18:00+01:00')),'2027-01-01')
  assert.equal(defaultDay(days,events,at('2027-01-02T12:00+01:00')),'2027-01-01')
  assert.equal(defaultDay([],[],at('2027-01-02T12:00+01:00')),'')
})
test('Tagesgrenzen gelten in der angegebenen Zeitzone',()=>{
  assert.equal(dayKey(at('2026-12-27T23:50Z')),'2026-12-28')
  assert.equal(dayKey(at('2026-12-27T20:00Z'),'Pacific/Auckland'),'2026-12-28')
})

test('Suche findet Termine nach Titel, Originaltitel, Währung und Land, offene zuerst',()=>{
  const named=(time,title,original,currency)=>({time:at(time),impact:'Low',title,original,currency})
  const events=[
    named('2026-12-28T10:00+01:00','Verbraucherpreise','CPI','CHF'),named('2026-12-29T10:00+01:00','Verbraucherpreise','CPI','USD'),
    named('2026-12-30T10:00+01:00','Verbraucherpreise','CPI','EUR'),named('2026-12-30T20:00+01:00','FOMC-Sitzungsprotokoll','FOMC Meeting Minutes','USD')
  ]
  const names={USD:'USA',CHF:'Schweiz',EUR:'Euroraum'}
  const now=at('2026-12-29T12:00+01:00')
  const find=(query,limit)=>findEvents(events,query,now,names,limit)
  assert.deepEqual(find('cpi').shown.map(e=>e.currency),['EUR','USD','CHF'])
  assert.deepEqual(find('meeting').shown.map(e=>e.title),['FOMC-Sitzungsprotokoll'])
  assert.deepEqual(find('schweiz').shown.map(e=>e.currency),['CHF'])
  assert.deepEqual(find('usd').shown.map(e=>e.title),['FOMC-Sitzungsprotokoll','Verbraucherpreise'])
  assert.deepEqual([find('preise',2).shown.length,find('preise',2).more],[2,1])
  assert.deepEqual(find('gold'),{shown:[],more:0})
  assert.deepEqual(find(''),{shown:[],more:0})
})

test('Status unterscheidet Normalbetrieb, Teilausfall, Totalausfall und Alter',()=>{
  const now=at('2026-12-27T14:00+01:00')
  const good={id:'a',at:now},bad={id:'b',at:now-1,error:'HTTP 500'},link={id:'c',at:null}
  assert.equal(health({sources:[good,link],at:now},now).level,'ok')
  assert.deepEqual(health({sources:[good,bad],at:now},now),{level:'warn',failed:1})
  assert.equal(health({sources:[bad,link],at:now},now).level,'down')
  assert.equal(health({sources:[good],at:now-3*864e5},now).level,'old')
  assert.equal(health({sources:[good],at:now-3*864e5,pending:true},now).level,'busy')
  assert.equal(health({sources:[link],at:0,pending:true},now).level,'busy')
  assert.equal(health({sources:[link],at:0},now).level,'down')
})

test('Bankfeiertage werden je Tag zusammengefasst, Euroländer genannt',()=>{
  const holidays=[
    {date:'2027-01-01',currency:'EUR',region:'FR'},{date:'2027-01-01',currency:'USD',region:''},
    {date:'2027-01-01',currency:'EUR',region:'DE'},{date:'2026-12-31',currency:'EUR',region:'DE'}
  ]
  assert.equal(holidayLabel(holidays,'2027-01-01'),'Bankfeiertag: EUR (FR, DE), USD')
  assert.equal(holidayLabel(holidays,'2026-12-31'),'Bankfeiertag: EUR (DE)')
  assert.equal(holidayLabel(holidays,'2026-12-30'),'')
})
test('Währungsfilter lässt übergreifende Termine stehen',()=>{
  assert.equal(inCurrencies('USD',[]),true)
  assert.equal(inCurrencies('USD',['EUR']),false)
  assert.equal(inCurrencies('EUR',['EUR','JPY']),true)
  assert.equal(inCurrencies('CNH',['CNY']),true)
  assert.equal(inCurrencies('All',['EUR']),true)
})
test('Letzte Zinsänderung nennt Richtung und Tag',()=>{
  const points=[{time:'2026-10-29',value:2.5},{time:'2026-12-10',value:2.75}]
  assert.deepEqual(lastMove(points),{value:25,unit:'Bp',decimals:0,time:'2026-12-10'})
  assert.equal(lastMove(points.slice(1)),null)
})
