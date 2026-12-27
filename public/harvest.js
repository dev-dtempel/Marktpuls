// Anbauländer weltweit: Ernten der FAO und Prognosen des US-Landwirtschaftsministeriums.
import {day,empty,escape,external,flag,format,growth,icon,number,percent,qualifier,select,trend} from './markup.js'

const MILLION=1e6
// Bei kleinen Kulturen wie Kakao wären zwei Nachkommastellen zu grob.
const SMALL_CROP=20*MILLION
const faostat=['https://www.fao.org/faostat/en/#data/QCL','FAOSTAT · QCL']
const wasde=['https://www.usda.gov/about-usda/general-information/staff-offices/office-chief-economist/commodity-markets/wasde-report','USDA · WASDE']
const source=([url,label])=>external(url,label+' '+icon('ArrowUpRight'),'link')
const isForecast=record=>!!record.stage
const label=record=>(record.stage??'Ernte')+' '+record.year
const newest=years=>years.find(year=>!year.includes('/'))??years[0]

function countryRow(entry,i,record,mass){
  const share=entry.tons/record.total*100
  const cells=[
    mass(entry.tons)+qualifier(entry.tonsNote),
    `<span class="share"><span class="track"><span style="width:${share}%"></span></span>${number(share,1)} %</span>`,
    entry.prior===null?'–':mass(entry.prior)+qualifier(entry.priorNote),
    trend(growth(entry.tons,entry.prior))
  ]
  if(!isForecast(record))cells.push(
    entry.area==null?'–':number(entry.area/MILLION)+' Mio. ha'+qualifier(entry.areaNote),
    entry.yield==null?'–':number(entry.yield/1000)+' t/ha'+qualifier(entry.yieldNote)
  )
  const rank=isForecast(record)?'':`<span class="rank">${i+1}</span>`
  return `<tr><th scope="row">${rank}${flag(entry.iso)}${escape(entry.name)}</th>${cells.map(cell=>`<td>${cell}</td>`).join('')}</tr>`
}
function countryTable(record){
  const mass=tons=>number(tons/MILLION,record.total<SMALL_CROP?3:2)+' Mio. t'
  const columns=['Erntemenge','Weltanteil',record.priorYear,'Änderung',...(isForecast(record)?[]:['Erntefläche','Ertrag'])]
  const world=isForecast(record)?`(${percent(growth(record.total,record.priorTotal))} zu ${escape(record.priorYear)})`:qualifier(record.totalNote)
  return {
    summary:`<strong>${escape(record.label)} · ${escape(isForecast(record)?label(record):record.year)}${record.stale?' · Cache':''}</strong><span>Welternte ${mass(record.total)} ${world}</span>`,
    table:`<div class="tablewrap" role="region" tabindex="0" aria-label="${isForecast(record)?'Ausgewählte Erzeugerländer':'Top 10 nach Erntemenge'}">
      <table><thead><tr><th>${isForecast(record)?'Land':'Rang · Land'}</th>${columns.map(name=>`<th>${escape(name)}</th>`).join('')}</tr></thead><tbody>${record.top.map((entry,i)=>countryRow(entry,i,record,mass)).join('')}</tbody></table></div>`
  }
}
function footnote(record){
  if(!isForecast(record))return ['Die zehn größten Erzeuger nach Erntemenge. Kaffee als Rohkaffee, Baumwolle mit Samen. FAOSTAT und Eurostat können Kulturen und Feuchtegehalte unterschiedlich abgrenzen.',faostat]
  return [`Länder, die der Monatsbericht des US-Landwirtschaftsministeriums einzeln nennt, kein vollständiges Ranking. Wirtschaftsjahre beginnen je nach Land und Kultur zu verschiedenen Zeiten. Reis geschliffen, Baumwolle ohne Samen, die Mengen sind deshalb nicht direkt mit der FAO vergleichbar. Bericht vom ${format(record.released,{day:'numeric',month:'long',year:'numeric'})}.`,wasde]
}
function warning(harvest){
  if(!harvest.error)return ''
  return `<p class="warning">${harvest.data?.length?'Abruf fehlgeschlagen. Gespeicherte Daten vom '+day(harvest.at)+'.':'FAOSTAT ist nicht erreichbar. Angezeigt werden die Prognosen des USDA.'}</p>`
}

/** Bereich „Wichtigste Anbauländer“. Ohne Vorgabe steht das jüngste Erntejahr der FAO vorn. */
export function harvestPanel({harvest,outlook,crop,year}){
  const title='<h2>'+icon('Globe')+'Wichtigste Anbauländer weltweit</h2>'
  const records=harvest?[...outlook,...(harvest.data??[])]:[]
  if(!records.length){
    return `<div class="panelhead">${title}${source(faostat)}</div>${empty(harvest?'Keine Welterntedaten verfügbar. Bitte später aktualisieren.':'FAOSTAT-Erntedaten werden geladen …')}`
  }
  const labels=new Map(records.map(record=>[String(record.year),label(record)]))
  const years=[...labels.keys()].sort().reverse()
  const chosen=labels.has(year)?year:newest(years)
  const choices=records.filter(record=>String(record.year)===chosen)
  const active=choices.find(record=>record.code===crop)??choices[0]
  const forecast=!isForecast(active)&&outlook.find(record=>record.code===active.code)
  const {summary,table}=countryTable(active)
  const [note,origin]=footnote(active)
  return `<div class="panelhead">${title}${select('harvestYear','Erntejahr',years.map(value=>[value,labels.get(value)]),chosen)}</div>
    <div class="categories" aria-label="Kultur">${choices.map(record=>`<button data-action="crop:${escape(record.code)}" aria-pressed="${record===active}">${escape(record.label)}</button>`).join('')}</div>
    ${warning(harvest)}
    <div class="calfoot">${summary}${forecast?`<button class="link" data-action="harvest:${escape(forecast.year)}">USDA-${escape(label(forecast))}: ${percent(growth(forecast.total,forecast.priorTotal))} ${icon('ArrowRight')}</button>`:''}</div>
    <p class="swipe${isForecast(active)?' narrow':''}">Für weitere Spalten seitlich scrollen.</p>
    ${table}
    <div class="calfoot"><span>${note}</span>${source(origin)}</div>`
}
