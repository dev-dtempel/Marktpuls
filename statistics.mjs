const root='https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/'
const regions=['DE','EU27_2020','EA21','CH','NO','SE']
const crops={
  C1100:'Weizen und Dinkel',C1300:'Gerste',C1500:'Körnermais und Corn-Cob-Mix',
  I1110:'Raps und Rübsen',R1000:'Kartoffeln',R2000:'Zuckerrüben'
}
const units=['HPRD_HUMD_EU_THS_T','YLD_HUMD_EU_T_HA']
const filters={
  apro_cpsh1:'sinceTimePeriod=2021&crops='+Object.keys(crops).join('&crops=')+'&strucpro='+units.join('&strucpro='),
  namq_10_gdp:'unit=CLV_PCH_SM&s_adj=SCA&na_item=B1GQ&sinceTimePeriod=2022-Q1',
  prc_hicp_minr:'unit=RCH_A&coicop18=TOTAL&coicop18=CP01&sinceTimePeriod=2022-01',
  une_rt_m:'unit=PC_ACT&s_adj=SA&sex=T&age=TOTAL&sinceTimePeriod=2022-01'
}
const indicators={
  namq_10_gdp:[['BIP real','Zum Vorjahresquartal, saison- und kalenderbereinigt']],
  prc_hicp_minr:[['Inflation','HVPI zum Vorjahresmonat','TOTAL'],['Lebensmittelpreise','HVPI für Nahrungsmittel und alkoholfreie Getränke zum Vorjahresmonat','CP01']],
  une_rt_m:[['Erwerbslosenquote','Anteil an den Erwerbspersonen, saisonbereinigt']]
}
// JSON-stat stores sparse values in row-major order. Missing cells must not be interpreted as zero.
export function cell(dataset,selection){
  let index=0
  for(const [i,id] of dataset.id.entries()){
    if(!selection[id] && dataset.size[i]!==1)return null
    const code=selection[id]
    const pos=code?dataset.dimension[id].category.index[code]:0
    if(!Number.isInteger(pos))return null
    index=index*dataset.size[i]+pos
  }
  const value=dataset.value[index]
  if(!Number.isFinite(value))return null
  const flag=dataset.status?.[index]||''
  const note=flag.split('').map(c=>dataset.extension?.status?.label?.[c]||c).join(', ')
  return {value,note}
}
export function statistics(text,key){
  const ds=JSON.parse(text)
  const periods=Object.keys(ds.dimension.time.category.index).sort()
  const results=[]
  for(const geo of regions){
    const harvest=key==='apro_cpsh1'
    const rows=harvest?Object.entries(crops).map(([code,label])=>[label,'',code]):indicators[key]
    for(const [label,info,code] of rows){
      const series=[]
      for(const time of periods){
        const selector=harvest?{time,geo,crops:code,strucpro:units[0]}:{time,geo,coicop18:code}
        const point=cell(ds,selector)
        if(!point)continue
        const yieldPoint=harvest?cell(ds,{...selector,strucpro:units[1]}):null
        series.push({time,...point,yieldPoint})
      }
      if(series.length)results.push({label,info,geo,harvest,key,series,updated:ds.updated})
    }
  }
  return results
}
export const statJobs=Object.entries(filters).map(([key,filter])=>({
  key:key+'v2',source:'estat',url:root+key+'?lang=de&geo='+regions.slice(0,key==='apro_cpsh1'?2:key==='prc_hicp_minr'?6:3).join('&geo=')+'&'+filter,
  parse:text=>statistics(text,key),minutes:360,kind:'statistics',version:3
}))
