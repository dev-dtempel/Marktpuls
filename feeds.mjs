import { article, atomEntries, clean, rssItems } from './article.mjs'
import { adhoc, companyIds, filings } from './companies.mjs'
import { statJobs } from './statistics.mjs'
import { globalJobs } from './international.mjs'
import { dayKey } from './public/logic.js'
import { outlookJob } from './outlook.mjs'
import { isPromotion, topic } from './topics.mjs'

const filers=companyIds(process.env.SEC_COMPANIES)
export const sources = [
  ['inv','Investing.com','RSS','Wirtschaft, Indikatoren, Aktien, Devisen und Rohstoffe','https://de.investing.com/news/','https://de.investing.com/economic-calendar/'],
  ['fred','FRED','CSV','St. Louis Fed · S&P 500, Staatsanleihen, Erwerbslosenquoten und Brent-Rohöl','https://fred.stlouisfed.org/','https://fred.stlouisfed.org/releases/calendar'],
  ['ecb','ECB Data Portal','SDMX + RSS','EZB · Euro-Referenzkurs, Pressemitteilungen und Reden','https://data.ecb.europa.eu/','https://www.ecb.europa.eu/press/calendars/weekly/html/index.en.html'],
  ['sec','SEC EDGAR','API','US-Pflichtberichte von '+filers.length+' Unternehmen · Ereignisse (8-K), Insidermeldungen (Form 4), Quartals- und Jahresberichte','https://www.sec.gov/edgar/search/'],
  ['eqs','EQS News','Web','Ad-hoc- und Unternehmensmeldungen aus Europa · Ad-hoc-Mitteilungen laufen hier über FinanzNachrichten.de','https://www.eqs-news.com/de/'],
  ['fn','FinanzNachrichten.de','RSS','Ad-hoc-Mitteilungen börsennotierter Unternehmen von EQS und pressetext','https://www.finanznachrichten.de/nachrichten/ad-hoc-mitteilungen.htm'],
  ['te','Trading Economics','API','Nachrichten und Konjunkturindikatoren · API mit eigenem Zugang','https://tradingeconomics.com/news','https://tradingeconomics.com/calendar'],
  ['fx','FXStreet','RSS','Devisen, Rohstoffe und Zentralbanken','https://www.fxstreet.de.com/news','https://www.fxstreet.de.com/economic-calendar'],
  ['tv','TradingView','Widget','Wirtschaftskalender mit Ist-Werten auf Abruf','https://de.tradingview.com/news/','https://de.tradingview.com/economic-calendar/'],
  ['ard','tagesschau.de','RSS','ARD · Wirtschaft und Börse','https://www.tagesschau.de/wirtschaft/'],
  ['fin','finanzen.net','RSS','Aktien und Unternehmensnachrichten','https://www.finanzen.net/nachrichten/'],
  ['onv','onvista','RSS','Börsennachrichten, Aktien und Terminvorschauen','https://www.onvista.de/news/'],
  ['estat','Eurostat','API + Atom','Zusatzquelle · Erntemengen, Erträge, BIP, Verbraucherpreise und Arbeitsmarkt','https://ec.europa.eu/eurostat/de/'],
  ['dest','Destatis','RSS','Zusatzquelle · Pressemitteilungen des Statistischen Bundesamts','https://www.destatis.de/DE/Presse/_inhalt.html'],
  ['imf','IWF','SDMX','Internationaler Währungsfonds · Reales BIP und Verbraucherpreise','https://data.imf.org/'],
  ['wb','Weltbank','API','China · BIP-Wachstum und modellierte Erwerbslosenquote','https://data.worldbank.org/country/china'],
  ['fao','FAOSTAT','CSV','Ernährungs- und Landwirtschaftsorganisation der UN · Ernten weltweit und Lebensmittelpreise','https://www.fao.org/faostat/en/#data/QCL'],
  ['usda','USDA','CSV','US-Landwirtschaftsministerium · Monatliche Ernteprognosen WASDE','https://www.usda.gov/about-usda/general-information/staff-offices/office-chief-economist/commodity-markets/wasde-report'],
  ['bis','BIS','CSV','Bank für Internationalen Zahlungsausgleich · Leitzinsen der Zentralbanken','https://data.bis.org/topics/CBPOL']
].map(([id,name,method,info,url,calendar])=>({id,name,method,info,url,calendar}))

