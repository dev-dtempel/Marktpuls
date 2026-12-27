import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import * as icons from 'lucide'
import { mergeNews,sources } from './feeds.mjs'
import { withoutReposts } from './topics.mjs'

// So lange wartet eine Anfrage höchstens auf neue Daten. Der Rest läuft im Hintergrund weiter.
const FIRST_WAIT=2500
const FORCED_WAIT=4000
const passive={te:'Schlüssel fehlt',eqs:'Direktlink',tv:'Auf Abruf'}
const assets={
  '/':'public/index.html','/style.css':'public/style.css','/logo.svg':'public/logo.svg',
  '/inter.woff2':'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
}
const sprite=['Globe','Wheat','ChartSpline','LayoutDashboard','CalendarDays','Layers','Bookmark','Search','Sun','Moon','RefreshCw','Newspaper','SlidersHorizontal','ChevronDown','ChevronLeft','ChevronRight','ArrowRight','ArrowUpRight','X','Landmark','Droplet','ArrowDownRight','ListFilter'].map(name=>{
  const paths=icons[name].map(([tag,attr])=>'<'+tag+' '+Object.entries(attr).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')
  return '<symbol id="'+name+'" viewBox="0 0 24 24">'+paths+'</symbol>'
}).join('')
const protection=new Map([
  ['Referrer-Policy','no-referrer'],['X-Content-Type-Options','nosniff'],['Cross-Origin-Resource-Policy','same-origin'],
  ['Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-src https://www.tradingview-widget.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"]
])
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.woff2':'font/woff2'}

function connections(store,jobs,news){
  return sources.map(s=>{
    const entries=jobs.filter(j=>j.source===s.id).map(j=>store.get(j.key))
    const times=entries.map(e=>e?.at).filter(Boolean)
    const error=entries.find(e=>e?.error)?.error
    const state=!entries.length ? passive[s.id] : error ? (times.length ? 'Eingeschränkt':'Nicht erreichbar') : times.length ? 'Verbunden' : 'Wird geladen'
    return {...s,state,error,at:times.length?Math.max(...times):null,feed:news.some(n=>n.source===s.id)}
  })
}
function snapshot(store,jobs){
  const news=[],market={},calendar=[],holidays=[],stats=[],global=[],outlook=[]
  const lists={statistics:stats,global,outlook}
  let at=0
  for(const job of jobs.filter(j=>!j.detached)){
    const entry=store.get(job.key)
    if(!entry?.data) continue
    at=Math.max(at,entry.at)
    if(job.kind==='market') market[job.key]={values:entry.data,stale:!!entry.error}
    else if(job.kind==='calendar') for(const e of entry.data) (e.impact==='Holiday'?holidays:calendar).push(e)
    else if(Object.hasOwn(lists,job.kind)) lists[job.kind].push(...entry.data.map(d=>({...d,stale:!!entry.error})))
    else news.push(...entry.data)
  }
  const {error:calendarError,at:calendarAt}=store.get('calendar')??{}
  return {news:mergeNews(withoutReposts(news)),market,stats,global,outlook,calendar,holidays,calendarError,calendarAt,sources:connections(store,jobs,news),at,pending:store.pending()}
}
const json=(res,body)=>res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(body))
async function api({pathname,searchParams},res,store,jobs){
  if(pathname==='/api/harvest'){
    const loading=store.run('harvest')
    if(!store.get('harvest')?.data) await loading
    return json(res,store.get('harvest'))
  }
  if(pathname!=='/api/data') return res.writeHead(404).end()
  const forced=searchParams.get('refresh')==='1'
  const isEmpty=!jobs.some(job=>!job.detached&&store.get(job.key)?.data)
  const refreshing=store.refresh(forced)
  const wait=forced?FORCED_WAIT:isEmpty?FIRST_WAIT:0
  if(wait) await Promise.race([refreshing,delay(wait,null,{ref:false})])
  return json(res,snapshot(store,jobs))
}
async function page({pathname},res){
  if(pathname==='/symbols.svg') return res.writeHead(200,{'Content-Type':'image/svg+xml'}).end('<svg xmlns="http://www.w3.org/2000/svg">'+sprite+'</svg>')
  let file=Object.hasOwn(assets,pathname)?assets[pathname]:null
  if(/^\/[a-z]+\.js$/.test(pathname)) file='public'+pathname
  if(/^\/flag\/[a-z]{2}\.svg$/.test(pathname)) file='node_modules/flag-icons/flags/4x3/'+pathname.slice(6)
  if(!file) return res.writeHead(404).end()
  const body=await readFile(new URL(file,import.meta.url))
  res.writeHead(200,{'Content-Type':types[extname(file)],'Cache-Control':'no-cache'}).end(body)
}
/** Lokaler Dienst. Antwortet nur auf Anfragen an die eigene Adresse. */
export function createApp({store,jobs}){
  return createServer(async(req,res)=>{
    try{
      res.setHeaders(protection)
      const port=req.socket.localPort
      if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host)) return res.writeHead(403).end()
      const url=new URL(req.url,'http://localhost')
      if(!url.pathname.startsWith('/api/')) return await page(url,res)
      if(!['same-origin','none',undefined].includes(req.headers['sec-fetch-site'])) return res.writeHead(403).end()
      return await api(url,res,store,jobs)
    }catch(e){res.writeHead(e.code==='ENOENT'?404:500).end()}
  })
}
