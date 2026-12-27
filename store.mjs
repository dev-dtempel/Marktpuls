import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const MINUTE=60000
const MAX_AGE=7*1440*MINUTE
const RETRY_MINUTES=10
const TIMEOUT=9000
// Übliche Antworten bleiben unter 3 MB. Das FAO-Archiv nennt eine eigene Grenze.
const MAX_BYTES=10*1024*1024
const AGENT='Marktpuls/1.0 (local RSS reader)'
// Diese Anbieter geben feste Abrufabstände vor.
const paced=new Set(['ard','ff','fn'])
const slow=new Set(['global','outlook'])
const canForce=job=>!slow.has(job.kind)&&!job.detached&&!paced.has(job.source)

async function restore(jobs,dir,now,log){
  const cache=new Map()
  for(const {key,keep,version} of jobs){
    try{
      const entry=JSON.parse(await readFile(join(dir,key+'.json'),'utf8'))
      // Nach geänderter Aufbereitung passt der gespeicherte Inhalt nicht mehr zur Anzeige.
      if(entry.version===version&&Array.isArray(entry.data)&&(keep||entry.at>now()-MAX_AGE))cache.set(key,entry)
    }catch(e){if(e.code!=='ENOENT')log(key,e.message)}
  }
  return cache
}

/** Bei mehreren Adressen zählt die erste vorhandene Datei. */
async function open(request,addresses,options){
  for(const address of addresses.slice(0,-1)){
    const response=await request(address,options)
    if(response.status!==404)return response
    await response.body?.cancel()
  }
  return request(addresses.at(-1),options)
}
/** Liest eine Antwort bis zur Obergrenze. Was darüber hinausgeht, wird nicht mehr empfangen. */
async function read(response,limit){
  const parts=[]
  let size=0
  for await(const part of response.body??[]){
    size+=part.byteLength
    if(size>limit)throw Error('Antwort größer als '+limit+' Byte')
    parts.push(part)
  }
  return new Blob(parts).bytes()
}

/**
 * Lädt Datenkanäle nach ihren Abruffristen und hält den letzten guten Stand bereit.
 * Kanäle mit `detached` laufen im Hintergrund und zählen nicht als laufende Aktualisierung.
 * Kanäle mit gleicher `lane` laufen nacheinander. Mit `mayBeEmpty` ist auch eine leere Liste gültig.
 */
export async function createStore({jobs,dir,request=fetch,headers=()=>({}),now=Date.now,log=console.warn}){
  await mkdir(dir,{recursive:true})
  const cache=await restore(jobs,dir,now,log)
  const running=new Map()
  const lanes=new Map()

  async function keep(key,entry){
    cache.set(key,entry)
    const file=join(dir,key+'.json')
    try{
      await writeFile(file+'.tmp',JSON.stringify(entry))
      await rename(file+'.tmp',file)
    }catch(e){log(key,'nicht gespeichert:',e.message)}
  }
  async function receive(job){
    const old=cache.get(job.key)
    const extra=headers(job)
    const known=job.binary&&old?.data&&old.modified
    const addresses=typeof job.url==='function'?job.url(now()):[job.url]
    const response=await open(request,addresses,{
      headers:{'User-Agent':AGENT,...extra,...(known?{'If-Modified-Since':known}:{})},
      redirect:extra.Authorization?'error':'follow',
      signal:AbortSignal.timeout(job.timeout??TIMEOUT)
    })
    const version=job.version&&{version:job.version}
    if(response.status===304&&known)return {data:old.data,at:now(),modified:known,...version}
    if(!response.ok)throw Error('HTTP '+response.status)
    const bytes=await read(response,job.maxBytes??MAX_BYTES)
    const raw=job.binary?bytes:new TextDecoder().decode(bytes)
    const data=await job.parse(raw)
    if(!data.length&&!job.mayBeEmpty&&!(job.source==='inv'&&raw.includes('<item>')))throw Error('Keine gültigen Daten')
    return {data,at:now(),modified:response.headers.get('last-modified'),...version}
  }
  async function update(job){
    try{
      await keep(job.key,await receive(job))
    }catch(e){
      const error=/^HTTP \d+$/.test(e.message)?e.message:'Abruf fehlgeschlagen'
      // Ausführliche Fehlertexte können Zugangsdaten aus dem Anfragekopf enthalten.
      log(job.key,headers(job).Authorization?error:e.message)
      cache.set(job.key,{...cache.get(job.key),attempt:now(),error})
    }
  }
  function enqueue(job){
    if(!job.lane)return update(job)
    const turn=Promise.resolve(lanes.get(job.lane)).then(()=>update(job))
    lanes.set(job.lane,turn)
    return turn
  }
  function isDue(job,force){
    const old=cache.get(job.key)
    const minutes=force&&canForce(job)?1:old?.error?RETRY_MINUTES:job.minutes
    return now()-(old?.attempt||old?.at||0)>=minutes*MINUTE
  }
  function start(job,force=false){
    if(!running.has(job.key)&&isDue(job,force))running.set(job.key,enqueue(job).finally(()=>running.delete(job.key)))
    return running.get(job.key)
  }
  return {
    get:key=>cache.get(key),
    pending:()=>jobs.some(job=>!job.detached&&running.has(job.key)),
    run:key=>Promise.resolve(start(jobs.find(job=>job.key===key))),
    refresh:(force=false)=>Promise.all(jobs.map(job=>[job,start(job,force)]).filter(([job])=>!job.detached).map(([,task])=>task))
  }
}
