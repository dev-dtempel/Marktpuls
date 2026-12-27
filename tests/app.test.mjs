import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {request as httpRequest} from 'node:http'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createApp} from '../app.mjs'
import {jobs} from '../feeds.mjs'
import {harvestJob} from '../harvest.mjs'
import {createStore} from '../store.mjs'

const HOUR=3600000
const story={source:'ard',title:'DAX steigt',url:'https://example.com/1',time:1,category:'Märkte',author:''}
const event={title:'FOMC-Sitzungsprotokoll',original:'FOMC Meeting Minutes',time:2,currency:'USD',impact:'High',forecast:'',previous:''}
const holiday={title:'Bankfeiertag',original:'Bank Holiday',time:3,currency:'USD',impact:'Holiday',date:'2027-01-01',region:''}
// Gespeicherte Antworten tragen die Fassung ihrer Aufbereitung.
const cached=(key,data,at)=>({data,at,version:jobs.find(job=>job.key===key).version})
const news=(data,at)=>cached('ard',data,at)
const hang=(url,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))

/** Echte Kanäle und echter Dienst, nur die Anbieter sind nachgestellt. */
async function start(t,{files={},request}){
  const dir=await mkdtemp(join(tmpdir(),'marktpuls-app-'))
  for(const [name,entry] of Object.entries(files))await writeFile(join(dir,name+'.json'),JSON.stringify(entry))
  const allJobs=[...jobs,harvestJob]
  const store=await createStore({jobs:allJobs,dir,request,log(){}})
  const server=createApp({store,jobs:allJobs}).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{server.close();server.closeAllConnections();await rm(dir,{recursive:true,force:true})})
  const {port}=server.address()
  return (path,headers={})=>new Promise((resolve,reject)=>{
    const started=performance.now()
    httpRequest({host:'127.0.0.1',port,path,headers:{host:'127.0.0.1:'+port,...headers}},async res=>{
      let body=''
      for await(const part of res)body+=part
      resolve({status:res.statusCode,headers:res.headers,body,ms:performance.now()-started})
    }).on('error',reject).end()
  })
}

test('Eine hängende Quelle hält gespeicherte Daten nicht zurück',async t=>{
  const at=Date.now()-14*HOUR
  const values=[['2026-12-21',4.9],['2026-12-22',5]]
  const rate={fx:'USD',metric:'policy',points:[{time:'2026-12-10',value:4.125}]}
  const wheat={code:'15',label:'Weizen',year:'2026/27',stage:'Prognose',total:820e6,priorTotal:845e6,top:[]}
  const get=await start(t,{request:hang,files:{
    ard:news([story],at),calendar:{data:[event,holiday],at},DGS10:{data:values,at},policy:{data:[rate],at},une_rt_mv2:cached('une_rt_mv2',[{geo:'DE'}],at),outlook:{data:[wheat],at}
  }})
  const {status,body,ms}=await get('/api/data')
  const data=JSON.parse(body)
  assert.equal(status,200)
  assert.ok(ms<1000,'Antwort nach '+ms+' ms')
  assert.equal(data.pending,true)
  assert.equal(data.at,at)
  assert.deepEqual(data.news.map(n=>n.title),['DAX steigt'])
  assert.deepEqual(data.calendar.map(e=>e.title),['FOMC-Sitzungsprotokoll'])
  assert.deepEqual(data.holidays.map(h=>h.date),['2027-01-01'])
  assert.deepEqual(data.market.DGS10,{values,stale:false})
  assert.deepEqual(data.global,[{...rate,stale:false}])
  assert.deepEqual(data.stats,[{geo:'DE',stale:false}])
  assert.deepEqual(data.outlook,[{...wheat,stale:false}])
  assert.ok(data.sources.some(s=>s.id==='usda'))
})

test('Ohne gespeicherte Daten wartet die Seite nur begrenzt',async t=>{
  const get=await start(t,{request:hang})
  for(const {body,ms} of await Promise.all([get('/api/data'),get('/api/data?refresh=1')])){
    assert.ok(ms>2000&&ms<5000,'Antwort nach '+ms+' ms')
    const {pending,sources}=JSON.parse(body)
    assert.equal(pending,true)
    assert.deepEqual([...new Set(sources.map(s=>s.state))].toSorted(),['Auf Abruf','Direktlink','Schlüssel fehlt','Wird geladen'])
  }
})

test('Wieder eingestellte Altmeldungen erscheinen nicht',async t=>{
  const at=Date.now()
  const item=(number,hours)=>({source:'inv',title:'Meldung '+number,url:'https://de.investing.com/news/x/meldung-'+number,time:at-hours*HOUR,category:'Unternehmen',author:''})
  const get=await start(t,{request:hang,files:{inv25:news([item(3540001,1)],at),inv1:news([item(3823083,2),item(3823070,20),item(3822888,30),item(3822142,40)],at)}})
  const titles=JSON.parse((await get('/api/data')).body).news.map(n=>n.title)
  assert.deepEqual(titles,['Meldung 3823083','Meldung 3823070','Meldung 3822888','Meldung 3822142'])
})

test('Störungen erscheinen je Quelle',async t=>{
  const get=await start(t,{request:async()=>new Response('',{status:503}),files:{ard:news([story],Date.now()-14*HOUR)}})
  await get('/api/data?refresh=1')
  const data=JSON.parse((await get('/api/data')).body)
  assert.equal(data.pending,false)
  assert.equal(data.calendarError,'HTTP 503')
  const state=id=>data.sources.find(s=>s.id===id).state
  assert.equal(state('ard'),'Eingeschränkt')
  assert.equal(state('bis'),'Nicht erreichbar')
  assert.equal(state('eqs'),'Direktlink')
  assert.equal(JSON.parse((await get('/api/harvest')).body).error,'HTTP 503')
})

test('Nur eigene Seiten und freigegebene Dateien werden bedient',async t=>{
  const get=await start(t,{request:hang,files:{ard:news([story],Date.now())}})
  const status=async(path,headers)=>(await get(path,headers)).status
  assert.equal(await status('/api/data',{'sec-fetch-site':'cross-site'}),403)
  assert.equal(await status('/api/harvest',{'sec-fetch-site':'cross-site'}),403)
  assert.equal(await status('/api/data',{'sec-fetch-site':'same-site'}),403)
  assert.equal(await status('/api/data',{'sec-fetch-site':'same-origin'}),200)
  assert.equal(await status('/',{host:'evil.example'}),403)
  assert.equal(await status('/api/fehlt'),404)
  assert.equal(await status('/app.mjs'),404)
  for(const path of ['/.env','/.env.example','/.git/config','/.cache/ard.json','/..%2fapp.mjs']){
    assert.equal(await status(path),404,path)
  }
  assert.equal(await status('/'),200)
  assert.equal(await status('/flag/de.svg'),200)
  assert.match((await get('/symbols.svg')).body,/id="Landmark"/)
  const logic=await get('/logic.js')
  assert.equal(logic.headers['content-type'],'text/javascript')
  assert.match(logic.body,/export function nextEvents/)
  for(const path of ['/','/api/data','/symbols.svg','/fehlt']){
    const {headers}=await get(path)
    assert.equal(headers['x-content-type-options'],'nosniff',path)
    assert.equal(headers['cross-origin-resource-policy'],'same-origin',path)
    assert.match(headers['content-security-policy'],/default-src 'self'.*form-action 'none'/,path)
  }
})