export function rss(text,source){
  return rssItems(text).map(item=>{
    const author = clean(item.author || item['dc:creator'])
    let date = clean(item.pubDate || item['dc:date'])
    if(source==='inv' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(date)) date=date.replace(' ','T')+'Z'
    return article({source,title:clean(item.title),url:clean(item.link),date,author})
  }).filter(n=>n && !isPromotion(n)).map(n=>({...n,category:topic(n)}))
}
function atom(text,source,category){
  return atomEntries(text)
    .map(e=>article({source,title:clean(e.title),url:clean(e.id),date:e.updated,category})).filter(n=>n && !isPromotion(n))
}

export function series(text,ecb=false){
  const values = []
  for(const line of text.trim().split('\n')){
    const parts = line.split(',')
    const [day,raw] = parts.slice(ecb ? 6 : 0)
    if(/^\d{4}-\d\d-\d\d$/.test(day) && raw?.trim() && Number.isFinite(+raw)) values.push([day,+raw])
  }
  return values.sort(([a],[b])=>a.localeCompare(b)).slice(-90)
}

function teNews(text){
  return JSON.parse(text).map(row=>article({source:'te',title:clean(row.title),url:new URL(row.url,'https://tradingeconomics.com').href,
    date:/Z|[+-]\d\d:\d\d$/.test(row.date)?row.date:row.date+'Z',category:'Makro'})).filter(Boolean)
}

const terms={
  'BOJ Summary of Opinions':'Bank of Japan – Einschätzungen des Rats',
  'Industrial Production':'Industrieproduktion','Retail Sales':'Einzelhandelsumsätze',
  'Goods Trade Balance':'Warenhandelsbilanz','Wholesale Inventories':'Lagerbestände im Großhandel',
  'HPI':'Hauspreisindex','S&P/CS Composite-20 HPI':'Case-Shiller-Hauspreisindex',
  'API Weekly Statistical Bulletin':'API-Wochenbericht zum Ölmarkt','Nationwide HPI':'Nationwide-Hauspreisindex',
  'KOF Economic Barometer':'KOF-Konjunkturbarometer','Spanish Flash CPI':'Spanische Verbraucherpreise',
  'M3 Money Supply':'Geldmenge M3','Private Loans':'Kredite an Privatkunden',
  'Chicago PMI':'Chicago-Einkaufsmanagerindex','Crude Oil Inventories':'Rohöllagerbestände',
  'FOMC Meeting Minutes':'FOMC-Sitzungsprotokoll','Manufacturing PMI':'Einkaufsmanagerindex Industrie',
  'Non-Manufacturing PMI':'Einkaufsmanagerindex außerhalb der Industrie',
  'Unemployment Claims':'Erstanträge auf Arbeitslosenhilfe','Natural Gas Storage':'Erdgaslagerbestände',
  'CPI':'Verbraucherpreise','Core CPI':'Kerninflation','PPI':'Erzeugerpreise','GDP':'Bruttoinlandsprodukt',
  'Unemployment Rate':'Arbeitslosenquote','Non-Farm Employment Change':'Beschäftigung außerhalb der Landwirtschaft',
  'Federal Funds Rate':'US-Leitzins','ECB Press Conference':'EZB-Pressekonferenz'
}
const zones=new Map(Object.entries({
  USD:'America/New_York',CAD:'America/Toronto',GBP:'Europe/London',EUR:'Europe/Berlin',CHF:'Europe/Zurich',
  JPY:'Asia/Tokyo',CNY:'Asia/Shanghai',AUD:'Australia/Sydney',NZD:'Pacific/Auckland'
}))
const euroCountries=new Map([['French','FR'],['German','DE'],['Italian','IT'],['Spanish','ES']])
function holiday({title,country,impact},time){
  // Der Export nennt einen Zeitpunkt. Maßgeblich ist das Datum am Ort der Währung.
  return {title:'Bankfeiertag',original:title,time,currency:country,impact,date:dayKey(time,zones.get(country)),region:euroCountries.get(title.split(' ')[0])??''}
}
export function events(text){
  return JSON.parse(text).filter(e=>['Low','Medium','High','Holiday'].includes(e.impact) && Number.isFinite(Date.parse(e.date)))
    .map(e=>{
      if(e.impact==='Holiday') return holiday(e,Date.parse(e.date))
      const key=e.title.replace(/^Prelim /,'').replace(/ [ymq]\/[ymq]$/,'')
      const title=Object.hasOwn(terms,key) ? e.title.replace(key,terms[key]).replace(/^Prelim /,'Vorläufige ').replace(' m/m',' (MoM)').replace(' y/y',' (YoY)') : e.title
      return {title,original:e.title,time:Date.parse(e.date),currency:e.country,impact:e.impact,forecast:e.forecast,previous:e.previous}
    }).sort((a,b)=>a.time-b.time)
}

