import {harvestPanel} from './harvest.js'
import {follow,historyPanel} from './history.js'
import {dayKey,defaultDay,eventDays,findEvents,hasOpenEvents,health,holidayLabel,inCurrencies,nextEvents,traded} from './logic.js'
import {assetSeries,marketTiles,periods} from './markets.js'
import {btn,day,emblem,empty,escape,external,flag,format,growth,icon,long,number,qualifier,select,short,time,today,trend} from './markup.js'
import {areaNames,datasetLink,economyStrip,indicatorTiles,regions,seriesOf,worldPanel} from './world.js'

const $ = selector => document.querySelector(selector)
const read = (key,def)=>{try{return JSON.parse(localStorage.getItem(key))??def}catch{return def}}
function save(key,val){
  try{localStorage.setItem(key,JSON.stringify(val))}
  catch{notice('Speichern im Browser nicht möglich.')}
}
const pages={
  uebersicht:['Übersicht','LayoutDashboard','Marktübersicht'],
  wirtschaft:['Wirtschaft','ChartSpline','Ernte & Konjunktur'],
  kalender:['Kalender','CalendarDays','Wirtschaftskalender'],
  quellen:['Quellen','Layers','Datenquellen'],
  merkliste:['Merkliste','Bookmark','Merkliste']
}
const categories=['Alle','Makro','Geldpolitik','Unternehmen','Märkte','Agrar','Allgemein']
const route=()=>location.hash==='#ernte'?'wirtschaft':Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'uebersicht'
let page=route(), data, busy=false, period=read('period','1M'), saved=read('saved',[])
let category='Alle', source='',order='mix',limit=15,query='',days=[],picked=null,shown=[],impact='',timer
let view=read('calendarView','list')==='actual'?'actual':'list'
let chosen=[read('calendarCurrencies',[])].flat().filter(c=>traded.includes(c))
let offline=false,loadedAt=0
const REFRESH=300000
const POLL=1500
const MAX_POLLS=12
const sourceById=id=>data.sources.find(s=>s.id===id)
const painted=new WeakMap()
function anchor(el){
  const {action}=el.dataset
  if(el.id)return '#'+CSS.escape(el.id)
  // Listenplätze können sich verschieben, der Fokus bleibt deshalb bei der Meldung.
  if(action?.startsWith('save:'))return `article:has(.headline[href="${CSS.escape(el.closest('article').querySelector('.headline').getAttribute('href'))}"]) .bookmark`
  const name=['data-action','href','aria-label'].find(attribute=>el.hasAttribute(attribute))
  return name?`[${name}="${CSS.escape(el.getAttribute(name))}"]`:''
}
/** Erhält Fokus, aufgeklappte Hinweise und Tabellenposition, während `draw` den Bereich neu aufbaut. */
function keepView(node,draw){
  const parts=()=>[...node.querySelectorAll('details,.tablewrap')].map(el=>[el.getAttribute('aria-label')??el.nodeName,el])
  const before=new Map(parts().map(([key,el])=>[key,[el.open,el.scrollLeft]]))
  const focused=node.contains(document.activeElement)?document.activeElement:null
  const selector=focused&&anchor(focused)
  // Mehrere Zellen können auf dieselbe Quelle verweisen, deshalb zählt auch der Platz.
  const place=selector?[...node.querySelectorAll(selector)].indexOf(focused):-1
  draw()
  for(const [key,el] of parts()){
    const [open,left]=before.get(key)??[]
    if(open)el.open=true
    if(left)el.scrollLeft=left
  }
  if(place>=0&&!focused.isConnected)node.querySelectorAll(selector)[place]?.focus({preventScroll:true})
}
function replace(node,html){
  if(painted.get(node)===html)return
  painted.set(node,html)
  node.innerHTML=html
}
/** Zeichnet nur bei Änderungen neu. */
const paint=(node,html)=>keepView(node,()=>replace(node,html))
function notice(text){
  $('#toast').textContent=text
  clearTimeout(timer)
  timer=setTimeout(()=>$('#toast').textContent='',2900)
}
function theme(mode){
  document.documentElement.dataset.theme=mode
  const label=mode==='light'?'Dunkle Ansicht':'Helle Ansicht'
  $('#theme').innerHTML=icon(mode==='light'?'Moon':'Sun')
  $('#theme').setAttribute('aria-label',label)
  $('#theme').title=label
}
theme(read('theme','dark'))
$('#theme').onclick=()=>{
  const mode=document.documentElement.dataset.theme==='light'?'dark':'light'
  theme(mode)
  save('theme',mode)
  render()
}
function updatePlaceholder(){$('#search').placeholder=innerWidth<=1150?'Suche':page==='merkliste'?'Merkliste durchsuchen':'Meldungen, Termine'}
window.addEventListener('resize',updatePlaceholder)
const moment=t=>short(t)+', '+time(t)+' Uhr'
/** Punktfarbe und Zusatztext zum Betriebszustand. */
function operation(){
  if(offline)return ['bad','Dienst nicht erreichbar']
  const {level,failed}=health({...data,pending:data.pending||busy},Date.now())
  return {
    ok:['',''],busy:['idle','wird aktualisiert'],old:['bad','keine neuen Daten'],down:['bad','Abrufe gestört'],
    warn:['warn',failed===1?'1 Quelle gestört':failed+' Quellen gestört']
  }[level]
}
function status(){
  if(!data?.at)return ''
  const [dot,text]=operation()
  const note=!text?'':' · '+(offline||dot==='idle'?text:`<a href="#quellen">${text}</a>`)
  return `<span class="status"><i class="dot ${dot}"></i><span>Stand ${dayKey(data.at)!==today()?short(data.at)+' ':''}${time(data.at)} Uhr${note}</span></span>`
}
function warning(){
  if(offline)return 'Der lokale Dienst antwortet nicht. Bitte starte Marktpuls und aktualisiere die Seite.'
  if(!data.at)return data.pending?'':'Keine Daten empfangen. Bitte prüfe die Verbindung und versuche es erneut.'
  const {level}=health(data,Date.now())
  if(level==='down')return 'Alle Abrufe sind gestört. Angezeigt werden gespeicherte Daten vom '+moment(data.at)+'.'
  return level==='old'?'Seit '+moment(data.at)+' kommen keine neuen Daten an. Bitte prüfe die Verbindung.':''
}
function heading(){
  const periodSwitch=page==='uebersicht'?`<div class="period" aria-label="Zeitraum">${Object.keys(periods).map(p=>`<button data-action="period:${p}" title="${periods[p]} Handelstage" aria-pressed="${period===p}">${p}</button>`).join('')}</div>`:''
  paint($('#nav'),Object.entries(pages).map(([id,[label,glyph]])=>`<a href="#${id}" ${page===id?'aria-current="page"':''}>${icon(glyph)}${label}${id==='merkliste'&&saved.length?`<small>${saved.length}</small>`:''}</a>`).join(''))
  document.title=pages[page][2]+' · Marktpuls'
  paint($('#heading'),`<div class="title"><h1>${pages[page][2]}</h1><span>${long(Date.now())}</span></div>
    <div class="actions">${periodSwitch}${status()}<button class="outline ${busy?'busy':''}" data-action="refresh" aria-label="Aktualisieren" aria-disabled="${busy}">${icon('RefreshCw')}<span>Aktualisieren</span></button></div>`)
  updatePlaceholder()
}
async function request(force){
  try{
    const response=await fetch('/api/data'+(force?'?refresh=1':''),{signal:AbortSignal.timeout(18000)})
    if(!response.ok)throw Error('HTTP '+response.status)
    const next=await response.json()
    offline=false
    return next
  }catch(err){offline=true;throw err}
}
function receive(next){
  data=next
  days=eventDays(data.calendar,data.holidays)
  heading()
  paint($('#error'),warning())
  if(isWaiting())return
  const isFirst=$('#content').getAttribute('aria-busy')==='true'
  $('#content').setAttribute('aria-busy','false')
  render()
  if(isFirst && location.hash==='#ernte')$('#ernte')?.scrollIntoView()
}
async function load(force=false){
  if(busy)return
  busy=true
  loadedAt=Date.now()
  heading()
  try{
    receive(await request(force))
    if(page==='wirtschaft')loadHarvest()
    for(let i=0;data.pending&&i<MAX_POLLS;i++){
      await new Promise(done=>setTimeout(done,POLL))
      receive(await request())
    }
    if(force && data.at)notice('Abruf abgeschlossen · '+connected().length+' von '+data.sources.length+' Quellen verbunden')
  }catch(err){
    if(!data)paint($('#content'),'')
    paint($('#error'),offline?warning():'Die Anzeige ist fehlgeschlagen. Bitte lade die Seite neu.')
    console.error(err)
  }finally{busy=false;heading()}
}
const isWaiting=()=>!data.at&&data.pending

