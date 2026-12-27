import test from 'node:test'
import assert from 'node:assert/strict'
import {adhoc,companyIds,filings} from '../companies.mjs'
import {jobs,mergeNews} from '../feeds.mjs'

const now=Date.parse('2026-12-27T12:00Z')
/** Antwort der SEC, neueste Meldung zuerst: [Form, Annahme, Punkte]. */
function submissions(rows,{name='NVIDIA CORP',cik='0001045810'}={}){
  const column=pick=>rows.map(pick)
  return JSON.stringify({name,cik,filings:{recent:{
    form:column(([form])=>form),acceptanceDateTime:column(([,time])=>time),filingDate:column(([,time])=>time.slice(0,10)),
    items:column(([,,items=''])=>items),accessionNumber:column((_,i)=>'0001045810-26-'+String(900-i).padStart(6,'0'))
  }}})
}
const titles=rows=>filings(submissions(rows),now).map(n=>n.title)

test('SEC: jede Ereignismeldung der letzten 30 Tage nennt ihren Anlass',()=>{
  assert.deepEqual(titles([
    ['8-K','2026-12-22T21:10:00.000Z','2.02,9.01'],
    ['8-K','2026-12-20T21:10:00.000Z','5.02,8.01'],
    ['8-K','2026-12-19T21:10:00.000Z','9.01'],
    ['8-K','2026-12-18T21:10:00.000Z','6.99'],
    ['8-K','2026-12-17T21:10:00.000Z','1.01,2.01,2.03,3.03,5.01'],
    ['8-K','2026-11-20T21:10:00.000Z','5.07'],
    ['S-8','2026-12-16T21:10:00.000Z']
  ]),[
    'NVIDIA · Geschäftszahlen (8-K)','NVIDIA · Personalien oder Vergütung der Führung, Sonstiges Ereignis (8-K)','NVIDIA · Abschlüsse und Anlagen (8-K)',
    'NVIDIA · Ereignismeldung (8-K)','NVIDIA · Wesentlicher Vertrag, Kauf oder Verkauf von Unternehmensteilen, Neue Finanzverbindlichkeit u. a. (8-K)'
  ])
})
test('SEC: der jüngste Quartals- und Jahresbericht bleibt unabhängig vom Alter sichtbar',()=>{
  const [quarter,annual,...rest]=filings(submissions([
    ['10-Q','2026-11-19T21:30:00.000Z'],['10-Q','2026-08-27T20:30:00.000Z'],['10-K','2026-02-26T21:40:00.000Z'],['10-K','2025-02-26T21:40:00.000Z']
  ]),now)
  assert.deepEqual(rest,[])
  assert.deepEqual([quarter.title,annual.title],['NVIDIA · Quartalsbericht (10-Q)','NVIDIA · Jahresbericht (10-K)'])
  assert.equal(quarter.time,Date.parse('2026-11-19T21:30Z'))
  assert.equal(quarter.url,'https://www.sec.gov/Archives/edgar/data/1045810/000104581026000900/0001045810-26-000900-index.html')
  assert.deepEqual([quarter.source,quarter.category],['sec','Unternehmen'])
})
test('SEC: Insidermeldungen werden je Tag gebündelt und führen zur Liste',()=>{
  const found=filings(submissions([
    ['4','2026-12-22T23:10:00.000Z'],['4','2026-12-22T22:10:00.000Z'],['4','2026-12-21T22:10:00.000Z'],['4','2026-12-18T22:10:00.000Z'],['4','2026-12-18T22:00:00.000Z'],['4','2026-10-01T22:00:00.000Z']
  ]),now)
  assert.deepEqual(found.map(n=>n.title),['NVIDIA · 2 Insidermeldungen (Form 4)','NVIDIA · Insidermeldung (Form 4)','NVIDIA · 2 Insidermeldungen (Form 4)'])
  assert.equal(found[0].time,Date.parse('2026-12-22T23:10Z'))
  // Die Liste endet mit dem Folgetag, damit der Meldetag sicher enthalten ist.
  assert.match(found[0].url,/browse-edgar\?action=getcompany&CIK=0001045810&type=4&dateb=20261223&owner=only/)
  assert.match(found[2].url,/dateb=20261219/)
  assert.match(found[1].url,/000104581026000898/)
  assert.equal(new Set(found.map(n=>n.url)).size,3)
  // Gleichlautende Titel an aufeinanderfolgenden Tagen sind verschiedene Meldungen.
  const story=(source,hours)=>({source,title:'NVIDIA · Insidermeldung (Form 4)',url:'https://example.com/'+source+hours,time:now-hours*3600000})
  assert.equal(mergeNews([story('sec',1),story('sec',20),story('fin',1),story('fin',20)]).length,3)
})
test('SEC: unbekannte Firmen behalten den amtlichen Namen',()=>{
  const [report]=filings(submissions([['10-K','2026-02-26T21:40:00.000Z']],{name:'Example Corp',cik:'0000000042'}),now)
  assert.equal(report.title,'Example Corp · Jahresbericht (10-K)')
  assert.deepEqual(filings(submissions([]),now),[])
})
test('SEC: eine fehlerhafte Zeile verwirft nur sich selbst',()=>{
  const answer=JSON.parse(submissions([
    ['8-K','2026-12-22T21:10:00.000Z'],['8-K','2026-12-21T21:10:00.000Z','8.01'],['4','2026-12-20T21:10:00.000Z'],['4','2026-12-20T20:10:00.000Z'],['4','2026-12-19T20:10:00.000Z']
  ]))
  const {recent}=answer.filings
  recent.items[0]=null
  recent.accessionNumber[2]=undefined
  recent.filingDate[4]='gestern'
  assert.deepEqual(filings(JSON.stringify(answer),now).map(n=>n.title),['NVIDIA · Ereignismeldung (8-K)','NVIDIA · Sonstiges Ereignis (8-K)','NVIDIA · Insidermeldung (Form 4)'])
})
test('SEC: Firmenauswahl aus der Umgebung wird geprüft',()=>{
  const warnings=[],ids=setting=>companyIds(setting,text=>warnings.push(text))
  assert.equal(ids().length,20)
  assert.equal(ids(' ').length,20)
  assert.deepEqual(ids('320193, 0000789019,320193'),['0000320193','0000789019'])
  assert.deepEqual(warnings,[])
  assert.deepEqual(ids('320193,../x,0,12345678901'),['0000320193'])
  assert.equal(warnings.length,1)
  assert.equal(ids('abc').length,20)
  const sec=jobs.filter(job=>job.source==='sec')
  assert.equal(sec.length,20)
  assert.deepEqual([...new Set(sec.map(job=>job.lane))],['sec'])
  assert.ok(sec.every(job=>job.mayBeEmpty))
  assert.ok(sec.every(job=>/^https:\/\/data\.sec\.gov\/submissions\/CIK\d{10}\.json$/.test(job.url)))
})
test('Ad-hoc-Meldungen: Kürzel wird zur Agentur, Titel beginnt mit dem Unternehmen',()=>{
  const item=(title,link)=>`<item><title>${title}</title><link>${link}</link><pubDate>2026-12-23T19:21:00Z</pubDate></item>`
  const page='https://www.finanznachrichten.de/nachrichten-2026-12/1.htm'
  const found=adhoc('<rss><channel>'+[
    item('EQS-Adhoc: JENOPTIK AG: Prognose angepasst',page),item('PTA-Adhoc: NCTE AG: Insolvenzantrag',page),item('Adhoc: Rieter AG: Programm',page),item('EQS-Adhoc: X','javascript:void(0)')
  ].join('')+'</channel></rss>')
  assert.deepEqual(found.map(n=>[n.title,n.author]),[['JENOPTIK AG: Prognose angepasst','EQS'],['NCTE AG: Insolvenzantrag','pressetext'],['Rieter AG: Programm','']])
  assert.deepEqual([found[0].source,found[0].category,found[0].time],['fn','Unternehmen',Date.parse('2026-12-23T19:21Z')])
  const feed=jobs.find(job=>job.key==='fn')
  assert.ok(feed.minutes>=10)
  assert.throws(()=>adhoc('<!DOCTYPE html><html></html>'),/Kein RSS/)
})
