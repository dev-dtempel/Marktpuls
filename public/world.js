// Volkswirtschaft: Kurzleiste, Vergleich der Währungsräume, Kennzahlen und die Reihen dahinter.
import {sparkline} from './chart.js'
import {lastMove} from './logic.js'
import {escape,external,flag,icon,number,periodName,qualifier,select,short,since} from './markup.js'

const areas={
  EUR:['Euroraum','eu'],USD:['USA','us'],GBP:['Vereinigtes Königreich','gb'],JPY:['Japan','jp'],
  CHF:['Schweiz','ch'],CAD:['Kanada','ca'],AUD:['Australien','au'],NZD:['Neuseeland','nz'],
  SEK:['Schweden','se'],NOK:['Norwegen','no'],CNY:['China','cn']
}
export const regions={DE:'Deutschland',EU27_2020:'EU-27'}
export const areaNames=Object.fromEntries(Object.entries(areas).map(([id,[name]])=>[id,name]))
const measures={policy:'Leitzins',yield:'Rendite 10J',gdp:'BIP real',cpi:'Inflation',food:'Lebensmittelpreise',labor:'Erwerbslosenquote',rate:'Je 1 EUR'}
const precision={policy:[2,3],yield:[2],rate:[4]}
// Dreistellige Kurse wie den Yen veröffentlicht die EZB mit zwei Nachkommastellen.
const LARGE_RATE=100
const infos={
  policy:'Leitzins der Zentralbank',
  yield:'Staatsanleihen mit zehn Jahren Laufzeit, Monatsdurchschnitt',
  gdp:'Veränderung zum Vorjahreszeitraum, preisbereinigt',
  cpi:'Verbraucherpreise, Veränderung zum Vorjahreszeitraum',
  food:'Nahrungsmittel und alkoholfreie Getränke, Veränderung zum Vorjahreszeitraum',
  labor:'Anteil an den Erwerbspersonen',
  rate:'Referenzkurs der EZB, Einheiten der Währung pro Euro'
}
const policyInfos={USD:'Mitte der Zielspanne',EUR:'Einlagesatz der EZB',CNY:'Einjähriger Referenzzinssatz für Bankkredite (LPR)'}
const UNCHANGED='unverändert seit 2022'
const currencyNames=new Intl.DisplayNames('de',{type:'currency'})
const statisticAreas={EUR:'EA21',SEK:'SE',NOK:'NO',CHF:'CH'}
export const datasetLink=key=>'https://ec.europa.eu/eurostat/databrowser/view/'+key+'/default/table?lang=de'
const digits=(key,value)=>key==='rate'&&value>=LARGE_RATE?[2]:precision[key]??[1]
const amount=(key,value)=>number(value,...digits(key,value))+(key==='rate'?'':' %')
const cache=stale=>stale?' · Cache':''

function endMonth(t){
  if(t.length===4)return t+'-12'
  if(t.includes('Q'))return t.slice(0,5)+String(+t.at(-1)*3).padStart(2,'0')
  return t
}
function eurostat(stats,geo,key){
  const found=stats.find(d=>d.geo===geo&&!d.harvest&&d.label===measures[key])
  return found&&{points:found.series,url:datasetLink(found.key),provider:'Eurostat',stale:found.stale,info:found.info}
}
/** Reihe mit dem jüngsten Zeitraum. Eurostat ergänzt den Euroraum und die Lebensmittelpreise. */
function latest({global,stats},fx,key){
  const local=(fx==='EUR'||key==='food')&&eurostat(stats,statisticAreas[fx],key)
  const options=[...global.filter(d=>d.fx===fx&&d.metric===key),...(local?[local]:[])]
  return options.sort((a,b)=>endMonth(b.points.at(-1).time).localeCompare(endMonth(a.points.at(-1).time)))[0]
}
function stamp(key,{points,provider}){
  const {time}=points.at(-1)
  // Den Zugangsweg, etwa „via FRED“, nennt erst der Verweis im Fenster.
  if(key!=='policy')return (key==='rate'?short(time):periodName(time))+' · '+escape(provider.split(' via ')[0])
  const move=lastMove(points)
  return move?(move.value>0?'+':'')+move.value+' '+move.unit+' am '+since(move.time):UNCHANGED
}
const caption=(area,key)=>key==='rate'?currencyNames.of(area)+' je Euro':measures[key]+' · '+(regions[area]??areaNames[area])
/** Reihe hinter einer Zahl. `area` ist eine Währung oder eine Region der EU-Statistik. */
export function seriesOf(data,area,key){
  const series=regions[area]?eurostat(data.stats,area,key):latest(data,area,key)
  if(!series)return null
  const {points,stale,asOf}=series,info=key==='policy'?policyInfos[area]:series.info
  return {
    ...series,info:info??infos[key],unit:key==='rate'?'':' %',show:value=>amount(key,value),
    // Leitzinsen enthalten nur Änderungen und gelten bis zum Datenstand.
    steps:key==='policy',end:asOf,
    title:caption(area,key),
    badge:`<span class="stamp">${stamp(key,series)}${cache(stale)}${qualifier(points.at(-1).note)}</span>`
  }
}
const opener=(area,key)=>`data-action="history:${area}-${key}" aria-haspopup="dialog" title="Verlauf anzeigen: ${caption(area,key)}"`

