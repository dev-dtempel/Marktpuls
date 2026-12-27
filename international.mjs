import { unzipSync } from 'fflate'
import { parse } from 'csv-parse/sync'

const regions=[
  ['USD','USA','840','USM'],['GBP','GBR','826','GBM'],['JPY','JPN','392','JPM'],
  ['CAD','CAN','124','CAM'],['CHF','CHE','756','CHQ'],['AUD','AUS','036','AUM'],
  ['NZD','NZL','554','NZQ'],['NOK','NOR','578','NOM'],['SEK','SWE','752','SEM'],['CNY','CHN','156']
]
const imfRoot='https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.STA/'
const countries=regions.map(r=>r[1]).join('+')
const keyByCountry=new Map(regions.map(([fx,id])=>[id,fx]))
const byTime=(a,b)=>a.time.localeCompare(b.time)
export function imf(text,flow){
  const {data}=JSON.parse(text)
  const {series,observation}=data.structures[0].dimensions
  const records=[]
  for(const [key,row] of Object.entries(data.dataSets[0].series||{})){
    const dims=Object.fromEntries(key.split(':').map((pos,i)=>[series[i].id,series[i].values[pos].id]))
    const fx=keyByCountry.get(dims.COUNTRY)
    if(!fx)continue
    const levels=new Map()
    for(const [pos,[value]] of Object.entries(row.observations||{})){
      const time=observation[0].values[pos].value.replace('-M','-')
      if(value!=null && value!=='' && Number.isFinite(+value))levels.set(time,+value)
    }
    const points=[]
    for(const [time,value] of levels){
      if(time<'2022')continue
      const prior=levels.get((+time.slice(0,4)-1)+time.slice(4))
      if(flow==='QNEA'&&!prior)continue
      points.push({time,value:flow==='QNEA'?(value/prior-1)*100:value})
    }
    const metric=flow==='QNEA'?'gdp':dims.COICOP_1999==='CP01'?'food':'cpi'
    if(points.length)records.push({fx,metric,points:points.sort(byTime),provider:'IWF',url:'https://data.imf.org/en/Datasets/'+flow})
  }
  return records
}
const fredSeries=id=>'https://fred.stlouisfed.org/series/'+id
const usable=(date,value)=>value?.trim()&&Number.isFinite(+value)&&date>='2022'
function labor(text,fx,id,quarter){
  const points=[]
  for(const [date,value] of parse(text,{from_line:2,skip_empty_lines:true})){
    if(!usable(date,value))continue
    const time=quarter?date.slice(0,4)+'-Q'+Math.ceil(+date.slice(5,7)/3):date.slice(0,7)
    points.push({time,value:+value})
  }
  return points.length?[{fx,metric:'labor',points,url:fredSeries(id),provider:fx==='USD'?'BLS via FRED':'OECD via FRED'}]:[]
}
// Für den Euroraum gilt die Bundesanleihe als Referenz, die Reihe des Euroraums endet früher.
const bonds=[['EUR','DE'],...regions.filter(r=>r[3]).map(([fx,,,region])=>[fx,region.slice(0,2)])]
  .map(([fx,country])=>[fx,'IRLTLT01'+country+'M156N'])
