import test from 'node:test'
import assert from 'node:assert/strict'
import {historyPanel} from '../public/history.js'
import {economyStrip,indicatorTiles,seriesOf,worldPanel} from '../public/world.js'

const text=html=>html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ')
const months=(values,extra={})=>values.map((value,i)=>({time:'2026-'+String(i+1).padStart(2,'0'),value,...extra}))
const policy={fx:'USD',metric:'policy',asOf:'2026-12-21',provider:'BIS',url:'https://data.bis.org/US',points:[
  {time:'2022-01-03',value:.125},{time:'2022-03-17',value:.375},{time:'2026-12-10',value:4.125}
]}
const data={
  global:[
    policy,
    {...policy,fx:'JPY',points:policy.points.slice(0,1)},
    {fx:'USD',metric:'cpi',provider:'IWF',url:'https://data.imf.org/CPI',points:months([3,2.9,3.4])},
    {fx:'USD',metric:'cpi',provider:'IWF',url:'https://data.imf.org/alt',points:[{time:'2025-Q4',value:9}]},
    {fx:'USD',metric:'rate',provider:'EZB',url:'https://data.ecb.europa.eu/USD',points:[{time:'2026-12-23',value:1.07},{time:'2026-12-24',value:1.0695}]},
    {fx:'JPY',metric:'rate',provider:'EZB',url:'https://data.ecb.europa.eu/JPY',points:[{time:'2026-12-23',value:173.4},{time:'2026-12-24',value:173.21}]},
    {fx:'EUR',metric:'yield',provider:'OECD via FRED',url:'https://fred.stlouisfed.org/DE',points:months([3.1,3.3],{note:'Bund'})}
  ],
  stats:[
    {geo:'EA21',key:'prc_hicp_minr',label:'Inflation',info:'HVPI zum Vorjahresmonat',series:months([2.1,2.2])},
    {geo:'DE',key:'prc_hicp_minr',label:'Inflation',info:'HVPI zum Vorjahresmonat',series:[...months([2,2.4]),{time:'2026-03',value:2.3,note:'vorläufig'}]},
    {geo:'DE',key:'apro_cpsh1',label:'Weizen',harvest:true,series:[{time:'2026',value:1}]}
  ]
}
const cell=(html,fx,index)=>[...html.match(new RegExp('<tr><th scope="row"><span>[^<]*<img[^>]*>'+fx+'[^]*?</tr>'))[0].matchAll(/<td>([^]*?)<\/td>/g)][index][1]

