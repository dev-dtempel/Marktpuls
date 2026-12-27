import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.mjs'
import { jobs } from './feeds.mjs'
import { harvestJob } from './harvest.mjs'
import { createStore } from './store.mjs'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const port=Number(process.env.PORT || 4178)
const host='127.0.0.1'
function headers({source}){
  if(source==='te') return {Authorization:process.env.TE_API_KEY}
  return source==='sec' && process.env.SEC_USER_AGENT ? {'User-Agent':process.env.SEC_USER_AGENT} : {}
}
const allJobs=[...jobs,harvestJob]
const store=await createStore({jobs:allJobs,dir:process.env.MARKTPULS_CACHE || '.cache',headers})
createApp({store,jobs:allJobs}).listen(port,host,()=>{
  const url='http://'+host+':'+port+'/'
  console.log('Marktpuls auf '+url)
  store.refresh()
  if(process.platform==='win32' && process.env.MARKTPULS_OPEN==='1'){
    const opener=spawn('explorer.exe',[url],{windowsHide:true,stdio:'ignore'})
    opener.on('error',()=>console.warn('Bitte im Browser öffnen: '+url))
    opener.unref()
  }
})
