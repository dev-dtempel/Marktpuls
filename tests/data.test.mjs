import test from 'node:test'
import assert from 'node:assert/strict'
import {jobs,mergeNews,rss,series,events} from '../feeds.mjs'
import {cell,statJobs} from '../statistics.mjs'
import {globalJobs,imf,policyRates,yields} from '../international.mjs'
import {rankings} from '../harvest.mjs'
import {unzipSync,zipSync} from 'fflate'

test('FAOSTAT sortiert je Jahr, trennt Länder und Summen und erhält Schätzvermerke',()=>{
  const rows=[
    'Area Code,Area Code (M49),Area,Item Code,Element Code,Unit,Y2023,Y2023F,Y2024,Y2024F',
    '"5000","\'001","World","15","5510","t",300,A,320,A',
    '"5100","\'002","Africa","15","5510","t",100,A,200,A',
    '"351","\'159","China","15","5510","t",102,A,115,A',
    '"41","\'156","China, mainland","15","5510","t",100,A,110,E',
    '"41","\'156","China, mainland","15","5412","kg/ha",5000,A,5500,I',
    '"100","\'356","India","15","5510","t",,,120,A',
    '"100","\'356","India","15","5312","ha",20,A,24,A'
  ]
  const [result]=rankings(rows.join('\n'))
  assert.equal(result.total,320)
  assert.equal(result.year,2024)
  assert.deepEqual(result.top.map(c=>c.iso),['in','cn'])
  assert.equal(result.top[0].prior,null)
  assert.equal(result.top[0].area,24)
  assert.equal(result.top[1].prior,100)
  assert.equal(result.top[1].tonsNote,'geschätzt')
  assert.equal(result.top[1].yieldNote,'imputiert')
})