export function yields(text){
  const [header,...rows]=parse(text,{skip_empty_lines:true})
  return header.flatMap((id,column)=>{
    const fx=bonds.find(bond=>bond[1]===id)?.[0]
    if(!fx)return []
    const points=rows.filter(row=>usable(row[0],row[column])).map(row=>({time:row[0].slice(0,7),value:+row[column],...(fx==='EUR'?{note:'Bund'}:{})}))
    return points.length?[{fx,metric:'yield',points,url:fredSeries(id),provider:'OECD via FRED'}]:[]
  })
}
const centralBanks=new Map([
  ['US','USD'],['XM','EUR'],['GB','GBP'],['JP','JPY'],['CH','CHF'],['CA','CAD'],['AU','AUD'],['NZ','NZD'],['SE','SEK'],['NO','NOK'],['CN','CNY']
])
const dailyRow=new RegExp('^D,[^,]*,('+[...centralBanks.keys()].join('|')+'),')
export function policyRates(text){
  const lines=text.split('\n')
  // Die Datei führt jeden Tag seit 1946 als Spalte. Nur Änderungen seit 2022 bleiben erhalten.
  const [header,...rows]=parse([lines[0],...lines.filter(line=>dailyRow.test(line))].join('\n'),{skip_empty_lines:true})
  const area=header.indexOf('REF_AREA')
  const days=header.flatMap((time,column)=>/^\d{4}-\d\d-\d\d$/.test(time)&&time>='2022'?[{time,column}]:[]).sort(byTime)
  return rows.flatMap(row=>{
    const known=days.filter(({time,column})=>usable(time,row[column])).map(({time,column})=>({time,value:+row[column]}))
    const points=known.filter(({value},i)=>!i||value!==known[i-1].value)
    return points.length?[{fx:centralBanks.get(row[area]),metric:'policy',points,asOf:known.at(-1).time,provider:'BIS',url:'https://data.bis.org/topics/CBPOL/BIS,WS_CBPOL,1.0/D.'+row[area]}]:[]
  })
}
function firstFile(buffer,suffix){
  let name
  const files=unzipSync(buffer,{filter:f=>{
    if(name||!f.name.endsWith(suffix)||f.originalSize>=80000000)return false
    name=f.name
    return true
  }})
  if(!name)throw Error('Archiv ohne '+suffix)
  return new TextDecoder().decode(files[name])
}
function bank(text,metric,code){
  const points=JSON.parse(text)[1].filter(r=>Number.isFinite(r.value)).map(r=>({time:r.date,value:r.value,note:metric==='labor'?'ILO-Modell':''})).sort(byTime)
  return points.length?[{fx:'CNY',metric,points,provider:'Weltbank',url:'https://data.worldbank.org/indicator/'+code+'?locations=CN'}]:[]
}
function prices(buffer){
  const text=firstFile(buffer,'_(Normalized).csv')
  const codes=new Map(regions.map(([fx,,m49])=>[m49,fx]))
  const grouped=new Map()
  // Reduce the monthly FAO bulk export before parsing the selected CSV records.
  const relevant=text.split('\n').filter(l=>l.includes('"23014"')&&/,"(20\d\d)","\1",/.exec(l)?.[1]>='2022')
  for(const r of parse(relevant.join('\n'),{skip_empty_lines:true})){
    const fx=codes.get(r[1].replace("'",""))
    if(!fx||r[3]!=='23014'||!r[12]||!Number.isFinite(+r[12])||+r[7]<7001||+r[7]>7012)continue
    if(!grouped.has(fx))grouped.set(fx,[])
    grouped.get(fx).push({time:r[10]+'-'+r[7].slice(-2),value:+r[12],note:({E:'geschätzt',I:'imputiert'})[r[13]]||''})
  }
  return [...grouped].map(([fx,points])=>({fx,metric:'food',points:points.sort(byTime),provider:'FAOSTAT',url:'https://www.fao.org/faostat/en/#data/CP'}))
}
function rates(text){
  const rows=parse(text,{columns:true,skip_empty_lines:true})
  return regions.flatMap(([fx])=>{
    const points=rows.filter(r=>r.CURRENCY===fx&&+r.OBS_VALUE>0).map(r=>({time:r.TIME_PERIOD,value:+r.OBS_VALUE})).sort(byTime)
    return points.length?[{fx,metric:'rate',points,provider:'EZB',url:'https://data.ecb.europa.eu/data/datasets/EXR/EXR.D.'+fx+'.EUR.SP00.A'}]:[]
  })
}
export const globalJobs=[]
function add(source,key,url,parse,minutes=720,extra={}){
  globalJobs.push({source,key,url,parse,minutes,kind:'global',...extra})
}
for(const [flow,filter] of [['QNEA','B1GQ.Q.SA.XDC.Q'],['CPI','CPI._T+CP01.YOY_PCH_PA_PT.M+Q']]){
  add('imf',flow,imfRoot+flow+'/~/'+countries+'.'+filter,t=>imf(t,flow))
}
for(const [fx,,,region] of regions){
  if(!region)continue
  const id=fx==='USD'?'UNRATE':'LRHUTTTT'+region+'156S'
  add('fred',id,'https://fred.stlouisfed.org/graph/fredgraph.csv?id='+id,t=>labor(t,fx,id,region.endsWith('Q')))
}
add('fred','yields','https://fred.stlouisfed.org/graph/fredgraph.csv?id='+bonds.map(bond=>bond[1]).join(','),yields)
add('bis','policy','https://data.bis.org/static/bulk/WS_CBPOL_csv_col.zip',bytes=>policyRates(firstFile(bytes,'.csv')),720,{binary:true})
for(const [metric,code] of [['gdp','NY.GDP.MKTP.KD.ZG'],['labor','SL.UEM.TOTL.ZS']]){
  add('wb','wb'+metric,'https://api.worldbank.org/v2/country/CHN/indicator/'+code+'?format=json&per_page=6',t=>bank(t,metric,code),1440)
}
add('fao','food','https://bulks-faostat.fao.org/production/ConsumerPriceIndices_E_All_Data_(Normalized).zip',prices,1440,{binary:true,version:2})
add('ecb','reference','https://data-api.ecb.europa.eu/service/data/EXR/D.USD+CAD+GBP+JPY+NZD+CHF+SEK+AUD+NOK+CNY.EUR.SP00.A?lastNObservations=90&format=csvdata',rates,120,{version:2})
