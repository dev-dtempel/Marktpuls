import { parse } from 'csv-parse/sync'

const root='https://www.usda.gov/sites/default/files/documents/oce-wasde-report-data-'
// Einzelne Monatsdateien fehlen beim Anbieter, dann gilt der letzte vorhandene Bericht.
const MONTHS_BACK=6
const TOP=10
// Die Codes entsprechen den Kulturen der FAO, damit die Auswahl beim Jahreswechsel bestehen bleibt.
const tables=new Map([
  ['World Wheat Supply and Use',['15','Weizen']],
  ['World Corn Supply and Use',['56','Mais']],
  ['World Rice Supply and Use (Milled Basis)',['27','Reis']],
  ['World Soybean Supply and Use',['236','Sojabohnen']],
  ['World Cotton Supply and Use',['328','Baumwolle']]
])
// Ein Baumwollballen wiegt 480 Pfund.
const tons=new Map([['Million Metric Tons',1e6],['Million 480-Pound Bales',480*0.45359237*1000]])
const stages=new Map([['Proj.','Prognose'],['Est.','Schätzung']])
// Der Bericht nennt auch Ländergruppen. Nur diese Einträge zählen als eigenes Erzeugerland.
const countries=new Map(Object.entries({
  Argentina:'ar',Australia:'au',Bangladesh:'bd',Brazil:'br',Burma:'mm',Canada:'ca',China:'cn',Egypt:'eg','European Union':'eu',
  India:'in',Indonesia:'id',Japan:'jp',Kazakhstan:'kz',Mexico:'mx',Nigeria:'ng',Pakistan:'pk',Paraguay:'py',Philippines:'ph',
  Russia:'ru','South Africa':'za','South Korea':'kr',Thailand:'th',Turkey:'tr',Ukraine:'ua','United Kingdom':'gb','United States':'us',Vietnam:'vn'
}))
const labels=new Intl.DisplayNames('de',{type:'region'})

const isValid=row=>row.Value?.trim()&&Number.isFinite(+row.Value)&&/^\d{4}\/\d\d$/.test(row.MarketYear)&&Number.isFinite(Date.parse(row.ReleaseDate))
function production(rows,title){
  const years=new Map()
  for(const row of rows){
    const factor=tons.get(row.Unit)
    if(row.ReportTitle.replace(/\s+/g,' ')!==title||row.Attribute!=='Production'||row.AnnualQuarterFlag!=='Annual'||!factor||!isValid(row))continue
    if(!years.has(row.MarketYear))years.set(row.MarketYear,{stage:stages.get(row.ProjEstFlag),released:row.ReleaseDate,values:new Map()})
    years.get(row.MarketYear).values.set(row.Region.trim(),+row.Value*factor)
  }
  return years
}
/** Ernteprognosen des USDA-Monatsberichts WASDE, je Kultur mit Vergleich zum Vorjahr. */
export function outlook(text){
  const rows=parse(text,{columns:true,bom:true,skip_empty_lines:true})
  const result=[...tables].flatMap(([title,[code,label]])=>{
    const years=production(rows,title)
    return [...years.keys()].sort().reverse().flatMap((year,i,all)=>{
      const {stage,released,values}=years.get(year),prior=years.get(all[i+1])?.values
      if(!stage||!values.get('World')||!prior?.get('World'))return []
      const top=[...countries].filter(([name])=>values.get(name)>0).map(([name,iso])=>({iso,name:labels.of(iso.toUpperCase()),tons:values.get(name),prior:prior.get(name)??null}))
      return [{code,label,year,priorYear:all[i+1],stage,released,total:values.get('World'),priorTotal:prior.get('World'),top:top.sort((a,b)=>b.tons-a.tons).slice(0,TOP)}]
    })
  })
  if(result.filter(r=>r.stage==='Prognose'&&r.top.length).length!==tables.size)throw Error('Unvollständiger USDA-Bericht')
  return result
}
function addresses(now){
  const date=new Date(now)
  return Array.from({length:MONTHS_BACK},(_,i)=>root+new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()-i)).toISOString().slice(0,7)+'.csv')
}
export const outlookJob={key:'outlook',source:'usda',kind:'outlook',minutes:720,timeout:30000,keep:true,url:addresses,parse:outlook}
