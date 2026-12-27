import { XMLParser } from 'fast-xml-parser'
import * as he from 'he'

const parser = new XMLParser({parseTagValue:false,processEntities:false})
// Obergrenzen gegen fehlerhafte Antworten. Üblich sind bis zu 50 Einträge und Titel unter 200 Zeichen.
const MAX_ENTRIES=200
const MAX_TITLE=300
const list = entries => [entries].flat().filter(Boolean).slice(0,MAX_ENTRIES)
export const clean = value => typeof value === 'string' ? he.decode(value).replace(/\s+/g,' ').trim() : ''
export function rssItems(text){
  if(/<!DOCTYPE/i.test(text)) throw Error('Kein RSS')
  return list(parser.parse(text).rss?.channel?.item)
}
export const atomEntries = text => list(parser.parse(text).feed?.entry)

/** Meldung mit geprüftem Link und Zeitpunkt, sonst null. */
export function article({source,title,url,date,category,author=''}){
  if(!title || !URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) return null
  const time = Date.parse(date)
  if(!Number.isFinite(time)) return null
  return {source,title:title.length>MAX_TITLE?title.slice(0,MAX_TITLE-1)+'…':title,url,time,category,author}
}