function quick(data,area,key){
  const series=seriesOf(data,area,key)
  if(!series)return ''
  const {time,value,note}=series.points.at(-1)
  const when=key!=='policy'?periodName(time)+(note?' · '+escape(note):''):lastMove(series.points)?'seit '+since(time):UNCHANGED
  return `<button class="quick" ${opener(area,key)}>${measures[key]} <b>${amount(key,value)}</b><small>${when}${cache(series.stale)}</small></button>`
}
/** Kennzahlen des gewählten Wirtschaftsraums auf der Übersicht. */
export function economyStrip(data,preferred){
  const choices=[['DE',regions.DE],...Object.entries(areaNames).map(([id,name])=>[id,id+' · '+name])]
  const keys=Object.keys(measures).filter(key=>key!=='rate')
  // Deutschland teilt Leitzins und Rendite mit dem Euroraum.
  const items=keys.map(key=>preferred!=='DE'?[preferred,key]:['policy','yield'].includes(key)?['EUR',key]:['DE',key])
  return `<div class="panel strip">${select('preferred','Wirtschaftsraum auf der Übersicht',choices,preferred)}${items.map(([area,key])=>quick(data,area,key)).join('')}<a href="#wirtschaft" class="link">${icon('Wheat')}Ernte & Konjunktur ${icon('ArrowRight')}</a></div>`
}

function valueCell(data,fx,key){
  if(key==='rate'&&fx==='EUR')return '<td>1,0000<small>Basis</small></td>'
  const series=latest(data,fx,key)
  if(!series)return '<td>–</td>'
  const {points,asOf,stale}=series,{value,note}=points.at(-1)
  return `<td><button ${opener(fx,key)}><span class="figure">${sparkline(points,{steps:key==='policy',end:asOf})}${amount(key,value)}</span><small>${stamp(key,series)}${cache(stale)}</small>${qualifier(note)}</button></td>`
}
/** Tabelle aller Währungsräume, auf Wunsch nur einer. */
export function worldPanel(data,currency){
  const controls=select('currency','Währungsraum',[['','Alle Währungen'],...Object.entries(areaNames).map(([id,name])=>[id,id+' · '+name])],currency)
  const rows=Object.entries(areas).filter(([id])=>!currency||id===currency).map(([fx,[name,code]])=>
    `<tr><th scope="row"><span>${flag(code)}${fx}</span><small>${name}</small></th>${Object.keys(measures).map(key=>valueCell(data,fx,key)).join('')}</tr>`).join('')
  const policyDate=data.global.filter(d=>d.metric==='policy').map(d=>d.asOf).sort().at(-1)
  return `<section class="panel world">
    <div class="panelhead"><h2>${icon('Globe')}Volkswirtschaft nach Währung</h2>${controls}</div>
    <div class="tablewrap" tabindex="0" role="region" aria-label="Währungsräume im Vergleich"><table><thead><tr><th>Währungsraum</th>${Object.values(measures).map(label=>'<th>'+label+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="legend">Ein Klick auf einen Wert zeigt Verlauf und Quelle. Die meisten Linien beginnen 2022, bei Kursen umfassen sie 90 Handelstage. Jede Linie hat ihre eigene Skala. ${policyDate?`Leitzinsen laut BIS (Stand ${since(policyDate)}). `:''}Renditen zehnjähriger Staatsanleihen als Monatsdurchschnitt. BIP und Preise im Vergleich zum Vorjahreszeitraum. Die Erwerbslosenquote bezieht sich auf die Erwerbspersonen. Die EZB-Kurse zeigen Einheiten der jeweiligen Währung pro Euro.</div>
    <details><summary id="datenbasis">Datenbasis und Vergleichbarkeit</summary><p>Leitzinsen stammen aus der Sammlung der Bank für Internationalen Zahlungsausgleich, die Angaben der jeweiligen Zentralbank übernimmt. Das Datum nennt den Tag, ab dem der Satz gilt. Für die USA steht die Mitte der Zielspanne, für den Euroraum der Einlagesatz, für China der einjährige Referenzzinssatz für Bankkredite (LPR). Neue Beschlüsse erscheinen erst nach einigen Tagen.</p><p>Die Renditen veröffentlicht die OECD monatlich. Für den Euroraum steht die deutsche Bundesanleihe, der Durchschnitt aller Euroländer liegt höher. Für China bietet die Reihe keinen Wert.</p><p>Der Euroraum umfasst 21 Länder. Eurostat liefert den harmonisierten Verbraucherpreisindex, der IWF nationale Preisindizes. Die Lebensmittelgruppe umfasst auch alkoholfreie Getränke. Datenstände und nationale Erhebungsmethoden können abweichen. Fehlt ein Monat oder Quartal, ist die Linie dort unterbrochen.</p><p>Für das reale BIP berechnet Marktpuls die jährliche Veränderung aus den saisonbereinigten Quartalswerten des IWF. Für den Euroraum kommt die Rate direkt von Eurostat. Für China stammen BIP und Erwerbslosenquote aus den Jahresreihen der Weltbank. Die Erwerbslosenquote der USA bezieht sich auf Personen ab 16 Jahren, die OECD-Reihen auf Personen ab 15 Jahren.</p></details>
    </section>`
}
/** Kennzahlen einer Region mit Kurzverlauf und Vorwert. */
export function indicatorTiles({stats},region){
  return stats.filter(d=>d.geo===region&&!d.harvest).map(d=>{
    const key=Object.keys(measures).find(name=>measures[name]===d.label)
    const [before,latest]=[d.series.at(-2),d.series.at(-1)]
    return `<div class="measure">${external(datasetLink(d.key),d.label+icon('ArrowUpRight'),'srcname')}
      <button class="figure" ${opener(region,key)}><strong>${amount(key,latest.value)}</strong>${sparkline(d.series)}</button>
      <div>${periodName(latest.time)}${qualifier(latest.note)}${cache(d.stale)}</div>
      <p>${escape(d.info)}</p>${before?`<small>${periodName(before.time)} · ${amount(key,before.value)}${qualifier(before.note)}</small>`:''}</div>`
  }).join('')
}
