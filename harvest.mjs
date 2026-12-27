import { Worker, workerData, parentPort } from 'node:worker_threads'
import { unzipSync } from 'fflate'
import { parse } from 'csv-parse/sync'

const crops = new Map([
  ['15','Weizen'], ['56','Mais'], ['27','Reis'], ['44','Gerste'], ['236','Sojabohnen'], ['270','Raps und Rübsen'],
  ['116','Kartoffeln'], ['157','Zuckerrüben'], ['656','Kaffee'], ['661','Kakao'], ['328','Baumwolle']
])
const cropRow = new RegExp(`^"\\d+","'?\\d+","(?:[^"]|"")*","(?:${[...crops.keys()].join('|')})",`)
const labels = new Intl.DisplayNames('de', {type:'region'})
const metric = {'5510':['tons','t'], '5312':['area','ha'], '5412':['yield','kg/ha']}
const notes = {E:'geschätzt', I:'imputiert', X:'externe Quelle'}

export function rankings(csv){
  // Read only the listed raw crops from the wide FAOSTAT export, retaining quoted commas.
  const lines=csv.split('\n')
  const header=lines.shift().trim().split(',')
  const years=header.filter(h=>/^Y\d{4}$/.test(h)).map(h=>Number(h.slice(1))).sort((a,b)=>b-a).slice(0,4)
  const keep=lines.filter(line=>cropRow.test(line))
  const rows=parse(keep.join('\n'),{columns:header,skip_empty_lines:true})
  const grouped=new Map()
  for(const row of rows){
    const area=Number(row['Area Code'])
    // 5000 is the world total. Exclude regions and the duplicate composite China (351).
    if(!Number.isInteger(area)||area>5000||area===351)continue
    const code=row['Item Code']
    const spec=metric[row['Element Code']]
    if(!spec||row.Unit!==spec[1])continue
    const m49=row['Area Code (M49)'].replace("'","").padStart(3,'0')
    const iso=new Intl.Locale('und-'+m49).region
    if(area!==5000&&!/^[A-Z]{2}$/.test(iso))continue
    const key=code+'-'+area
    if(!grouped.has(key)){
      const name=area===41?'China (Festland)':labels.of(iso)
      grouped.set(key,{code,area,iso:iso.toLowerCase(),name,values:{}})
    }
    const country=grouped.get(key)
    for(const year of years){
      const raw=row['Y'+year]
      if(!raw?.trim()||!Number.isFinite(+raw)||+raw<0)continue
      const value=country.values[year]??={}
      value[spec[0]]=+raw
      value[spec[0]+'Note']=notes[row['Y'+year+'F']]||''
    }
  }
  const result=[]
  for(const [code,label] of crops){
    const world=grouped.get(code+'-5000')
    const countries=[...grouped.values()].filter(r=>r.code===code&&r.area!==5000)
    for(const year of years.slice(0,-1)){
      const total=world?.values[year]
      if(!total?.tons)continue
      const top=countries.filter(r=>r.values[year]?.tons>0)
        .sort((a,b)=>b.values[year].tons-a.values[year].tons).slice(0,10)
        .map(({iso,name,values})=>({iso,name,...values[year],prior:values[year-1]?.tons??null,priorNote:values[year-1]?.tonsNote||''}))
      if(top.length)result.push({code,label,year,priorYear:year-1,total:total.tons,totalNote:total.tonsNote,top})
    }
  }
  return result
}

if(workerData?.qcl){
  const files=unzipSync(workerData.qcl,{filter:f=>f.name.endsWith('_E_All_Data.csv')&&f.originalSize<150000000})
  const file=Object.values(files)[0]
  if(!file)throw Error('FAOSTAT-Datei fehlt')
  const result=rankings(new TextDecoder().decode(file))
  const newest=Math.max(...result.map(d=>d.year))
  if(result.filter(d=>d.year===newest&&d.top.length===10).length!==crops.size)throw Error('Unvollständige FAOSTAT-Rangliste')
  parentPort.postMessage(result)
}

export const harvestJob={
  key:'harvest',version:2,source:'fao',kind:'harvest',minutes:1440,binary:true,timeout:90000,maxBytes:100*1024*1024,keep:true,detached:true,
  url:'https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_All_Data.zip',
  parse(bytes){
    // Isolate decompression of the annual archive from the dashboard's request loop.
    return new Promise((resolve,reject)=>{
      const worker=new Worker(new URL(import.meta.url),{workerData:{qcl:bytes},transferList:[bytes.buffer]})
      worker.once('message',resolve)
      worker.once('error',reject)
      worker.once('exit',code=>{if(code)reject(Error('FAOSTAT-Import abgebrochen'))})
    })
  }
}