function feed(){
  const sources=data.sources.filter(s=>s.feed||saved.some(n=>n.source===s.id))
  return `<section class="panel feed">
    <div class="panelhead"><h2>${icon(page==='merkliste'?'Bookmark':'Newspaper')}${page==='merkliste'?'Gespeicherte Meldungen':'Nachrichten'}</h2>
      <div class="options">${select('order','Sortierung',[['mix','Quellenmix'],['new','Neueste zuerst']],order)}
      ${select('source','Nachrichtenquelle',[['','Alle Quellen'],...sources.map(s=>[s.id,s.name])],source)}</div>
    </div>
    <div class="categories">${categories.map((name,i)=>`<button aria-pressed="${category===name}" data-action="cat:${i}">${name}</button>`).join('')}</div>
    <div id="rows"></div></section>`
}
function stories(){
  const found=[]
  for(const n of page==='merkliste'?saved:data.news){
    const copies=[n,...n.others]
    const match=copies.find(x=>(!source||x.source===source)&&(category==='Alle'||x.category===category)&&
      [x.title,sourceById(x.source)?.name,x.author,x.category].join(' ').toLowerCase().includes(query))
    if(match)found.push({...match,others:copies.filter(x=>x!==match)})
  }
  found.sort((a,b)=>b.time-a.time)
  if(order==='new')return found
  const relevance=n=>{
    const focus=/aktie|euro|Zins|Inflation|Arbeits|konsum|konjunktur|DAX|inflation|Rendite|preis|export|import|Zoll|Zölle|Öl|BIP|Fed\b|EZB|Yen|Wirtschaft|Gold|Silber|Dollar|Dividende|not(en)?bank/i.test(n.title)
    return n.time/3600000+(focus?36:0)
  }
  const counts=new Map()
  const ranked=found.map(item=>({item,rank:relevance(item)})).sort((a,b)=>b.rank-a.rank)
  for(const entry of ranked){
    const id=entry.item.source
    const repeats=counts.get(id)||0
    counts.set(id,repeats+1)
    entry.rank-=repeats*48
  }
  return ranked.sort((a,b)=>b.rank-a.rank).map(x=>x.item)
}
const isSaved = n=>saved.some(item=>item.url===n.url)
function row(n,i){
  const s=sourceById(n.source)
  const savedNow=isSaved(n)
  const origin=n.author&&n.author.toLowerCase()!==s.name.toLowerCase()?'<span> · '+escape(n.author)+'</span>':''
  const links=n.others.map(x=>external(x.url,escape(sourceById(x.source).name)+icon('ArrowUpRight'),'also')).join('')
  return `<article>${emblem(n.source)}<div class="story">
    <div class="meta"><span class="publisher">${escape(s.name)}${origin}</span>
    <span class="separator">·</span><time title="${day(n.time)} ${time(n.time)}">${day(n.time)===day(Date.now())?'':short(n.time)+' · '}${time(n.time)}</time>
    <span class="tag c${categories.indexOf(n.category)}">${escape(n.category)}</span></div>
    ${external(n.url,escape(n.title),'headline')}
    ${links?'<div class="moreSources">Auch bei '+links+'</div>':''}</div>
    ${btn('save:'+i,savedNow?'Aus Merkliste entfernen':'Zur Merkliste hinzufügen','Bookmark','icon bookmark'+(savedNow?' marked':''))}</article>`
}
const count=(n,one,many)=>n+' '+(n===1?one:many)
const calendarNames={...areaNames,CNH:areaNames.CNY}
/** Kopfzeile der Suche. Auf der Übersicht stehen passende Termine vor den Meldungen. */
function results(found){
  if(!query)return ''
  const {shown:events,more}=findEvents(page==='uebersicht'?data.calendar:[],query,Date.now(),calendarNames)
  const label=[count(found,'Meldung','Meldungen'),...(events.length?[count(events.length+more,'Termin','Termine')]:[])].join(' und ')
  const list=events.length?`<section class="hits" aria-label="Termine">${events.map(e=>eventRow(e,{isDated:true})).join('')}<div class="calfoot"><a class="link" href="#kalender">${more?count(more,'weiterer Termin','weitere Termine'):'Zum Wirtschaftskalender'} ${icon('ArrowRight')}</a></div></section>`:''
  return `<div class="matches">${label} für „${escape(query)}“ ${btn('reset','Suche zurücksetzen','X')}</div>${list}`
}
function rows(){
  const items=stories()
  shown=items.slice(0,limit)
  const search=results(items.length)
  paint($('#rows'),search+(shown.length?shown.map(row).join('')+(shown.length<items.length?`<button class="more" data-action="more">Weitere Meldungen ${icon('ChevronDown')}</button>`:''):
    empty(page==='merkliste'&&!saved.length?'Noch keine gespeicherten Meldungen. Mit dem Lesezeichen neben einer Schlagzeile kannst du sie hier ablegen.':'Keine passenden Meldungen. <button class="link" data-action="reset">Filter zurücksetzen</button>')))
}
const currencies={USD:'us',GBP:'gb',JPY:'jp',EUR:'eu',CAD:'ca',NZD:'nz',AUD:'au',CHF:'ch',CNY:'cn',CNH:'cn'}
const level={Low:'Gering',Medium:'Mittel',High:'Hoch'}
function eventRow(e,{isDated=false}={}){
  const cur=currencies[e.currency]
  const value=s=>escape(s||'–').replace(/(\d)\.(\d)/g,'$1,$2')
  const description='Erwarteter Einfluss: '+level[e.impact]
  return `<div class="event">
    <div class="when">${isDated?`<time>${format(e.time,{weekday:'short',day:'numeric',month:'short'})}</time>`:''}<time>${time(e.time)}</time><span>${cur?flag(cur):''}${escape(e.currency)}</span></div>
    <div class="what"><strong title="${escape(e.original)}">${escape(e.title)}</strong>
    ${e.forecast||e.previous?`<div class="forecast">Prog. <b>${value(e.forecast)}</b> <span>Vorh. <b>${value(e.previous)}</b></span></div>`:''}</div>
    <div class="impact ${e.impact}" role="img" aria-label="${description}" title="${description}"><i></i><i></i><i></i></div></div>`
}
const dayName=date=>(date===today()?'Heute · ':'')+long(date)
const currentDay=()=>picked?.on===today()&&days.includes(picked.day)?picked.day:defaultDay(days,data.calendar,Date.now())
const calendarState=()=>data.calendarError?'<p class="warning">Wochenabruf fehlgeschlagen. Eventuell gespeicherte Daten prüfen.</p>':''
const HOUR=3600000
// Der Wochenabruf gilt eine Stunde. Danach kann noch die alte Woche gespeichert sein.
const noEvents=text=>empty(data.pending&&!(Date.now()-data.calendarAt<HOUR)?'Termine werden geladen …':text)
const forexFactory=()=>external('https://www.forexfactory.com/calendar','Forex Factory '+icon('ArrowUpRight'))
function agenda(){
  const date=currentDay(),index=days.indexOf(date)
  const {shown,more}=nextEvents(data.calendar.filter(e=>dayKey(e.time)===date),Date.now())
  const holidays=holidayLabel(data.holidays,date)
  const controls=date?`<div class="day">
    <button class="icon" data-action="prev" aria-label="Vorheriger Termintag" aria-disabled="${index<1}">${icon('ChevronLeft')}</button>
    ${dayName(date)}<button class="icon" data-action="next" aria-label="Nächster Termintag" aria-disabled="${index===days.length-1}">${icon('ChevronRight')}</button></div>`:''
  const note=!date?'Keine Termine verfügbar.':!hasOpenEvents(data.calendar,Date.now())?'Keine weiteren Termine in dieser Woche.':shown.length?'':'Keine Termine an diesem Tag.'
  return `<section class="panel calendar"><div class="panelhead"><h2>${icon('CalendarDays')}Wirtschaftskalender</h2><a class="icon" aria-label="Alle Termine" href="#kalender">${icon('ArrowRight')}</a></div>${controls}
    ${calendarState()}${holidays?`<p class="holiday">${icon('Landmark')}${escape(holidays)}</p>`:''}
    ${shown.map(e=>eventRow(e)).join('')}${note&&noEvents(note)}
    <div class="calfoot">${forexFactory()}<a href="#kalender" class="link">${more?count(more,'weiterer Termin','weitere Termine'):'Alle Termine'} ${icon('ArrowRight')}</a></div>
  </section>`
}
function weekList(){
  const events=data.calendar.filter(e=>(!impact||e.impact===impact||e.impact==='High')&&inCurrencies(e.currency,chosen))
  const holidays=data.holidays.filter(h=>inCurrencies(h.currency,chosen))
  const list=eventDays(events,holidays).map(date=>{
    const closed=holidayLabel(holidays,date)
    return `<h3>${dayName(date)}${closed?`<small>${escape(closed)}</small>`:''}</h3>`+events.filter(e=>dayKey(e.time)===date).map(e=>eventRow(e)).join('')
  }).join('')
  const missing=!data.calendar.length?noEvents('Keine Termine verfügbar.'):events.length?'':empty('Keine Termine für diese Auswahl. <button class="link" data-action="events">Filter zurücksetzen</button>')
  return calendarState()+list+missing+`<div class="calfoot">${forexFactory()} Berlin · ${data.calendarAt?short(data.calendarAt):''}</div>`
}
const widgetCountries={USD:'us',EUR:'eu,de,fr,it,es',GBP:'gb',JPY:'jp',CHF:'ch',CAD:'ca',AUD:'au',NZD:'nz',CNY:'cn'}
const widgetLevels={'':'-1,0,1',Medium:'0,1',High:'1'}
function actuals(){
  const countryFilter=chosen.length?chosen.map(c=>widgetCountries[c]).join(','):Object.values(widgetCountries).join(',')+',se,no'
  const options={colorTheme:document.documentElement.dataset.theme,isTransparent:true,width:'100%',height:'100%',countryFilter,importanceFilter:widgetLevels[impact],utm_source:location.hostname,utm_medium:'widget_new',utm_campaign:'events','page-uri':location.host+'/'}
  const url='https://www.tradingview-widget.com/embed-widget/events/?locale=de_DE#'+encodeURIComponent(JSON.stringify(options))
  return `<p class="hint">Werte von links nach rechts: veröffentlicht, Prognose, Vorwert. TradingView zeigt etwa die letzten 24 Stunden und den kommenden Monat.</p>
    <iframe title="Wirtschaftskalender von TradingView mit Ist-Werten" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" src="${escape(url)}"></iframe>
    <div class="calfoot">${external('https://de.tradingview.com/economic-calendar/','Wirtschaftskalender von TradingView '+icon('ArrowUpRight'))}</div>`
}
function calendarPage(){
  const toggle=(action,label,on)=>`<button data-action="${action}" aria-pressed="${on}">${label}</button>`
  return `<section class="panel calendar"><div class="panelhead"><h2>${icon('CalendarDays')}Termine</h2><div class="options">
    <div class="period" role="group" aria-label="Ansicht">${toggle('view:list','Wochenliste',view==='list')}${toggle('view:actual','Ist-Werte',view==='actual')}</div>
    ${select('impact','Einfluss',[['','Alle Stufen'],['Medium','Mittel & hoch'],['High','Nur hoch']],impact)}</div></div>
    <div class="chips" role="group" aria-label="Währungen">${toggle('fx:','Alle',!chosen.length)}${traded.map(c=>toggle('fx:'+c,flag(currencies[c])+c,chosen.includes(c))).join('')}</div>
    ${view==='actual'?actuals():weekList()}</section>`
}
const connected=()=>data.sources.filter(s=>s.state==='Verbunden')
function summary(){
  return `<section class="panel summary"><div class="panelhead"><h2>${icon('Layers')}Quellen</h2><a href="#quellen" class="icon" aria-label="Quellen anzeigen">${icon('ArrowRight')}</a></div>
    <div class="stack">${data.sources.slice(0,10).map(s=>`<span title="${escape(s.name+' · '+s.state)}">${emblem(s.id)}</span>`).join('')}</div>
    <div class="status"><i class="dot ${operation()[0]}"></i>${connected().length} von ${data.sources.length} direkt verbunden</div></section>`
}
function directory(){
  return `<section class="panel directory"><div class="panelhead"><h2>${icon('Layers')}Alle ${data.sources.length} Anbieter</h2><span class="status">${connected().length} direkt verbunden</span></div>
    ${data.sources.map(s=>`<div class="src">${emblem(s.id)}<div>
      ${external(s.url,escape(s.name)+icon('ArrowUpRight'),'srcname')}<p>${escape(s.info)}</p>
      <div class="links">${s.feed?`<button class="link" data-action="filter:${s.id}">Meldungen</button>`:''}
      ${s.calendar?external(s.calendar,'Kalender '+icon('ArrowUpRight'),'link'):''}
      ${s.id==='tv'?'<button class="link" data-action="widget">Ist-Werte anzeigen</button>':''}</div></div>
      <div class="state ${s.error?'bad':s.state==='Verbunden'?'ok':''}">${escape(s.method+' · '+s.state)}
      <small>${s.error?escape(s.error)+' · ':''}${s.at?'Abruf '+short(s.at)+' '+time(s.at):''}</small></div>
      </div>`).join('')}</section>
      <section class="panel note"><h2>Hinweise zur Einordnung</h2>
      <p>Unterschiedliche Portale können dieselbe Agenturmeldung übernehmen. Marktpuls fasst übereinstimmende Titel innerhalb von 36 Stunden zusammen. Abweichende Formulierungen können getrennt bleiben. Agenturen erscheinen, wenn der Feed sie nennt.</p>
      <p>Der Quellenmix gewichtet Aktualität und Wirtschaftsbegriffe und bevorzugt die erste Meldung je Anbieter. „Neueste zuerst“ sortiert ausschließlich nach Veröffentlichungszeit. Die Themen werden automatisch zugeordnet.</p>
      <p>FRED und die EZB liefern Tageswerte. Die Veränderung vergleicht den letzten mit dem ersten Wert im gewählten Zeitraum, bei Renditen in Basispunkten. Der zusätzliche Wochenkalender stammt von ${external('https://www.forexfactory.com/calendar','Forex Factory','link')}. Alle Uhrzeiten sind in Berliner Zeit angegeben.</p>
      <p>Der Status zeigt den letzten Datenabruf, nicht das Alter einer Meldung. Bei Störungen bleiben zuletzt geladene Daten sichtbar. Die Merkliste wird nur in diesem Browser gespeichert.</p></section>`
}
function calendarLinks(){
  return `<section class="panel note"><h2>Weitere Kalender</h2><p>Termine direkt beim jeweiligen Anbieter prüfen.</p>
    ${data.sources.filter(s=>s.calendar).map(s=>external(s.calendar,emblem(s.id)+escape(s.name)+icon('ArrowUpRight'),'provider')).join('')}</section>
    <section class="panel note"><h2>Termindaten</h2><p>Die Wochenliste stammt aus dem Export von Forex Factory und zeigt Prognosen und Vorwerte. Bankfeiertage stehen beim jeweiligen Tag. Die Balken zeigen den erwarteten Markteinfluss in drei Stufen.</p><p>Veröffentlichte Ist-Werte liefert das Widget von TradingView. Es lädt erst, wenn du „Ist-Werte“ wählst, und verbindet dann deinen Browser mit TradingView. Die Wahl bleibt gespeichert. Terminnamen sind dort englisch.</p><p>MoM = zum Vormonat<br>YoY = zum Vorjahr</p></section>`
}
let region='DE'
let preferred=read('preferred','EUR')
let currency=''

