import { article, clean, rssItems } from './article.mjs'

const DAY=24*3600000
const WINDOW=30*DAY
// Kurznamen für Überschriften. Die SEC führt nur die amtliche Schreibweise.
const companies=new Map([
  [320193,'Apple'],[789019,'Microsoft'],[1045810,'NVIDIA'],[1652044,'Alphabet'],[1018724,'Amazon'],
  [1326801,'Meta'],[1730168,'Broadcom'],[1318605,'Tesla'],[1341439,'Oracle'],[1065280,'Netflix'],
  [2488,'AMD'],[1067983,'Berkshire Hathaway'],[1403161,'Visa'],[59478,'Eli Lilly'],[200406,'Johnson & Johnson'],
  [104169,'Walmart'],[909832,'Costco'],[21344,'Coca-Cola'],[34088,'Exxon Mobil'],[12927,'Boeing']
])
const pad=id=>String(id).padStart(10,'0')
/** Zehnstellige SEC-Nummern (CIK) aus einer kommagetrennten Liste, ohne gültige Angabe die Standardauswahl. */
export function companyIds(setting='',warn=console.warn){
  const entries=setting.split(',').map(entry=>entry.trim()).filter(Boolean)
  const valid=entries.filter(entry=>/^\d{1,10}$/.test(entry)&&Number(entry)>0)
  if(valid.length<entries.length)warn('SEC_COMPANIES: ungültige Einträge übergangen, erwartet werden Nummern mit bis zu zehn Ziffern')
  return [...new Set((valid.length?valid:[...companies.keys()]).map(entry=>pad(Number(entry))))]
}

const ATTACHMENTS='9.01'
const MAX_REASONS=3
// Gliederung des Formulars 8-K.
const reasons=new Map(Object.entries({
  1.01:'Wesentlicher Vertrag',1.02:'Vertragsende',1.03:'Insolvenz',1.05:'Cybervorfall',
  2.01:'Kauf oder Verkauf von Unternehmensteilen',2.02:'Geschäftszahlen',2.03:'Neue Finanzverbindlichkeit',2.04:'Vorzeitige Fälligkeit',2.05:'Restrukturierung',2.06:'Wertberichtigung',
  3.01:'Börsennotierung',3.02:'Ausgabe nicht registrierter Aktien',3.03:'Geänderte Aktionärsrechte',4.01:'Wechsel des Abschlussprüfers',4.02:'Frühere Abschlüsse nicht verlässlich',
  5.01:'Kontrollwechsel',5.02:'Personalien oder Vergütung der Führung',5.03:'Satzungsänderung',5.07:'Ergebnis der Hauptversammlung',
  7.01:'Investoreninformation',8.01:'Sonstiges Ereignis',[ATTACHMENTS]:'Abschlüsse und Anlagen'
}))
function occasion(items){
  const codes=items.split(',').filter(code=>reasons.has(code))
  const main=codes.length>1?codes.filter(code=>code!==ATTACHMENTS):codes
  if(!main.length)return 'Ereignismeldung'
  return main.slice(0,MAX_REASONS).map(code=>reasons.get(code)).join(', ')+(main.length>MAX_REASONS?' u. a.':'')
}

const isValid=({number,day})=>/^\d{10}-\d\d-\d{6}$/.test(number)&&Number.isFinite(Date.parse(day))
/** Pflichtmeldungen eines Unternehmens: Ereignisse und Insidermeldungen der letzten 30 Tage, dazu der jüngste Quartals- und Jahresbericht. */
export function filings(text,now=Date.now()){
  const {name,cik,filings:{recent:f}}=JSON.parse(text)
  const id=pad(cik),label=companies.get(Number(cik))??name
  const rows=f.form.map((form,i)=>({form,date:f.acceptanceDateTime[i],day:f.filingDate[i],items:String(f.items[i]??''),number:f.accessionNumber[i]})).filter(isValid)
  const recent=form=>rows.filter(row=>row.form===form&&Date.parse(row.date)>now-WINDOW)
  const page=({number})=>`https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${number.replaceAll('-','')}/${number}-index.html`
  // Mit dem Folgetag als Ende stehen die Meldungen des Tages oben in der Liste.
  const list=({day})=>`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${id}&type=4&dateb=${new Date(Date.parse(day)+DAY).toISOString().slice(0,10).replaceAll('-','')}&owner=only&count=40`
  const entry=(row,title,url=page(row))=>article({source:'sec',title:label+' · '+title,url,date:row.date,category:'Unternehmen'})
  const reports=[['10-Q','Quartalsbericht'],['10-K','Jahresbericht']].map(([form,title])=>[rows.find(row=>row.form===form),`${title} (${form})`])
  const insiders=Object.values(Object.groupBy(recent('4'),row=>row.day))
  return [
    ...recent('8-K').map(row=>entry(row,occasion(row.items)+' (8-K)')),
    ...reports.filter(([row])=>row).map(([row,title])=>entry(row,title)),
    ...insiders.map(([row,...more])=>more.length?entry(row,`${more.length+1} Insidermeldungen (Form 4)`,list(row)):entry(row,'Insidermeldung (Form 4)'))
  ].filter(Boolean)
}

const agencies=new Map([['eqs','EQS'],['pta','pressetext']])
const adhocPrefix=/^(?:(\p{L}+)-)?ad-?hoc:\s*/iu
/** Ad-hoc-Mitteilungen von FinanzNachrichten.de. Das Kürzel vor dem Unternehmen nennt die Agentur. */
export function adhoc(text){
  return rssItems(text).map(item=>{
    const title=clean(item.title),agency=title.match(adhocPrefix)?.[1]?.toLowerCase()
    return article({source:'fn',title:title.replace(adhocPrefix,''),url:clean(item.link),date:clean(item.pubDate),category:'Unternehmen',author:agencies.get(agency)??''})
  }).filter(Boolean)
}