// Erhöhen, wenn sich die Aufbereitung ändert. Gespeicherte Meldungen werden dann neu geladen.
const NEWS_VERSION=2
export const jobs=[...statJobs,...globalJobs,outlookJob]
function job(source,key,url,parse,minutes=10,kind='news',extra={}){
  jobs.push({source,key,url,parse,minutes,kind,...(kind==='news'&&{version:NEWS_VERSION}),...extra})
}
for(const id of [95,11,25,1,14]){
  job('inv','inv'+id,'https://de.investing.com/rss/news_'+id+'.rss',t=>rss(t,'inv'))
}
for(const [id,url,minutes] of [
  ['ecb','https://www.ecb.europa.eu/rss/press.html',20],
  ['ard','https://www.tagesschau.de/wirtschaft/index~rss2.xml',90],
  ['onv','https://www.onvista.de/news/feed/rss.xml',15],
  ['fx','https://www.fxstreet.de.com/rss/news',10],
  ['fin','https://www.finanzen.net/rss/news',20]
]) job(id,id,url,t=>rss(t,id),minutes)
job('fn','fn','https://www.finanznachrichten.de/rss-aktien-adhoc',adhoc,15)
// Die SEC erlaubt zehn Abrufe je Sekunde. Eine gemeinsame Spur hält sie hintereinander.
for(const cik of filers){
  job('sec',cik,'https://data.sec.gov/submissions/CIK'+cik+'.json',text=>filings(text),30,'news',{lane:'sec',mayBeEmpty:true})
}
for(const id of ['SP500','DGS10','DCOILBRENTEU']){
  job('fred',id,'https://fred.stlouisfed.org/graph/fredgraph.csv?id='+id,t=>series(t),120,'market')
}
job('ecb','EURUSD','https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A?lastNObservations=90&format=csvdata',t=>series(t,true),120,'market')
job('ff','calendar','https://nfs.faireconomy.media/ff_calendar_thisweek.json',events,60,'calendar')
job('dest','dest','https://www.destatis.de/Aktuelles.xml',t=>rss(t,'dest'),60)
const estat='https://ec.europa.eu/eurostat/de/search?p_p_id=estatsearchportlet_WAR_estatsearchportlet&p_p_lifecycle=2&p_p_state=maximized&p_p_mode=view&p_p_resource_id=atom&_estatsearchportlet_WAR_estatsearchportlet_theme='
for(const [theme,collection,category] of [['PER_AGRFIS','CAT_EURNEW','Agrar'],['PER_ECOFIN','CAT_PREREL','Makro']]){
  job('estat',theme,estat+theme+'&_estatsearchportlet_WAR_estatsearchportlet_collection='+collection,t=>atom(t,'estat',category),60)
}
if(process.env.TE_API_KEY) job('te','te','https://api.tradingeconomics.com/news?f=json',teNews,30)

export function mergeNews(items){
  const grouped=new Map()
  const result=[]
  for(const item of items.toSorted((a,b)=>b.time-a.time)){
    // Pflichtmeldungen tragen gleichlautende Titel, jede zählt für sich.
    const key=item.source==='sec'?item.url:item.title.toLowerCase().replace(/^(?:politik\/)?roundup\s*\d*:\s*/,'').replace(/[^\p{L}\p{N}]/gu,'')
    const existing=grouped.get(key)
    if(!existing || existing.time-item.time>36*3600000) {
      const story={...item,others:[]}
      grouped.set(key,story)
      result.push(story)
    } else if(existing.source!==item.source && !existing.others.some(o=>o.source===item.source)){
      existing.others.push(item)
    }
  }
  return result
}
