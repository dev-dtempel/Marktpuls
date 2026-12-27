// Marktkacheln der Übersicht und die Reihen dahinter.
import {sparkline} from './chart.js'
import {change} from './logic.js'
import {day,external,flag,icon,number,short} from './markup.js'

/** Handelstage je Zeitraum. */
export const periods={ '1W':5, '1M':21, '3M':63 }
const instruments=[
  ['SP500','S&P 500','us',2,'','https://fred.stlouisfed.org/series/SP500'],
  ['EURUSD','EUR/USD','eu',4,'','https://data.ecb.europa.eu/data/datasets/EXR/EXR.D.USD.EUR.SP00.A'],
  ['DGS10','US-Rendite 10J','Landmark',2,' %','https://fred.stlouisfed.org/series/DGS10'],
  ['DCOILBRENTEU','Brent-Öl','Droplet',2,' $','https://fred.stlouisfed.org/series/DCOILBRENTEU']
]
/** Werte einer Kachel im gewählten Zeitraum, mit Veränderung zum ersten Wert. */
export function assetSeries(market,period,id){
  const [,label,,decimals,unit,url]=instruments.find(item=>item[0]===id)
  const values=(market[id]?.values??[]).slice(-periods[period]-1)
  if(values.length<2)return null
  const points=values.map(([time,value])=>({time,value}))
  const first=points[0],isRate=id==='DGS10'
  const show=value=>number(value,decimals)+unit
  const delta=change(first.value,points.at(-1).value,isRate)
  const difference=(delta.value>0?'+':'')+number(delta.value,delta.decimals)+' '+delta.unit
  return {
    title:label+' · '+period,points,unit,show,url,stale:market[id].stale,provider:id==='EURUSD'?'ECB Data Portal':'FRED',
    tone:delta.value<0?'negative':'positive',
    badge:`<span class="delta">${delta.value!==0?icon(delta.value<0?'ArrowDownRight':'ArrowUpRight'):''}${difference}</span>`,
    info:`${isRate?'Veränderung in Basispunkten':'Relative Veränderung'} über ${points.length-1} Handelstage gegenüber ${show(first.value)} am ${day(first.time)}.${isRate?' 100 Basispunkte (Bp) sind ein Prozentpunkt.':''} Die Werte stammen aus Tagesreihen und können zeitversetzt erscheinen.`
  }
}
function tile(market,period,[id,label,glyph,,,url]){
  const symbol=glyph.length===2?flag(glyph):icon(glyph)
  const title=`<span class="instrument"><span class="asset ${id}">${symbol}</span>${label}</span>`
  const series=assetSeries(market,period,id)
  if(!series)return `<div class="panel assetbox">${title}${external(url,'Zur Datenquelle ↗','link')}</div>`
  const {points,show,tone,badge,stale}=series,{time,value}=points.at(-1)
  return `<button class="panel assetbox ${tone}" data-action="asset:${id}" aria-haspopup="dialog" title="Datenstand ${day(time)} · ${points.length-1} Handelstage">
    <span class="assethead">${title}<span class="stamp">${stale?'Cache · ':''}${short(time)}</span></span><span class="price">${show(value)}${badge}</span>${sparkline(points,{area:id})}</button>`
}
export const marketTiles=(market,period)=>`<section aria-label="Marktdaten" id="markets">${instruments.map(item=>tile(market,period,item)).join('')}</section>`