let harvest, loadingHarvest=false, crop='15', harvestYear=''
async function loadHarvest(){
  if(loadingHarvest)return
  loadingHarvest=true
  try{
    const response=await fetch('/api/harvest',{signal:AbortSignal.timeout(105000)})
    if(!response.ok)throw Error('FAOSTAT nicht erreichbar')
    harvest=await response.json()
  }catch{
    harvest={...harvest,error:'Abruf fehlgeschlagen'}
  }finally{
    loadingHarvest=false
    if($('#ernte'))paint($('#ernte'),harvestView())
  }
}
const harvestView=()=>harvestPanel({harvest,outlook:data.outlook,crop,year:harvestYear})
function showHarvest(year){
  harvestYear=year
  paint($('#ernte'),harvestView())
  $('#harvestYear').focus({preventScroll:true})
}
function economy(){
  const records=data.stats.filter(d=>d.geo===region)
  const buttons=[['DE','de'],['EU27_2020','eu']].map(([id,code])=>`<button data-action="region:${id}" aria-pressed="${region===id}">${flag(code)}${regions[id]}</button>`).join('')
  const table=records.filter(d=>d.harvest).map(d=>{
    const p=d.series.at(-1),prior=d.series.find(x=>+x.time===+p.time-1)
    return `<tr><th scope="row">${d.label}${d.stale?' · Cache':''}</th><td>${escape(p.time)}</td>
      <td>${number(p.value/1000,2)} Mio. t${qualifier(p.note)}</td>
      <td>${prior?number(prior.value/1000,2)+' Mio. t'+qualifier(prior.note):'–'}</td>
      <td>${trend(growth(p.value,prior?.value))}</td><td>${p.yieldPoint?number(p.yieldPoint.value)+' t/ha'+qualifier(p.yieldPoint.note):'–'}</td></tr>`
  }).join('')
  const related=['Agrar','Makro'].map(topic=>{
    const items=data.news.filter(n=>n.category===topic).slice(0,6)
    return `<section class="panel"><div class="panelhead"><h2>${topic==='Agrar'?'Agrarnachrichten':'Konjunkturmeldungen'}</h2><button class="link" data-action="topic:${topic}">Alle ${icon('ArrowRight')}</button></div>
      ${items.map(n=>external(n.url,`<span>${escape(sourceById(n.source).name)} · ${day(n.time)}</span>${escape(n.title)}`,'related')).join('')||empty('Keine Meldungen verfügbar.')}</section>`
  }).join('')
  const name=regions[region]
  return `<div class="economy">${worldPanel(data,currency)}<section class="panel">
    <div class="panelhead"><h2>${icon('Wheat')}Ernteergebnisse</h2><div class="regions">${buttons}<a class="link" href="#ernte">Weltweit ${icon('ArrowRight')}</a></div></div>
    ${table?`<div class="tablewrap" tabindex="0" role="region" aria-label="Erntemengen in Millionen Tonnen"><table><thead><tr><th>Kultur</th><th>Jahr</th><th>Erntemenge</th><th>Vorjahr</th><th>Änderung</th><th>Ertrag</th></tr></thead><tbody>${table}</tbody></table></div>`:empty('Keine Erntedaten verfügbar.')}
    <div class="calfoot">EU-Standardfeuchte · ${name} ${external(datasetLink('apro_cpsh1'),'Eurostat '+icon('ArrowUpRight'),'link')}</div>
    </section>
    <section class="panel" id="ernte"></section>
    <section class="panel"><div class="panelhead"><h2>${icon('ChartSpline')}Volkswirtschaft · ${name}</h2></div>
    <div class="measures">${indicatorTiles(data,region)||empty('Keine Kennzahlen verfügbar.')}</div></section>
    <div class="relatedGrid">${related}</div></div>`
}