test('Feedtexte bleiben Daten, ungültige Links entfallen',()=>{
  const item=url=>'<item><title>A &amp; B</title><link>'+url+'</link><pubDate>2026-01-01 09:00:00</pubDate></item>'
  const items=rss('<rss><channel>'+item('javascript:void(0)')+item('https://de.investing.com/news/a-1')+'</channel></rss>','inv')
  assert.equal(items.length,1)
  assert.equal(items[0].title,'A & B')
  assert.equal(items[0].time,Date.UTC(2026,0,1,9))
})
test('Feeds: überlange Titel und Listen werden gekürzt',()=>{
  const item=(title,i)=>'<item><title>'+title+'</title><link>https://www.onvista.de/news/'+i+'</link><pubDate>Sat, 26 Dec 2026 09:00:00 GMT</pubDate></item>'
  const [long,normal]=rss('<rss><channel>'+item('Depot'.repeat(20000),1)+item('A'.repeat(300),2)+'</channel></rss>','onv')
  assert.equal(long.title.length,300)
  assert.match(long.title,/^Depot.*…$/)
  assert.equal(normal.title,'A'.repeat(300))
  assert.equal(rss('<rss><channel>'+Array.from({length:500},(_,i)=>item('Meldung '+i,i)).join('')+'</channel></rss>','onv').length,200)
})
test('Feeds: Thema je Überschrift, Werbung entfällt',()=>{
  const item=(title,url)=>'<item><title>'+title+'</title><link>https://www.onvista.de/'+url+'</link><pubDate>Sat, 26 Dec 2026 09:00:00 GMT</pubDate></item>'
  const items=rss('<rss><channel>'+item('EZB senkt Leitzins','news/1')+item('SAP: Einstieg lohnt sich','news/2')+item('Bank zahlt Prämie','news/2026/x-41122918-19-3')+'</channel></rss>','onv')
  assert.deepEqual(items.map(n=>[n.title,n.category]),[['EZB senkt Leitzins','Geldpolitik'],['SAP: Einstieg lohnt sich','Unternehmen']])
})
test('Eurostat: gesperrte Vorabmeldungen erscheinen nicht',()=>{
  const entry=title=>'<entry><title>'+title+'</title><id>https://ec.europa.eu/eurostat/x</id><updated>2026-12-18T11:00:00Z</updated></entry>'
  const job=jobs.find(job=>job.key==='PER_ECOFIN')
  assert.deepEqual(job.parse('<feed>'+entry('Under embargo')+entry('BIP im Euroraum')+'</feed>').map(n=>[n.title,n.category]),[['BIP im Euroraum','Makro']])
})
test('Gleiche Titel bündeln, ältere Meldung behalten',()=>{
  const story={source:'a',title:'DAX steigt',time:0}
  const out=mergeNews([story,{...story,time:200000000},{...story,source:'b',time:200000001}])
  assert.equal(out.length,2)
  assert.equal(out[0].others[0].source,'a')
})
test('Zeitreihen überspringen fehlende Werte und lassen Null bestehen',()=>{
  assert.deepEqual(series('date,price\n2026-01-02,\n2026-01-01,0'),[['2026-01-01',0]])
})
test('Kalender berücksichtigt Zeitzonen und verwirft Einträge ohne Datum',()=>{
  const dates=events(JSON.stringify([{title:'Retail Sales',date:'2026-01-04T20:00:00-05:00',impact:'Low'},{title:'Bank Holiday',impact:'Holiday'}]))
  assert.equal(dates.length,1)
  assert.equal(dates[0].time,Date.UTC(2026,0,5,1))
})
test('Bankfeiertage gelten am Ortsdatum der Währung',()=>{
  const holiday=(country,date,title='Bank Holiday')=>({title,country,date,impact:'Holiday',forecast:'',previous:''})
  const found=events(JSON.stringify([
    holiday('NZD','2026-12-27T15:00:00-05:00'),holiday('GBP','2026-12-28T03:00:00-05:00'),
    holiday('JPY','2026-12-30T19:00:00-05:00'),holiday('EUR','2027-01-01T02:02:00-05:00','German Bank Holiday')
  ]))
  assert.deepEqual(found.map(h=>[h.currency,h.date,h.region]),[
    ['NZD','2026-12-28',''],['GBP','2026-12-28',''],['JPY','2026-12-31',''],['EUR','2027-01-01','DE']
  ])
})
test('Eurostat: Preise, BIP und Arbeitsmarkt reichen wie die übrigen Reihen bis 2022 zurück',()=>{
  const starts=statJobs.filter(job=>!job.url.includes('apro_cpsh1')).map(job=>new URL(job.url).searchParams.get('sinceTimePeriod'))
  assert.deepEqual(starts,['2022-Q1','2022-01','2022-01'])
  assert.ok(statJobs.every(job=>job.version))
})
test('Mehrdimensionale Eurostat-Werte und Schätzvermerk',()=>{
  const d={id:['geo','time'],size:[2,2],dimension:{geo:{category:{index:{DE:1,EU:0}}},time:{category:{index:{2025:0,2026:1}}}},value:{3:5},status:{3:'e'},extension:{status:{label:{e:'geschätzt'}}}}
  assert.deepEqual(cell(d,{time:'2026',geo:'DE'}),{value:5,note:'geschätzt'})
  assert.equal(cell(d,{time:'2026',geo:'EU'}),null)
})
test('IWF-BIP vergleicht dasselbe Quartal im Vorjahr',()=>{
  const series=[{id:'COUNTRY',values:[{id:'CAN'}]}]
  const observation=[{values:['2025-Q3','2026-Q2','2026-Q3'].map(value=>({value}))}]
  const d={data:{structures:[{dimensions:{series,observation}}],dataSets:[{series:{0:{observations:{0:['100'],1:['99'],2:['103']}}}}]}}
  const [out]=imf(JSON.stringify(d),'QNEA')
  assert.equal(out.fx,'CAD')
  assert.equal(out.points.length,1)
  assert.equal(Math.round(out.points[0].value),3)
})
test('BIS-Leitzinsen werden auf Änderungen verdichtet',()=>{
  const csv=[
    'FREQ,Frequency,REF_AREA,Reference area,COMPILATION,Series,2021-12-31,2022-01,2022-01-03,2022-01-04,2022-01-05,2022-01-06',
    'M,Monthly,US,United States,Monatsreihe,M:US,,9,,,,',
    'D,Daily,US,United States,"Mitte, Zielspanne",D:US,0.1,,0.125,,0.375,0.375',
    'D,Daily,XM,Euro area,Einlagesatz,D:XM,0,,0,0,0,',
    'D,Daily,BR,Brazil,Selic,D:BR,9,,9,9,9,9'
  ].join('\n')
  const result=policyRates(csv)
  assert.deepEqual(result.map(r=>r.fx),['USD','EUR'])
  assert.deepEqual(result[0].points,[{time:'2022-01-03',value:0.125},{time:'2022-01-05',value:0.375}])
  assert.equal(result[0].asOf,'2022-01-06')
  assert.deepEqual(result[1].points,[{time:'2022-01-03',value:0}])
  assert.equal(result[1].asOf,'2022-01-05')
})
test('Staatsanleihen: eine Antwort ergibt je Währung eine Reihe, Euro gekennzeichnet als Bund',()=>{
  const csv='observation_date,IRLTLT01USM156N,IRLTLT01DEM156N,UNBEKANNT\n2021-12-01,1.4,-0.3,1\n2026-10-01,5.13,3.4159,1\n2026-11-01,,3.2955,1\n2026-12-01,,,1'
  const result=yields(csv)
  assert.deepEqual(result.map(r=>[r.fx,r.metric]),[['USD','yield'],['EUR','yield']])
  assert.deepEqual(result[0].points,[{time:'2026-10',value:5.13}])
  assert.deepEqual(result[1].points,[{time:'2026-10',value:3.4159,note:'Bund'},{time:'2026-11',value:3.2955,note:'Bund'}])
  assert.match(result[1].url,/IRLTLT01DEM156N$/)
  assert.deepEqual(yields('observation_date,IRLTLT01USM156N\n'),[])
})
const read=(key,raw)=>globalJobs.find(job=>job.key===key).parse(raw)
test('Erwerbslosenquote: Quartale und fehlende Werte',()=>{
  const [swiss]=read('LRHUTTTTCHQ156S','observation_date,X\n2021-10-01,4\n2026-04-01,5.1\n2026-07-01,5.3\n2026-10-01,')
  assert.deepEqual(swiss.points,[{time:'2026-Q2',value:5.1},{time:'2026-Q3',value:5.3}])
  assert.equal(read('UNRATE','observation_date,UNRATE\n2026-11-01,4\n')[0].provider,'BLS via FRED')
  assert.deepEqual(read('UNRATE','observation_date,UNRATE\n'),[])
})
test('Weltbank und EZB: Jahreswerte und Referenzkurse je Währung',()=>{
  const [labor]=read('wblabor',JSON.stringify([{},[{date:'2025',value:4.6},{date:'2024',value:4.7},{date:'2026',value:null}]]))
  assert.deepEqual(labor.points,[{time:'2024',value:4.7,note:'ILO-Modell'},{time:'2025',value:4.6,note:'ILO-Modell'}])
  const {url,version}=globalJobs.find(job=>job.key==='reference')
  assert.match(url,/lastNObservations=90&/)
  assert.ok(version)
  const [usd,...rest]=read('reference','CURRENCY,TIME_PERIOD,OBS_VALUE\nUSD,2026-12-24,1.0695\nUSD,2026-12-23,1.07\nBRL,2026-12-24,6\n')
  assert.deepEqual(usd.points.at(-1),{time:'2026-12-24',value:1.0695})
  assert.deepEqual(rest,[])
})
test('Archive: Lebensmittelpreise der FAO, fremde Inhalte werden abgelehnt',()=>{
  const row=(code,month,year,value,flag)=>['5000',"'"+code,'Land','23014','x','x','x',month,'Monat',year,year,'%',value,flag].map(v=>'"'+v+'"').join(',')
  const csv=[row('392','7006','2026','3.2','E'),row('392','7005','2026','3.1','A'),row('999','7006','2026','9','A'),row('392','7013','2026','9','A'),row('392','7012','2021','9','A')].join('\n')
  const archive=(name,text)=>zipSync({[name]:new TextEncoder().encode(text)})
  const [japan,...rest]=read('food',archive('ConsumerPriceIndices_E_All_Data_(Normalized).csv',csv))
  assert.deepEqual([japan.fx,japan.points],['JPY',[{time:'2026-05',value:3.1,note:''},{time:'2026-06',value:3.2,note:'geschätzt'}]])
  assert.deepEqual(rest,[])
  assert.throws(()=>read('policy',archive('liesmich.txt','')),/Archiv ohne/)
})
test('Archive: nur die erste passende Datei wird entpackt',()=>{
  const text=new TextEncoder().encode('FREQ,X,REF_AREA,2026-01-05\nD,,US,4')
  const bytes=zipSync({'a.csv':text,'b.csv':text})
  const second=Buffer.from(bytes.buffer).indexOf('PK\x03\x04',4,'latin1')
  bytes[second+30+'b.csv'.length]=0xff
  assert.throws(()=>unzipSync(bytes))
  assert.deepEqual(read('policy',bytes).map(r=>r.fx),['USD'])
})
