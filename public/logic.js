// Rechenregeln ohne Zugriff auf die Seite. Browser, Server und Tests nutzen dieselbe Fassung.
const MINUTE=60000
const GRACE=30*MINUTE
const STALE=30*MINUTE
const priority={High:0,Medium:1,Low:2}
const isOpen=(event,now)=>event.time>=now-GRACE
const byTime=(a,b)=>a.time-b.time

/** Kalendertag als JJJJ-MM-TT in der angegebenen Zeitzone. */
export const dayKey=(time,timeZone='Europe/Berlin')=>new Date(time).toLocaleDateString('sv-SE',{timeZone})

/** Renditen und Zinsen ändern sich in Basispunkten, Kurse in Prozent. */
export function change(first,latest,isRate){
  return isRate?{value:Math.round((latest-first)*100)||0,unit:'Bp',decimals:0}:{value:(latest/first-1)*100,unit:'%',decimals:2}
}

/** Tage mit Terminen oder Bankfeiertagen, aufsteigend. */
export const eventDays=(events,holidays=[])=>[...new Set([...events.map(e=>dayKey(e.time)),...holidays.map(h=>h.date)])].sort()

export const hasOpenEvents=(events,now)=>events.some(e=>isOpen(e,now))

/** Tag des nächsten Termins, danach der nächste Feiertag, zuletzt der letzte bekannte Tag. */
export function defaultDay(days,events,now){
  const next=events.filter(e=>isOpen(e,now)).toSorted(byTime)[0]
  return next?dayKey(next.time):days.find(d=>d>dayKey(now))??days.at(-1)??''
}

/** Offene Termine eines Tages. Bei Platzmangel gehen wichtige Termine vor. */
export function nextEvents(items,now,limit=5){
  const open=items.filter(e=>isOpen(e,now))
  const pool=open.length?open:items
  const shown=pool.toSorted((a,b)=>priority[a.impact]-priority[b.impact]||byTime(a,b)).slice(0,limit).toSorted(byTime)
  return {shown,more:pool.length-shown.length}
}

/** Termine zur Suche in Kleinschreibung. Offene stehen vor vergangenen, jeweils die zeitlich nächsten zuerst. */
export function findEvents(events,query,now,names={},limit=5){
  if(!query)return {shown:[],more:0}
  const found=events.filter(e=>[e.title,e.original,e.currency,names[e.currency]].join(' ').toLowerCase().includes(query)).toSorted(byTime)
  const ordered=[...found.filter(e=>isOpen(e,now)),...found.filter(e=>!isOpen(e,now)).reverse()]
  return {shown:ordered.slice(0,limit),more:Math.max(0,ordered.length-limit)}
}

/** Betriebszustand: ok, warn (Teilausfall), old (keine neuen Daten), down (alles gestört), busy (Abruf läuft). */
export function health({sources,at,pending},now){
  const failed=sources.filter(s=>s.error).length
  const live=sources.filter(s=>s.error||s.at).length
  if(live?failed===live:!pending)return {level:'down',failed}
  if(!live||now-at>STALE)return {level:pending?'busy':'old',failed}
  return {level:failed?'warn':'ok',failed}
}

/** Währungen des Kalenders in der Reihenfolge der Filterleiste. */
export const traded=['USD','EUR','GBP','JPY','CHF','CAD','AUD','NZD','CNY']

/** Termine ohne eigene Währung, etwa OPEC-Treffen, bleiben bei jeder Auswahl sichtbar. */
export function inCurrencies(currency,chosen){
  const code=currency==='CNH'?'CNY':currency
  return !chosen.length||!traded.includes(code)||chosen.includes(code)
}

export function holidayLabel(holidays,date){
  const today=holidays.filter(h=>h.date===date)
  const names=[...new Set(today.map(h=>h.currency))].map(currency=>{
    const regions=[...new Set(today.filter(h=>h.currency===currency).map(h=>h.region))].filter(Boolean)
    return currency+(regions.length?' ('+regions.join(', ')+')':'')
  })
  return names.length?'Bankfeiertag: '+names.join(', '):''
}

/** Jüngste Änderung einer Zinsreihe, die nur Änderungen enthält. */
export function lastMove(points){
  const [prior,last]=points.slice(-2)
  return last?{...change(prior.value,last.value,true),time:last.time}:null
}
