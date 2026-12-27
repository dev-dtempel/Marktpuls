import test from 'node:test'
import assert from 'node:assert/strict'
import {rankings} from '../harvest.mjs'
import {outlook,outlookJob} from '../outlook.mjs'

const head='Area Code,Area Code (M49),Area,Item Code,Element Code,Unit,Y2023,Y2023F,Y2024,Y2024F'
const farm=(area,m49,name,item,tons)=>`"${area}","'${m49}","${name}","${item}","5510","t",${tons},A,${tons*2},A`

test('FAOSTAT liefert auch Reis, Soja, Kaffee, Kakao und Baumwolle, andere Kulturen bleiben draußen',()=>{
  const rows=['27','236','656','661','328','999'].flatMap(item=>[farm(5000,'001','World',item,50),farm(21,'076','Brazil',item,20)])
  const result=rankings([head,...rows].join('\n'))
  assert.deepEqual(result.map(r=>r.label),['Reis','Sojabohnen','Kaffee','Kakao','Baumwolle'])
  assert.deepEqual(result[0].top.map(c=>[c.name,c.tons,c.prior]),[['Brasilien',40,20]])
  assert.equal(result[0].priorYear,2023)
})

const wheat='World Wheat Supply and Use',cotton='World Cotton Supply and Use',rice='World Rice Supply and Use  (Milled Basis)'
const columns='WasdeNumber,ReportDate,ReportTitle,Attribute,ReliabilityProjection,Commodity,Region,MarketYear,ProjEstFlag,AnnualQuarterFlag,Value,Unit,ReleaseDate'
const TONS='Million Metric Tons',BALES='Million 480-Pound Bales'
const figure=(title,region,year,value,unit=TONS,attribute='Production')=>
  ['678','December 2026',title,attribute,'','X',region,...year.split(' '),...(year.includes(' ')?[]:['']),'Annual',value,unit,'2026-12-10'].map(v=>'"'+v+'"').join(',')
const years=(title,region,values,unit)=>['2024/25','2025/26 Est.','2026/27 Proj.'].map((year,i)=>figure(title,region,year,values[i],unit))
const complete=[wheat,'World Corn Supply and Use',rice,'World Soybean Supply and Use'].flatMap(title=>[
  ...years(title,'World',[780,800,820]),...years(title,'India',[110,118,122])
])
const report=[
  columns,'\ufeff',...complete,...years(cotton,'World',[100,110,120],BALES),...years(cotton,'Brazil',[17,18.75,19],BALES),
  ...years(wheat,'Russia',[81.6,90.3,88]),...years(wheat,'European Union',[121,145,133.8]),...years(wheat,'Japan',['.00','.00','.00']),
  ...years(wheat,'Major Exporters',[314,363,342]),...years(wheat,'World Less China',[658,703,688]),
  figure(wheat,'Russia','2026/27 Proj.',11,TONS,'Ending Stocks')
].filter(line=>line!=='\ufeff').join('\n')

test('USDA: Prognose und Schätzung je Kultur, Ländergruppen zählen nicht als Land',()=>{
  const result=outlook('\ufeff'+report)
  const [next,last]=result.filter(r=>r.code==='15')
  assert.deepEqual([next.year,next.priorYear,next.stage,next.released],['2026/27','2025/26','Prognose','2026-12-10'])
  assert.deepEqual([last.year,last.priorYear,last.stage],['2025/26','2024/25','Schätzung'])
  assert.deepEqual([next.total,next.priorTotal],[820e6,800e6])
  assert.deepEqual(next.top.map(c=>c.name),['Europäische Union','Indien','Russland'])
  assert.deepEqual(next.top.map(c=>c.iso),['eu','in','ru'])
  assert.deepEqual(next.top[2],{iso:'ru',name:'Russland',tons:88e6,prior:90.3e6})
  assert.deepEqual(result.filter(r=>r.stage==='Prognose').map(r=>r.label),['Weizen','Mais','Reis','Sojabohnen','Baumwolle'])
})
test('USDA: nur gültige Wirtschaftsjahre und Berichtstage zählen',()=>{
  const wheatYears=row=>outlook(report+'\n'+row).filter(r=>r.code==='15').map(r=>r.year)
  const next=figure(wheat,'World','2027/28 Proj.',830)
  assert.deepEqual(wheatYears(next),['2027/28','2026/27','2025/26'])
  assert.deepEqual(wheatYears(next.replace('2027/28','2027/<meta http-equiv=refresh>')),['2026/27','2025/26'])
  assert.deepEqual(wheatYears(next.replace('2026-12-10','<b>')),['2026/27','2025/26'])
})
test('USDA: Baumwollballen werden in Tonnen umgerechnet',()=>{
  const [record]=outlook(report).filter(r=>r.code==='328')
  assert.equal(Math.round(record.total/1000),26127)
})
test('USDA: fremde Einheiten und fehlende Tabellen werden abgelehnt',()=>{
  assert.throws(()=>outlook(report.replaceAll(BALES,'Bushels')),/Unvollständiger USDA-Bericht/)
  assert.throws(()=>outlook(columns),/Unvollständiger USDA-Bericht/)
})
test('USDA: der Abruf beginnt beim laufenden Monat und reicht über den Jahreswechsel zurück',()=>{
  const months=outlookJob.url(Date.parse('2027-02-03T00:00Z')).map(url=>url.match(/data-(\d{4}-\d\d)\.csv$/)[1])
  assert.deepEqual(months,['2027-02','2027-01','2026-12','2026-11','2026-10','2026-09'])
})
