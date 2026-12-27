import test from 'node:test'
import assert from 'node:assert/strict'
import {harvestPanel} from '../public/harvest.js'
import {emblem,trend} from '../public/markup.js'
import {sources} from '../feeds.mjs'

test('Alle Anbieter haben ein lokales Textkürzel',()=>{
  for(const {id} of sources)assert.match(emblem(id),/^<span [^>]+>[A-Z]{2,4}<\/span>$/)
  assert.match(emblem('ecb'),/>EZB</)
  assert.doesNotMatch(emblem('"><img>'),/<img/)
})

const land=(name,tons,prior,extra={})=>({iso:'cn',name,tons,prior,...extra})
const fao=(code,label,year,total,extra={})=>({code,label,year,priorYear:year-1,total,top:[land('China',total/4,total/5,{area:23e6,yield:5900})],...extra})
const usda=(code,label,year,priorYear,stage,total,priorTotal)=>({code,label,year,priorYear,stage,released:'2026-12-10',total,priorTotal,top:[land('China',total/4,null)]})
const harvest={at:Date.parse('2026-12-27T12:00Z'),data:[fao('15','Weizen',2024,800e6),fao('15','Weizen',2023,790e6),fao('656','Kaffee',2024,11e6)]}
const outlook=[usda('15','Weizen','2026/27','2025/26','Prognose',829.2e6,843.8e6),usda('15','Weizen','2025/26','2024/25','Schätzung',843.8e6,799e6)]
const view=options=>harvestPanel({harvest,outlook,crop:'15',year:'',...options})
const text=html=>html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ')

test('Ernte: Vorgabe ist das jüngste FAO-Jahr, Prognosen stehen zur Wahl',()=>{
  const html=view()
  assert.deepEqual([...html.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)/g)].map(([,value,label])=>[value,label]),[
    ['2026/27','Prognose 2026/27'],['2025/26','Schätzung 2025/26'],['2024','Ernte 2024'],['2023','Ernte 2023']
  ])
  assert.match(html,/<option value="2024" selected>/)
  assert.match(text(html),/Weizen · 2024 Welternte 800,00 Mio\. t/)
  assert.match(html,/data-action="harvest:2026\/27"[^>]*>USDA-Prognose 2026\/27: -1,7 %/)
  assert.match(html,/class="rank">1</)
  assert.match(html,/23,00 Mio\. ha/)
})
test('Ernte: die Prognose des USDA ist kein Ranking und nennt die Länderauswahl',()=>{
  const html=view({year:'2026/27'})
  assert.match(text(html),/Weizen · Prognose 2026\/27 Welternte 829,20 Mio\. t \(-1,7 % zu 2025\/26\)/)
  assert.doesNotMatch(html,/class="rank"|Ertrag|FAOSTAT-Prognose/)
  assert.match(text(html),/kein vollständiges Ranking/)
  assert.match(text(html),/Bericht vom 10\. Dezember 2026\. /)
  assert.match(html,/wasde-report/)
  assert.match(text(html),/China 207,30 Mio\. t 25,0 % – –/)
})
test('Ernte: kleine Kulturen zeigen drei Nachkommastellen, ohne Prognose fehlt der Verweis',()=>{
  const html=view({crop:'656'})
  assert.match(text(html),/Kaffee · 2024 Welternte 11,000 Mio\. t/)
  assert.doesNotMatch(html,/USDA-Prognose/)
  // Die USDA führt keinen Kaffee, dort zählt die erste Kultur der Liste.
  assert.match(text(view({crop:'656',year:'2026/27'})),/Weizen · Prognose/)
})
test('Veränderung: Farbe nur bei sichtbarer Bewegung',()=>{
  assert.match(trend(2.6),/positive.*\+2,6 %/)
  assert.match(trend(-0.06),/negative.*-0,1 %/)
  for(const v of [0,0.04,-0.04])assert.equal(trend(v),'<span class="change">0,0 %</span>')
  assert.equal(trend(null),'–')
})
test('Ernte: Laden, Ausfall und gespeicherte Daten sind unterscheidbar',()=>{
  assert.match(view({harvest:undefined}),/werden geladen/)
  assert.match(view({harvest:{error:'HTTP 503'},outlook:[]}),/Keine Welterntedaten verfügbar/)
  const fallback=view({harvest:{error:'HTTP 503'}})
  assert.match(fallback,/FAOSTAT ist nicht erreichbar/)
  assert.match(fallback,/<option value="2026\/27" selected>/)
  assert.match(view({harvest:{...harvest,error:'HTTP 503'}}),/Gespeicherte Daten vom 27\.12\.2026/)
  assert.match(text(view({year:'2026/27',outlook:outlook.map(r=>({...r,stale:true}))})),/Prognose 2026\/27 · Cache/)
})
test('Ernte: Texte der Anbieter bleiben Text',()=>{
  const bad='<img src=x>'
  const html=view({harvest:{...harvest,data:[{...fao('15',bad,2024,800e6),totalNote:bad,top:[land(bad,1,2,{tonsNote:bad})]}]},outlook:[]})
  assert.ok(!html.includes(bad))
  const spoiled=outlook.map(r=>({...r,year:r.year+bad,priorYear:r.priorYear+bad,stage:r.stage+bad,label:r.label+bad}))
  for(const year of ['',spoiled[0].year]){
    const page=view({outlook:spoiled,year})
    assert.ok(!page.includes(bad))
    assert.ok(page.includes('&lt;img'))
  }
})
