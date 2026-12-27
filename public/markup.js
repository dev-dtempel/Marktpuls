// Bausteine für HTML, Zahlen und Zeitangaben. Ohne Zugriff auf die Seite, deshalb auch in Tests nutzbar.
import {dayKey} from './logic.js'

export const escape = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const icon = name => `<svg aria-hidden="true"><use href="/symbols.svg#${name}"/></svg>`
export const external = (url,body,cls='') => `<a class="${cls}" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${body}</a>`
export const btn = (act,label,name,cls='icon')=>`<button class="${cls}" data-action="${act}" aria-label="${label}" title="${label}">${icon(name)}</button>`
export const flag = code => `<img class="flag" alt="" src="/flag/${escape(code)}.svg">`
const initials={ecb:'EZB',estat:'EU',dest:'DE',imf:'IWF'}
export function emblem(id){
  const label=Object.hasOwn(initials,id)?initials[id]:String(id).toUpperCase().slice(0,4)
  return `<span class="emblem ${escape(id)}" aria-hidden="true">${escape(label)}</span>`
}
export const empty = text => `<div class="blank">${text}</div>`
/** Statuszeichen eines Anbieters, etwa „geschätzt“. */
export const qualifier = text => text?` <small class="qualifier">${escape(text)}</small>`:''
export function select(action,label,items,value){
  return `<label class="select">${icon(action==='source'?'SlidersHorizontal':'ListFilter')}<select id="${action}" aria-label="${label}">${items.map(([id,text])=>`<option value="${escape(id)}" ${id===value?'selected':''}>${escape(text)}</option>`).join('')}</select>${icon('ChevronDown')}</label>`
}

export const format = (date,options)=>new Date(date).toLocaleString('de-DE',{timeZone:'Europe/Berlin',...options})
export const time = d=>format(d,{hour:'2-digit',minute:'2-digit'})
export const day = d=>format(d,{day:'2-digit',month:'2-digit',year:'numeric'})
export const short = d=>format(d,{day:'2-digit',month:'short'})
export const long = d=>format(d,{weekday:'long',day:'numeric',month:'long'})
export const today = ()=>dayKey(Date.now())
/** Tag mit Monat, das Jahr nur außerhalb des laufenden Jahres. */
export const since = date=>format(date,{day:'numeric',month:'short',...(date.slice(0,4)===today().slice(0,4)?{}:{year:'numeric'})})
/** Zeitraum einer Statistik als Text: Jahr, Quartal, Monat oder Tag. */
export function periodText(v){
  if(v.includes('Q'))return v.slice(-2)+' '+v.slice(0,4)
  if(v.length===7)return format(v+'-01',{month:'short',year:'numeric'})
  return /^\d{4}-\d\d-\d\d$/.test(v)?day(v):v
}
export const periodName = v=>escape(periodText(v))

export const number = (v,dec=2,max=dec)=>v.toLocaleString('de-DE',{minimumFractionDigits:dec,maximumFractionDigits:max})
// Ohne Vorzeichen, sobald die Rundung null ergibt.
export const percent = v=>{
  const rounded=Math.round(v*10)/10||0
  return (rounded>0?'+':'')+number(rounded,1)+' %'
}
/** Veränderung in Prozent, ohne Vergleichswert null. */
export const growth = (now,before)=>before?(now/before-1)*100:null
export const trend = v=>v===null?'–':`<span class="${['change negative','change','change positive'][Math.sign(Math.round(v*10))+1]}">${percent(v)}</span>`
