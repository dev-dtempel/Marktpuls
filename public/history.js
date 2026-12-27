// Fenster „Verlauf“: Diagramm, Spanne, Wertetabelle und Quelle einer Zeitreihe.
import {chart,layout,nearest} from './chart.js'
import {change} from './logic.js'
import {escape,external,icon,number,periodText,qualifier} from './markup.js'

/** Geltungszeitraum eines Werts. Stufenreihen beginnen mit dem Satz, der schon vorher galt. */
function label({points,steps},{time}){
  if(!steps)return periodText(time)
  return time===points[0].time?'Anfang '+time.slice(0,4):'ab '+periodText(time)
}
const describe=series=>p=>[series.show(p.value),label(series,p)]
const labelled=(series,p)=>series.show(p.value)+' ('+escape(label(series,p))+')'
function span(series){
  const {points}=series
  const pick=isBetter=>points.reduce((best,p)=>isBetter(p.value,best.value)?p:best)
  return `Höchster Wert ${labelled(series,pick((a,b)=>a>b))}, niedrigster ${labelled(series,pick((a,b)=>a<b))}.`
}
function move(before,after){
  if(!before)return '–'
  const {value,unit}=change(before.value,after.value,true)
  return (value>0?'+':'')+number(value,0)+' '+unit
}
function valueTable(series){
  const {points,steps,show}=series
  // Ein Vermerk für die ganze Reihe steht schon beim aktuellen Wert.
  const isCommon=points.every(p=>p.note===points[0].note)
  const rows=points.map((p,i)=>`<tr><th scope="row">${escape(label(series,p))}</th><td>${show(p.value)}${isCommon?'':qualifier(p.note)}</td>${steps?`<td>${move(points[i-1],p)}</td>`:''}</tr>`)
  return `<details><summary>Werte als Tabelle</summary><div class="tablewrap" tabindex="0" role="region" aria-label="Werte als Tabelle"><table>
    <thead><tr><th>Zeitraum</th><th>Wert</th>${steps?'<th>Änderung</th>':''}</tr></thead><tbody>${rows.reverse().join('')}</tbody></table></div></details>`
}
/** Inhalt des Fensters. `show` formatiert einen Wert, `badge` ist fertiges HTML neben der Zahl. */
export function historyPanel(series){
  const {points,steps,end,unit,show,badge,tone='',info,url,provider}=series
  const picture=chart(points,{steps,end,unit,describe:describe(series)})
  return `<div class="history ${tone}"><div class="price">${show(points.at(-1).value)}${badge}</div><p>${escape(info)}</p>
    ${picture}<p>${picture?span(series):'Für diese Reihe liegt nur ein Wert vor.'}</p>
    ${picture&&valueTable(series)}${external(url,escape(provider)+' öffnen '+icon('ArrowUpRight'),'link')}</div>`
}
// Oberhalb dieser Höhe in Prozent würde die Wertanzeige am oberen Rand die Linie verdecken.
const TOP=32
/** Führt Fadenkreuz und Wertanzeige mit dem Zeiger oder den Pfeiltasten. */
export function follow(plot,series){
  const {steps}=series,{points}=layout(series.points,series)
  const slider=plot.querySelector('input'),tip=plot.querySelector('.tip')
  const show=(i,x=points[i].x)=>{
    const texts=describe(series)(points[i])
    slider.value=i
    slider.setAttribute('aria-valuetext',texts.join(' · '))
    for(const [place,text] of texts.entries())tip.children[place].textContent=text
    // Neben dem Fadenkreuz und auf der freien Seite der Linie.
    tip.classList.toggle('left',x>50)
    tip.classList.toggle('low',points[i].y<TOP)
    plot.style.setProperty('--x',x+'%')
    plot.style.setProperty('--y',points[i].y+'%')
    plot.classList.add('active')
  }
  const track=e=>{
    const {left,width}=plot.getBoundingClientRect()
    const x=Math.min(100,Math.max(0,(e.clientX-left)/width*100))
    const i=nearest(points,x,steps)
    show(i,steps?x:undefined)
  }
  const hide=()=>plot.classList.remove('active')
  plot.addEventListener('pointermove',track)
  plot.addEventListener('pointerdown',track)
  plot.addEventListener('click',e=>{slider.focus({preventScroll:true});track(e)})
  plot.addEventListener('pointerleave',()=>plot.contains(document.activeElement)?show(+slider.value):hide())
  slider.addEventListener('focus',()=>show(+slider.value))
  slider.addEventListener('input',()=>show(+slider.value))
  slider.addEventListener('blur',hide)
}