test('Währungstabelle: jede Zahl öffnet ihren Verlauf',()=>{
  const html=worldPanel(data,'')
  const rate=cell(html,'USD',0)
  assert.match(rate,/<button data-action="history:USD-policy"[^>]*aria-haspopup="dialog"/)
  // Mit der Tastatur erreicht, sagt die Zahl allein nicht, wozu sie gehört.
  assert.match(rate,/title="Verlauf anzeigen: Leitzins · USA"/)
  assert.match(cell(html,'USD',6),/title="Verlauf anzeigen: US-Dollar je Euro"/)
  assert.match(rate,/<svg class="graph spark"/)
  assert.match(text(rate),/4,125 % \+375 Bp am 10\. Dez/)
  assert.match(text(cell(html,'USD',6)),/1,0695 24\. Dez\. · EZB/)
  assert.match(text(cell(html,'EUR',1)),/3,30 % Feb\. 2026 · OECD Bund/)
  assert.match(text(cell(html,'EUR',3)),/2,2 % Feb\. 2026 · Eurostat/)
  assert.equal(cell(html,'EUR',6),'1,0000<small>Basis</small>')
  assert.equal(cell(html,'GBP',0),'–')
  assert.match(html,/laut BIS \(Stand 21\. Dez\.\)/)
  assert.equal(worldPanel(data,'JPY').match(/<th scope="row">/g).length,1)
})
test('Unveränderter Leitzins ergibt eine waagerechte Linie',()=>{
  const html=cell(worldPanel(data,''),'JPY',0)
  assert.match(html,/d="M0 50H100"/)
  assert.match(text(html),/unverändert seit 2022/)
})
test('Die jüngste Reihe gewinnt, unbekannte Reihen bleiben leer',()=>{
  assert.equal(seriesOf(data,'USD','cpi').points.length,3)
  assert.equal(seriesOf(data,'DE','cpi').provider,'Eurostat')
  assert.equal(seriesOf(data,'EU27_2020','cpi'),null)
  assert.equal(seriesOf(data,'EUR','rate'),null)
})
test('Verlauf Leitzins: Stufen, Änderungen und Quelle',()=>{
  const series=seriesOf(data,'USD','policy')
  assert.equal(series.title,'Leitzins · USA')
  const html=historyPanel(series)
  assert.match(html,/class="line" d="M0 [\d.]+H[\d.]+V[\d.]+H[\d.]+V[\d.]+H100"/)
  const rows=[...html.matchAll(/<tr><th scope="row">([^]*?)<\/tr>/g)].map(([,row])=>text(row).trim())
  assert.deepEqual(rows,['ab 10.12.2026 4,125 % +375 Bp','ab 17.03.2022 0,375 % +25 Bp','Anfang 2022 0,125 % –'])
  assert.match(text(html),/Höchster Wert 4,125 % \(ab 10\.12\.2026\), niedrigster 0,125 % \(Anfang 2022\)/)
  assert.match(text(html),/Mitte der Zielspanne/)
  assert.match(html,/href="https:\/\/data\.bis\.org\/US"/)
  assert.match(html,/aria-valuetext="4,125 % · ab 10\.12\.2026"/)
})
test('Verlauf Preise: Zeiträume und Statuszeichen',()=>{
  const html=historyPanel(seriesOf(data,'DE','cpi'))
  assert.match(text(html),/März 2026 2,3 % vorläufig/)
  assert.match(text(html),/HVPI zum Vorjahresmonat/)
  // Ein Vermerk, der für die ganze Reihe gilt, steht nur einmal.
  const bond=historyPanel(seriesOf(data,'EUR','yield'))
  assert.equal(bond.match(/Bund</g).length,1)
  assert.match(text(bond),/OECD via FRED öffnen/)
})
test('Verlauf Wechselkurs: vier Nachkommastellen, Achse ohne Prozentzeichen',()=>{
  const series=seriesOf(data,'USD','rate')
  assert.equal(series.title,'US-Dollar je Euro')
  const html=historyPanel(series)
  assert.match(text(html),/24\.12\.2026 1,0695/)
  assert.match(html,/<span style="top:0%">1,07\d*</)
  assert.match(text(cell(worldPanel(data,''),'JPY',6)),/ 173,21 24\. Dez/)
})
test('Ein einzelner Wert erscheint ohne Diagramm',()=>{
  const html=historyPanel({...seriesOf(data,'USD','cpi'),points:months([3])})
  assert.doesNotMatch(html,/<input|class="chart"/)
  assert.match(text(html),/nur ein Wert/)
})
test('Kurzleiste und Kennzahlen führen zum selben Verlauf',()=>{
  const german=economyStrip(data,'DE')
  assert.match(german,/data-action="history:EUR-yield"/)
  assert.match(german,/data-action="history:DE-cpi"/)
  assert.doesNotMatch(german,/Weizen/)
  const us=economyStrip(data,'USD')
  assert.match(text(us),/Leitzins 4,125 % seit 10\. Dez/)
  assert.doesNotMatch(us,/history:USD-rate/)
  const tiles=indicatorTiles(data,'DE')
  assert.match(tiles,/data-action="history:DE-cpi"[^>]*title="Verlauf anzeigen: Inflation · Deutschland"/)
  assert.match(text(tiles),/Inflation 2,3 % März 2026 vorläufig HVPI zum Vorjahresmonat Feb\. 2026 · 2,4 %/)
  assert.equal(indicatorTiles(data,'EU27_2020'),'')
})
test('Verlauf: Texte der Anbieter bleiben Text',()=>{
  const bad='<img src=x>'
  const spoiled={
    global:data.global.map(d=>({...d,provider:bad,asOf:bad,points:d.points.map(p=>({...p,time:p.time+bad,note:bad}))})),
    stats:data.stats.map(d=>({...d,info:bad,series:d.series.map(p=>({...p,time:p.time+bad,note:bad}))}))
  }
  const pages=[worldPanel(spoiled,''),economyStrip(spoiled,'DE'),economyStrip(spoiled,'USD'),indicatorTiles(spoiled,'DE'),
    ...['policy','cpi','rate'].map(key=>historyPanel(seriesOf(spoiled,'USD',key))),historyPanel(seriesOf(spoiled,'DE','cpi'))]
  for(const html of pages){
    assert.ok(!html.includes(bad))
    assert.ok(html.includes('&lt;img'))
  }
})