function render(){
  if(!data||isWaiting())return
  let body
  if(page==='quellen')body=directory()
  else if(page==='wirtschaft')body=economy()
  else if(page==='kalender')body=`<div class="columns">${calendarPage()}<aside>${calendarLinks()}</aside></div>`
  else{
    body=(page==='uebersicht'?marketTiles(data.market,period)+economyStrip(data,preferred):'')+`<div class="columns">${feed()}<aside>${agenda()}${summary()}</aside></div>`
  }
  keepView($('#content'),()=>{
    replace($('#content'),body)
    if($('#rows'))rows()
    if($('#ernte'))paint($('#ernte'),harvestView())
  })
}
function reset(){
  source=''; category='Alle';query='';limit=15;$('#search').value=''
}
function navigate(){
  const next=route()
  if(next!==page){reset();region='DE';currency=''}
  page=next
  heading()
  render()
  if(page==='wirtschaft')loadHarvest()
  if(location.hash==='#ernte')$('#ernte')?.scrollIntoView()
  else window.scrollTo(0,0)
}
window.onhashchange=navigate
$('#search').oninput=e=>{
  if(page!=='uebersicht' && page!=='merkliste'){
    history.pushState(null,'','#uebersicht')
    page='uebersicht';heading();render()
  }
  query=e.target.value.toLowerCase().trim()
  limit=15
  if($('#rows'))rows()
}
document.addEventListener('keydown',e=>{
  if($('#dialog').open)return
  if(e.key==='/'&&document.activeElement!==$('#search')){
    e.preventDefault();$('#search').focus()
  }
  if(e.key==='Escape'&&document.activeElement===$('#search')){
    $('#search').value='';$('#search').dispatchEvent(new Event('input'));$('#search').blur()
  }
})
function modal(title,body,opener){
  $('#dialog').innerHTML=`<div class="panelhead"><h2 id="dialogTitle">${title}</h2>${btn('close','Schließen','X')}</div>${body}`
  $('#dialog').showModal()
  $('#dialog').onclose=()=>{
    $('#dialog').replaceChildren()
    // Wurde die Seite dahinter neu gezeichnet, findet der Browser das auslösende Element nicht mehr.
    if(document.activeElement===document.body)document.querySelector('[data-action="'+opener+'"]')?.focus({preventScroll:true})
  }
}
function openHistory(series,opener){
  if(!series)return
  modal(escape(series.title),historyPanel(series),opener)
  const plot=$('#dialog .plotarea')
  if(plot)follow(plot,series)
}
document.addEventListener('change',e=>{
  if(e.target.id==='harvestYear'){
    showHarvest(e.target.value)
    return
  }
  if(e.target.id==='order')order=e.target.value
  else if(e.target.id==='source')source=e.target.value
  else if(e.target.id==='currency')currency=e.target.value
  else if(e.target.id==='preferred'){preferred=e.target.value;save('preferred',preferred)}
  else if(e.target.id==='impact')impact=e.target.value
  else return
  limit=15
  render()
  $('#'+e.target.id)?.focus({preventScroll:true})
})
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-action]')
  if(!button)return
  const [action,value]=button.dataset.action.split(':')
  switch(action){
    case 'refresh':load(true);return
    case 'period':period=value;save('period',period);heading();break
    case 'prev':case 'next':{
      const target=days[days.indexOf(currentDay())+(action==='next'?1:-1)]
      if(!target)return
      picked={day:target,on:today()};break
    }
    case 'view':view=value;save('calendarView',view);break
    case 'fx':
      chosen=!value?[]:chosen.includes(value)?chosen.filter(c=>c!==value):[...chosen,value]
      if(chosen.length===traded.length)chosen=[]
      save('calendarCurrencies',chosen);break
    case 'events':impact='';chosen=[];save('calendarCurrencies',chosen);break
    case 'widget':view='actual';save('calendarView',view);location.hash='#kalender';return
    case 'cat':category=categories[value];limit=15;break
    case 'more':limit+=15;rows();return
    case 'reset':reset();break
    case 'save':{
      const item=shown[value]
      if(isSaved(item)){
        saved=saved.filter(n=>n.url!==item.url)
        notice('Aus der Merkliste entfernt')
      }else{
        saved=[item,...saved];notice('In der Merkliste gespeichert')
      }
      save('saved',saved);heading();break
    }
    case 'asset':openHistory(assetSeries(data.market,period,value),button.dataset.action);return
    case 'history':openHistory(seriesOf(data,...value.split('-')),button.dataset.action);return
    case 'region':region=value;break
    case 'crop':
      crop=value
      paint($('#ernte'),harvestView())
      $('#ernte [aria-pressed=true]').focus({preventScroll:true})
      return
    case 'harvest':showHarvest(value);return
    case 'topic':
      history.pushState(null,'','#uebersicht');navigate();category=value;break
    case 'filter':
      history.pushState(null,'','#uebersicht');navigate();source=value;break
    case 'close':$('#dialog').close();return
    default:return
  }
  render()
  document.querySelector('[data-action="'+button.dataset.action+'"]')?.focus({preventScroll:true})
})
heading()
load()
setInterval(()=>{if(!document.hidden&&!$('#dialog').open)load()},REFRESH)
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&!$('#dialog').open&&Date.now()-loadedAt>REFRESH)load()
})
