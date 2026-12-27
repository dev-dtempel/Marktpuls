import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createStore} from '../store.mjs'

const MINUTE=60000
const reply=(body,init)=>new Response(body,init)
const job=(extra={})=>({key:'news',source:'ard',minutes:10,url:'https://example.com/feed',parse:text=>JSON.parse(text),...extra})
async function setup(t,{jobs=[job()],files={},request,headers,clock={now:1e12}}){
  const dir=await mkdtemp(join(tmpdir(),'marktpuls-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  for(const [name,entry] of Object.entries(files))await writeFile(join(dir,name+'.json'),typeof entry==='string'?entry:JSON.stringify(entry))
  const logs=[]
  const store=await createStore({jobs,dir,request,headers,now:()=>clock.now,log:(...args)=>logs.push(args.join(' '))})
  return {store,dir,clock,logs}
}

test('Gespeicherte Daten sind sofort da, während eine Quelle hängt',async t=>{
  let release
  const request=()=>new Promise(resolve=>{release=()=>resolve(reply('["neu"]'))})
  const {store}=await setup(t,{request,files:{news:{data:['alt'],at:1e12-14*60*MINUTE}}})
  const running=store.refresh()
  assert.equal(store.pending(),true)
  assert.deepEqual(store.get('news').data,['alt'])
  release()
  await running
  assert.equal(store.pending(),false)
  assert.deepEqual(store.get('news').data,['neu'])
})

test('Abruffristen gelten, auch nach Fehlern und bei manueller Aktualisierung',async t=>{
  let calls=0,fail=false
  const request=async()=>{calls++;if(fail)throw Error('Netz weg');return reply('["x"]')}
  const {store,clock}=await setup(t,{request,jobs:[job({source:'inv',minutes:60})]})
  await store.refresh();await store.refresh()
  assert.equal(calls,1)
  clock.now+=2*MINUTE
  await store.refresh()
  assert.equal(calls,1)
  fail=true
  await store.refresh(true)
  assert.equal(calls,2)
  assert.deepEqual(store.get('news').data,['x'])
  assert.equal(store.get('news').error,'Abruf fehlgeschlagen')
  clock.now+=5*MINUTE
  await store.refresh()
  assert.equal(calls,2)
  fail=false
  clock.now+=6*MINUTE
  await store.refresh()
  assert.equal(calls,3)
  assert.equal(store.get('news').error,undefined)
})

test('Langsame Statistikreihen lassen sich nicht im Minutentakt erzwingen',async t=>{
  let calls=0
  const request=async()=>{calls++;return reply('["x"]')}
  const {store,clock}=await setup(t,{request,jobs:[job({source:'imf',kind:'global',minutes:720})]})
  await store.refresh()
  clock.now+=5*MINUTE
  await store.refresh(true)
  assert.equal(calls,1)
})

test('Anbieter mit festem Abrufabstand und Monatsberichte lassen sich nicht erzwingen',async t=>{
  const seen=[]
  const request=async url=>{seen.push(url);return reply('["x"]')}
  const {store,clock}=await setup(t,{request,jobs:[job({key:'fn',source:'fn'}),job({key:'outlook',source:'usda',kind:'outlook',minutes:720})]})
  await store.refresh()
  clock.now+=5*MINUTE
  await store.refresh(true)
  assert.equal(seen.length,2)
})

test('Der große Hintergrundimport lässt sich nicht erzwingen',async t=>{
  let calls=0
  const request=async()=>{calls++;return reply('["x"]')}
  const {store,clock}=await setup(t,{request,jobs:[job({key:'ernte',source:'fao',minutes:1440,detached:true})]})
  await store.run('ernte')
  clock.now+=5*MINUTE
  await store.refresh(true)
  await store.run('ernte')
  assert.equal(calls,1)
})

test('Gleichzeitige Aufrufe teilen sich einen Abruf',async t=>{
  let calls=0
  const request=async()=>{calls++;return reply('["x"]')}
  const {store}=await setup(t,{request})
  await Promise.all([store.refresh(),store.refresh(true),store.run('news')])
  assert.equal(calls,1)
})

test('Kanäle einer Spur laufen nacheinander, ein Ausfall hält die übrigen nicht auf',async t=>{
  let active=0,most=0
  const order=[]
  const request=async url=>{
    active++
    most=Math.max(most,active)
    order.push(url)
    await new Promise(done=>setTimeout(done,5))
    active--
    if(url==='https://b.example')throw Error('Netz weg')
    return reply('["x"]')
  }
  const names=['a','b','c']
  const {store}=await setup(t,{request,jobs:names.map(key=>job({key,url:'https://'+key+'.example',lane:'sec'}))})
  const all=store.refresh()
  assert.equal(store.pending(),true)
  await all
  assert.equal(most,1)
  assert.deepEqual(order,names.map(key=>'https://'+key+'.example'))
  assert.deepEqual(names.map(key=>store.get(key).error),[undefined,'Abruf fehlgeschlagen',undefined])
  assert.equal(store.pending(),false)
})

test('Archive werden nur bei Änderung neu geladen',async t=>{
  const seen=[]
  const request=async(url,{headers})=>{
    seen.push(headers['If-Modified-Since'])
    return seen.length===1?reply(new Uint8Array([1,2]),{headers:{'last-modified':'Tue, 22 Dec 2026 16:12:41 GMT'}}):reply(null,{status:304})
  }
  const {store,clock,dir}=await setup(t,{request,jobs:[job({binary:true,parse:bytes=>[...bytes]})]})
  await store.refresh()
  clock.now+=11*MINUTE
  await store.refresh()
  assert.deepEqual(seen,[undefined,'Tue, 22 Dec 2026 16:12:41 GMT'])
  assert.deepEqual(store.get('news'),{data:[1,2],at:clock.now,modified:'Tue, 22 Dec 2026 16:12:41 GMT'})
  assert.equal(JSON.parse(await readFile(join(dir,'news.json'),'utf8')).at,clock.now)
})

test('Mehrere Adressen: die erste vorhandene Datei zählt, andere Fehler brechen ab',async t=>{
  const seen=[],answers={'https://a.example':404,'https://b.example':200,'https://c.example':200}
  const request=async url=>{seen.push(url);return reply('["x"]',{status:answers[url]})}
  const {store,clock}=await setup(t,{request,jobs:[job({url:now=>{assert.equal(now,clock.now);return Object.keys(answers)}})]})
  await store.refresh()
  assert.deepEqual(seen,['https://a.example','https://b.example'])
  assert.deepEqual(store.get('news').data,['x'])
  answers['https://a.example']=503
  clock.now+=11*MINUTE
  await store.refresh()
  assert.equal(seen.length,3)
  assert.equal(store.get('news').error,'HTTP 503')
  Object.assign(answers,{'https://a.example':404,'https://b.example':404,'https://c.example':404})
  clock.now+=11*MINUTE
  await store.refresh()
  assert.equal(seen.length,6)
  assert.equal(store.get('news').error,'HTTP 404')
})

test('Nach geänderter Aufbereitung werden gespeicherte Daten neu geladen',async t=>{
  const seen=[]
  const request=async(url,{headers})=>{seen.push(headers['If-Modified-Since']);return reply('["neu"]')}
  const old={data:['alt'],at:1e12-MINUTE,modified:'Tue, 22 Dec 2026 16:12:41 GMT'}
  const jobs=[job({key:'gleich'}),job({key:'neuer',version:2,binary:true,parse:bytes=>JSON.parse(new TextDecoder().decode(bytes))})]
  const {store,dir}=await setup(t,{jobs,request,files:{gleich:old,neuer:old}})
  assert.deepEqual(store.get('gleich').data,['alt'])
  assert.equal(store.get('neuer'),undefined)
  await store.refresh()
  assert.deepEqual(seen,[undefined])
  assert.equal(JSON.parse(await readFile(join(dir,'neuer.json'),'utf8')).version,2)
})

test('Leere Antworten und HTTP-Fehler behalten den letzten guten Stand',async t=>{
  const answers=[reply('["gut"]'),reply('[]'),reply('',{status:503})]
  const {store,clock,dir,logs}=await setup(t,{request:async()=>answers.shift()})
  await store.refresh()
  clock.now+=11*MINUTE
  await store.refresh()
  assert.equal(store.get('news').error,'Abruf fehlgeschlagen')
  clock.now+=11*MINUTE
  await store.refresh()
  assert.equal(store.get('news').error,'HTTP 503')
  assert.deepEqual(store.get('news').data,['gut'])
  assert.equal(logs.length,2)
  assert.deepEqual(await readdir(dir),['news.json'])
})

test('Kanäle ohne laufende Meldungen gelten nicht als gestört',async t=>{
  const {store}=await setup(t,{request:async()=>reply('[]'),jobs:[job({mayBeEmpty:true}),job({key:'andere'})]})
  await store.refresh()
  assert.deepEqual([store.get('news').data,store.get('news').error],[[],undefined])
  assert.equal(store.get('andere').error,'Abruf fehlgeschlagen')
})

test('Zu große Antworten werden abgebrochen, der letzte gute Stand bleibt',async t=>{
  let isCanceled=false,parts=1024
  const huge=new ReadableStream({pull:stream=>parts--?stream.enqueue(new Uint8Array(1024)):stream.close(),cancel(){isCanceled=true}})
  const answers=[reply('["gut"]'),reply(huge)]
  const {store,clock,logs}=await setup(t,{request:async()=>answers.shift(),jobs:[job({maxBytes:64*1024})]})
  await store.refresh()
  clock.now+=11*MINUTE
  await store.refresh()
  assert.equal(isCanceled,true)
  assert.deepEqual([store.get('news').data,store.get('news').error],[['gut'],'Abruf fehlgeschlagen'])
  assert.match(logs[0],/größer als/)
})

test('Archive kommen vollständig und in eigenem Speicher an',async t=>{
  const parts=[new Uint8Array(5000).fill(1),new Uint8Array(3).fill(2)]
  const stream=new ReadableStream({start(c){parts.forEach(part=>c.enqueue(part));c.close()}})
  const parse=bytes=>{
    // Der FAO-Import übergibt den Speicher an einen anderen Thread.
    const moved=new Uint8Array(structuredClone(bytes.buffer,{transfer:[bytes.buffer]}))
    return [moved.length,moved[4999],moved.at(-1)]
  }
  const {store}=await setup(t,{request:async()=>reply(stream),jobs:[job({binary:true,parse})]})
  await store.refresh()
  assert.deepEqual(store.get('news').data,[5003,1,2])
})

test('Alte oder beschädigte Dateien werden beim Start übergangen',async t=>{
  const jobs=[job({key:'alt'}),job({key:'kaputt'}),job({key:'ernte',keep:true})]
  const old={data:['x'],at:1e12-8*1440*MINUTE}
  const {store,logs}=await setup(t,{jobs,request:async()=>reply('["x"]'),files:{alt:old,kaputt:'{',ernte:old}})
  assert.equal(store.get('alt'),undefined)
  assert.equal(store.get('kaputt'),undefined)
  assert.deepEqual(store.get('ernte').data,['x'])
  assert.equal(logs.length,1)
})

test('Ein großer Hintergrundimport zählt nicht als laufende Aktualisierung',async t=>{
  let release
  const request=()=>new Promise(resolve=>{release=()=>resolve(reply('["x"]'))})
  const {store}=await setup(t,{request,jobs:[job({key:'ernte',detached:true})]})
  const all=store.refresh()
  assert.equal(store.pending(),false)
  await all
  release()
  await store.run('ernte')
  assert.deepEqual(store.get('ernte').data,['x'])
})

test('Ein Schreibfehler macht frische Daten nicht unbrauchbar',async t=>{
  const {store,dir,logs}=await setup(t,{request:async()=>reply('["x"]')})
  await rm(dir,{recursive:true})
  await store.refresh()
  assert.deepEqual(store.get('news').data,['x'])
  assert.equal(store.get('news').error,undefined)
  assert.equal(logs.length,1)
})

test('Zugangsdaten folgen keiner Weiterleitung',async t=>{
  const seen={}
  const request=async(url,{headers,redirect})=>{seen[url]=[headers.Authorization,redirect];return reply('["x"]')}
  const headers=({source})=>source==='te'?{Authorization:'geheim'}:{}
  const jobs=[job({key:'te',source:'te',url:'https://a.example'}),job({url:'https://b.example'})]
  const {store}=await setup(t,{request,headers,jobs})
  await store.refresh()
  assert.deepEqual(seen,{'https://a.example':['geheim','error'],'https://b.example':[undefined,'follow']})
})

test('Zugangsdaten erscheinen nicht im Protokoll',async t=>{
  const headers=({source})=>source==='te'?{Authorization:'geheim\nkaputt'}:{}
  const request=async(url,options)=>{new Headers(options.headers);throw Error('Netz weg')}
  const jobs=[job({key:'te',source:'te'}),job()]
  const {store,logs}=await setup(t,{request,headers,jobs})
  await store.refresh()
  assert.deepEqual(logs.toSorted(),['news Netz weg','te Abruf fehlgeschlagen'])
})
