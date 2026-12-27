// Browserprüfung gegen eine laufende Instanz. Andere Adresse: QA_URL=http://127.0.0.1:4179/ npm run qa
import { chromium } from 'playwright-core'
import { AxeBuilder } from '@axe-core/playwright'
import assert from 'node:assert/strict'

const url=process.env.QA_URL||'http://127.0.0.1:4178/'
const HOUR=3600000
const live=await (await fetch(url+'api/data')).json()
const browser=await chromium.launch({channel:'chrome'})

// Nachgestellte Woche mit einem wichtigen Abendtermin am vollen Mittwoch.
const event=(when,impact,title,currency='USD')=>({title,original:title,time:Date.parse(when+'+01:00'),currency,impact,forecast:'1.0%',previous:'0.9%'})
const calendar=[
  event('2026-12-28T00:50','Low','Montagstermin','JPY'),
  ...['08:00','09:00','09:00','10:00','10:00'].map((t,i)=>event('2026-12-30T'+t,'Low','Vormittag '+(i+1),'EUR')),
  event('2026-12-30T15:45','Low','Nachmittag'),
  event('2026-12-30T20:00','High','FOMC-Sitzungsprotokoll'),
  event('2026-12-31T16:30','Low','Letzter Termin')
]
const holidays=[{currency:'USD',date:'2027-01-01',region:''},{currency:'EUR',date:'2027-01-01',region:'DE'}]
/** Antwort des Dienstes zum Zeitpunkt `now`, ohne Störungen. */
const answer=(now,extra={})=>({...live,calendar,holidays,at:now,calendarAt:now,calendarError:undefined,pending:false,
  sources:live.sources.map(s=>s.at||s.error?{...s,at:now,error:undefined,state:'Verbunden'}:s),...extra})
const failing=(sources,ids)=>sources.map(s=>s.at&&(!ids||ids.includes(s.id))?{...s,error:'HTTP 500',state:'Eingeschränkt'}:s)

async function open({hash='',width=1440,height=900,now,answers,store={}}={}){
  const context=await browser.newContext({viewport:{width,height},timezoneId:'Europe/Berlin',locale:'de-DE'})
  const page=await context.newPage()
  const errors=[]
  page.setDefaultTimeout(9000)
  page.on('pageerror',e=>errors.push(e.message))
  if(now)await page.clock.setFixedTime(now)
  if(answers)await page.route('**/api/data*',async route=>route.fulfill({json:await(answers.length>1?answers.shift():answers[0])}))
  await page.route('https://www.tradingview-widget.com/**',route=>route.fulfill({contentType:'text/html',body:'<p>Widget</p>'}))
  await page.addInitScript(values=>{for(const [key,value] of Object.entries(values))localStorage[key]??=JSON.stringify(value)},store)
  await page.goto(url+hash)
  await page.waitForSelector('#content[aria-busy=false]')
  return {page,context,errors,action:id=>page.click('[data-action="'+id+'"]'),text:selector=>page.locator(selector).first().innerText()}
}
async function audit(page){
  // Während eines Farbübergangs würde axe Zwischenwerte messen.
  await page.evaluate(()=>Promise.allSettled(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished)))
  const report=await new AxeBuilder({page}).exclude('iframe').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()
  assert.deepEqual(report.violations.map(v=>v.id+' '+v.nodes[0].target+' '+v.nodes[0].failureSummary),[])
}
async function fits(page,label){
  for(const width of [320,375,768,980,1100,1440]){
    await page.setViewportSize({width,height:900})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,label+' läuft über bei '+width)
  }
}

const scenarios={
  async 'Alle Ansichten passen auf jede Breite und sind barrierefrei'(){
    const {page,context,errors}=await open()
    for(const key of ['uebersicht','wirtschaft','kalender','quellen','merkliste']){
      await page.click('nav a[href="#'+key+'"]')
      await page.waitForSelector('nav [aria-current][href="#'+key+'"]')
      await fits(page,key)
      await audit(page)
    }
    await page.click('#theme')
    await page.click('nav a[href="#uebersicht"]')
    await audit(page)
    assert.deepEqual(errors,[])
    await context.close()
  },
  async 'Nachrichten filtern, merken und suchen'(){
    const {page,context,errors,action}=await open()
    await page.selectOption('#preferred','USD')
    await page.reload()
    await page.waitForSelector('#preferred')
    assert.equal(await page.inputValue('#preferred'),'USD')
    assert.equal(await page.locator('.quick').count(),6)
    for(const topic of ['cat:5','cat:6']){
      await action(topic)
      assert.ok(await page.locator('article').count()>0,topic)
    }
    await action('cat:0')
    await page.selectOption('#source','inv')
    assert.match(await page.locator('article').first().innerText(),/Investing.com/)
    await page.selectOption('#order','new')
    await action('save:0')
    await page.reload()
    await page.click('nav a[href="#merkliste"]')
    await page.waitForSelector('article')
    await action('save:0')
    await page.waitForSelector('.blank')
    await page.click('nav a[href="#quellen"]')
    await action('filter:inv')
    await page.fill('#search','noresultshere1234')
    await page.waitForSelector('.blank')
    await action('reset')
    assert.ok(await page.locator('article').count()>0)
    assert.deepEqual(errors,[])
    await context.close()
  },
  async 'Volkswirtschaft und Welternte'(){
    const {page,context,errors,action,text}=await open({hash:'#wirtschaft'})
    assert.match(await text('.world .legend'),/BIS \(Stand [^)]+\)\. Renditen/)
    assert.equal(await page.locator('.world tbody tr').count(),11)
    assert.equal(await page.locator('.world tbody td').count(),77)
    for(const id of ['JPY','USD','CAD','AUD','NZD','NOK','SEK','GBP','CHF','EUR','CNY']){
      await page.selectOption('#currency',id)
      assert.equal(await page.locator('.world tbody tr').count(),1)
      assert.match(await page.locator('.world tbody th').innerText(),new RegExp(id))
      const [policy,bond]=await page.locator('.world tbody td').allInnerTexts()
      assert.match(policy,/^-?\d+,\d{2,3} %\s+[+-]\d+ Bp am \d/,id)
      assert.match(bond,id==='CNY'?/^–$/:/^-?\d+,\d\d %/,id)
    }
    await action('region:EU27_2020')
    assert.equal(await page.locator('.economy>section:nth-child(2) tbody tr').count(),6)
    await page.click('.regions a[href="#ernte"]')
    await page.waitForSelector('#harvestYear')
    assert.equal(await page.getAttribute('[data-action="region:EU27_2020"]','aria-pressed'),'true')
    const values=(selector,attribute)=>page.locator(selector).evaluateAll((nodes,name)=>nodes.map(n=>n.getAttribute(name)),attribute)
    const years=await values('#harvestYear option','value')
    assert.deepEqual([years.filter(y=>y.includes('/')).length,years.filter(y=>!y.includes('/')).length],[2,3])
    for(const year of years){
      await page.selectOption('#harvestYear',year)
      const crops=await values('#ernte .categories button','data-action')
      const isForecast=year.includes('/')
      assert.equal(crops.length,isForecast?5:11,year)
      for(const crop of crops){
        await action(crop)
        const flags=await values('#ernte tbody th img','src'),label=crop+' '+year
        assert.ok(isForecast?flags.length>=5:flags.length===10,label)
        assert.equal(new Set(flags).size,flags.length,label)
        assert.equal(await page.locator('#ernte .rank').count(),isForecast?0:10,label)
        assert.ok((await page.locator('#ernte .calfoot strong').innerText()).endsWith(year),label)
      }
    }
    await page.setViewportSize({width:375,height:812})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375)
    assert.deepEqual(errors,[])
    await context.close()
  },
  async 'US-Rendite ändert sich in Basispunkten'(){
    const {page,context,errors,action,text}=await open()
    await action('period:3M')
    assert.match(await text('[data-action="asset:DGS10"] .delta'),/^[+-]?\d+ Bp$/)
    assert.match(await text('[data-action="asset:SP500"] .delta'),/ %$/)
    await action('asset:DGS10')
    assert.match(await text('dialog[open]'),/Veränderung in Basispunkten über 63 Handelstage/)
    await page.keyboard.press('Escape')
    assert.deepEqual(errors,[])
    await context.close()
  },
  async 'Hinter jeder Zahl liegt ihr Verlauf'(){
    const now=Date.parse('2026-12-28T12:00+01:00')
    // Leitzins mit drei Stufen, Preise ohne Oktober 2025.
    const policy=[['2022-01-01',1],['2024-06-01',3],['2026-12-10',2.75]].map(([time,value])=>({time,value}))
    const prices=Array.from({length:24},(_,i)=>({time:new Date(Date.UTC(2025,i)).toISOString().slice(0,7),value:2+i/10})).filter(p=>p.time!=='2025-10')
    const {page,context,errors,action,text}=await open({now,hash:'#wirtschaft',answers:[answer(now,{global:live.global.map(d=>
      d.fx!=='USD'?d:d.metric==='policy'?{...d,points:policy,asOf:'2026-12-21'}:d.metric==='cpi'?{...d,points:prices}:d)})]})
    const at=async(x,y=.5)=>{
      const box=await page.locator('.plotarea').boundingBox()
      await page.mouse.move(box.x+box.width*x,box.y+box.height*y)
      return (await text('.tip')).split(/\s*\n\s*/)
    }
    const spoken=()=>page.getAttribute('.plotarea input','aria-valuetext')
    await action('history:USD-policy')
    assert.match(await text('dialog h2'),/Leitzins · USA/)
    assert.equal(await page.locator('.plotarea.active').count(),0)
    assert.deepEqual(await at(.05),['1,00 %','Anfang 2022'])
    assert.deepEqual(await at(.8),['3,00 %','ab 01.06.2024'])
    assert.deepEqual(await at(1),['2,75 %','ab 10.12.2026'])
    await page.mouse.move(1,1)
    assert.equal(await page.locator('.plotarea.active').count(),0)
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await spoken(),'3,00 % · ab 01.06.2024')
    assert.equal(await page.locator('.plotarea.active').count(),1)
    await page.click('dialog summary')
    assert.deepEqual((await page.locator('dialog tbody tr').allInnerTexts()).map(row=>row.split(/\s*\t\s*/)),
      [['ab 10.12.2026','2,75 %','-25 Bp'],['ab 01.06.2024','3,00 %','+200 Bp'],['Anfang 2022','1,00 %','–']])
    assert.match(await page.getAttribute('dialog .history>a','href'),/^https:\/\/data\.bis\.org\//)
    await fits(page,'Verlauf')
    await audit(page)
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'history:USD-policy')

    await action('history:USD-cpi')
    assert.equal((await page.getAttribute('.plotarea .line','d')).match(/M/g).length,2)
    assert.equal(await page.locator('dialog tbody tr').count(),prices.length)
    await page.keyboard.press('Escape')
    await page.click('#theme')
    for(const id of ['region:EU27_2020','history:EU27_2020-labor'])await action(id)
    assert.match(await text('dialog h2'),/Erwerbslosenquote · EU-27/)
    await page.waitForTimeout(300)
    await audit(page)
    await page.keyboard.press('Escape')
    await page.click('nav a[href="#uebersicht"]')
    await page.selectOption('#preferred','USD')
    await action('history:USD-policy')
    assert.match(await text('dialog h2'),/Leitzins · USA/)
    assert.deepEqual(errors,[])
    await context.close()
  },
  async 'Suche findet Termine und Meldungen'(){
    const now=Date.parse('2026-12-30T12:00+01:00')
    const {page,context,errors,text}=await open({now,answers:[answer(now)]})
    // Im Tageskalender steht nur die Uhrzeit, in der Suche auch der Tag.
    for(const when of await page.locator('.calendar .when').allInnerTexts())assert.match(when,/^\d\d:\d\d\s+[A-Z]{3}$/)
    await page.fill('#search','fomc')
    assert.match(await text('.hits .when'),/^Mi\., 30\. Dez\.\s+20:00\s+USD$/)
    assert.match(await text('.matches'),/ und 1 Termin für „fomc“/)
    await page.fill('#search','euroraum')
    assert.equal(await page.locator('.hits .event').count(),5)
    await page.fill('#search','termin')
    assert.deepEqual(await page.locator('.hits strong').allInnerTexts(),['Letzter Termin','Montagstermin'])
    await audit(page)
    await page.click('.hits a')
    await page.waitForSelector('nav [aria-current][href="#kalender"]')
    assert.equal(await page.inputValue('#search'),'')
    await page.click('nav a[href="#merkliste"]')
    await page.fill('#search','fomc')
    await page.waitForSelector('.matches')
    assert.equal(await page.locator('.hits').count(),0)
    assert.deepEqual(errors,[])
    await context.close()
  },
  async 'Übersicht zeigt die nächsten Termine'(){
    const at=async(when,check)=>{
      const now=Date.parse(when+'+01:00')
      const view=await open({now,answers:[answer(now)]})
      await check({...view,titles:await view.page.locator('.event strong').allInnerTexts(),day:(await view.text('.day')).trim(),foot:await view.text('.calendar .calfoot')})
      assert.deepEqual(view.errors,[])
      await view.context.close()
    }
    await Promise.all([
      at('2026-12-30T07:00',({titles,day,foot})=>{
        assert.equal(day,'Heute · Mittwoch, 30. Dezember')
        assert.equal(titles.length,5)
        assert.equal(titles.at(-1),'FOMC-Sitzungsprotokoll')
        assert.match(foot,/2 weitere Termine/)
      }),
      at('2026-12-30T17:00',({titles})=>assert.deepEqual(titles,['FOMC-Sitzungsprotokoll'])),
      at('2026-12-30T21:00',({titles,day})=>{
        assert.equal(day,'Donnerstag, 31. Dezember')
        assert.deepEqual(titles,['Letzter Termin'])
      }),
      at('2027-01-02T12:00',async({page,day,text,action})=>{
        assert.equal(day,'Freitag, 1. Januar')
        assert.match(await text('.calendar'),/Bankfeiertag: USD, EUR \(DE\)[^]*Keine weiteren Termine in dieser Woche/)
        await action('prev')
        assert.match(await text('.day'),/Donnerstag, 31\. Dezember/)
        assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'prev')
        await action('next')
        assert.match(await text('.day'),/Freitag, 1\. Januar/)
        assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'next')
      })
    ])
  },
  async 'Störungen sind sichtbar'(){
    const now=Date.parse('2026-12-28T12:00+01:00')
    const good=answer(now)
    const partial=await open({now,answers:[{...good,sources:failing(good.sources,['ard'])}]})
    assert.equal(await partial.page.locator('.actions .dot.warn').count(),1)
    assert.match(await partial.text('.actions .status'),/1 Quelle gestört/)
    await partial.page.click('.actions .status a')
    await partial.page.waitForSelector('.directory')
    assert.equal(await partial.page.locator('.state.bad').count(),1)
    await audit(partial.page)
    await partial.context.close()

    const old=now-72*HOUR
    const outage=await open({now,width:375,answers:[{...good,at:old,sources:failing(good.sources)}]})
    assert.match(await outage.text('#error'),/Alle Abrufe sind gestört.*25\. Dez/)
    assert.equal(await outage.page.locator('.summary .dot.bad').count(),1)
    assert.ok(await outage.page.locator('article').count()>0)
    await outage.context.close()

    const offline=await open({now,answers:[good]})
    assert.equal(await offline.text('#error'),'')
    await offline.page.route('**/api/data*',route=>route.abort())
    await offline.action('refresh')
    await offline.page.waitForFunction(()=>/lokale Dienst antwortet nicht/.test(document.querySelector('#error').textContent))
    assert.equal(await offline.page.locator('.actions .dot.bad').count(),1)
    assert.ok(await offline.page.locator('article').count()>0)
    await offline.context.close()
  },
  async 'Gespeicherte Daten erscheinen sofort, neue ohne Unterbrechung'(){
    const now=Date.parse('2026-12-28T12:00+01:00')
    const story=title=>[{...live.news[0],title,time:now-HOUR,others:[]}]
    const before=answer(now,{at:now-14*HOUR,pending:true,news:story('Meldung von gestern')})
    const after=answer(now,{news:story('Frische Meldung'),global:live.global.map(d=>d.fx==='USD'&&d.metric==='rate'?{...d,points:[{...d.points.at(-1),value:2}]}:d.fx==='EUR'&&d.metric==='policy'?{...d,points:d.points.slice(-1)}:d)})
    const overview=await open({now,answers:[before,after]})
    assert.match(await overview.text('article'),/Meldung von gestern/)
    assert.match(await overview.text('.actions .status'),/wird aktualisiert/)
    assert.equal(await overview.text('#error'),'')
    await overview.page.waitForFunction(()=>/Frische Meldung/.test(document.querySelector('article').textContent))
    await overview.page.waitForFunction(()=>!document.querySelector('.busy'))
    assert.doesNotMatch(await overview.text('.actions .status'),/wird aktualisiert/)
    assert.match(await overview.text('.quick'),/Leitzins\s+\d,\d\d %\s+unverändert seit 2022/)
    await overview.context.close()

    const economy=await open({now,hash:'#wirtschaft',answers:[before,after]})
    await economy.page.click('#datenbasis')
    await economy.page.waitForFunction(()=>/2,0000/.test(document.querySelector('.world tbody').textContent))
    assert.equal(await economy.page.locator('.world details[open]').count(),1)
    assert.equal(await economy.page.evaluate(()=>document.activeElement.id),'datenbasis')
    assert.deepEqual([...overview.errors,...economy.errors],[])
    await economy.context.close()
  },
  async 'Nachladen lässt Fokus und Tabellen an ihrem Platz'(){
    const now=Date.parse('2026-12-28T12:00+01:00')
    const story=n=>({...live.news[0],title:'Meldung '+n,url:'https://example.com/'+n,time:now-n*HOUR,others:[]})
    // Jede Antwort bringt eine neue Meldung, einen neuen Kurs und einen neuen Wechselkurs.
    const step=i=>answer(now,{pending:i<3,news:Array.from({length:20},(_,n)=>story(n+4-i)),
      market:{...live.market,SP500:{values:[['2026-12-22',1],['2026-12-23',1000+i]]}},
      global:live.global.map(d=>d.fx==='USD'&&d.metric==='rate'?{...d,points:[{...d.points.at(-1),value:2+i}]}:d)})
    const watch=async(options,marker,targets)=>{
      const gates=targets.map(()=>Promise.withResolvers())
      const {page,context,errors}=await open({now,...options,answers:[step(0),...gates.map(gate=>gate.promise)]})
      for(const [i,[selector,area,left=0]] of targets.entries()){
        const target=page.locator(selector).first()
        await target.waitFor()
        const position=()=>page.evaluate(area=>{
          const active=document.activeElement
          return {bereich:active.closest(area)?.textContent,links:active.scrollLeft,oben:scrollY}
        },area)
        await target.evaluate((el,left)=>{el.scrollIntoView({block:'center'});el.focus({preventScroll:true});el.scrollLeft=left},left)
        const before=await position()
        assert.ok(before.bereich,selector)
        assert.equal(before.links,left,selector)
        gates[i].resolve(step(i+1))
        await page.waitForFunction(text=>document.querySelector('#content').textContent.includes(text),marker(i+1))
        assert.deepEqual(await position(),before,selector)
      }
      assert.deepEqual(errors,[])
      await context.close()
    }
    await Promise.all([
      watch({},i=>'1.00'+i+',00',[
        ['article:has-text("Meldung 11") .headline','article'],
        ['article:has-text("Meldung 12") .bookmark','article'],
        ['.calendar .calfoot .link','.calfoot']
      ]),
      watch({hash:'#wirtschaft',width:375},i=>i+2+',0000',[
        ['[data-action="history:JPY-cpi"]','tr'],
        ['#ernte .tablewrap','.tablewrap',150],
        ['#ernte [data-action="crop:56"]','button']
      ])
    ])
    // Wird die Seite hinter dem geöffneten Diagramm neu gezeichnet, kehrt der Fokus zur Kachel zurück.
    const later=Promise.withResolvers()
    const {page,context,action}=await open({now,answers:[step(0),later.promise]})
    await action('asset:DGS10')
    later.resolve(step(3))
    await page.waitForFunction(()=>document.querySelector('#content').textContent.includes('1.003,00'))
    await page.keyboard.press('Escape')
    await page.waitForFunction(()=>document.activeElement.dataset.action==='asset:DGS10')
    await context.close()
  },
  async 'Texte der Anbieter werden nicht als HTML ausgewertet'(){
    const now=Date.parse('2026-12-28T00:10+01:00')
    const bad='<b class="fremd">x</b>'
    const spoil=points=>points.map(p=>({...p,time:p.time+bad,note:bad}))
    const {page,context,errors,action,text}=await open({now,answers:[answer(now,{
      news:live.news.slice(0,9).map((n,i)=>({...n,title:i+bad,author:bad})),
      calendar:calendar.map(e=>({...e,title:bad,original:'"'+bad,currency:bad,forecast:bad,previous:bad})),
      holidays:[{currency:bad,date:'2026-12-28',region:bad}],
      global:live.global.map(d=>({...d,points:spoil(d.points)})),
      stats:live.stats.map(d=>({...d,series:spoil(d.series)})),
      outlook:live.outlook.map(d=>({...d,label:bad,year:d.year+bad,priorYear:d.priorYear+bad,stage:d.stage+bad,top:d.top.map(c=>({...c,name:bad}))})),
      sources:live.sources.map(s=>({...s,error:bad}))
    })]})
    for(const key of ['uebersicht','wirtschaft','kalender','quellen']){
      await page.click('nav a[href="#'+key+'"]')
      await page.waitForSelector('nav [aria-current][href="#'+key+'"]')
      assert.ok((await page.locator('#content').innerText()).includes(bad),key)
      assert.equal(await page.locator('.fremd').count(),0,key)
      if(key==='wirtschaft'){
        await page.waitForSelector('#harvestYear')
        assert.ok((await text('#ernte')).includes(bad),'Verweis auf die Prognose')
        await page.selectOption('#harvestYear',live.outlook[0].year+bad)
        assert.ok((await text('#ernte tbody')).includes(bad))
        assert.ok((await text('#ernte thead')).includes(bad))
        await action('history:USD-cpi')
        assert.ok((await text('dialog')).includes(bad))
        assert.equal(await page.locator('.fremd').count(),0,'Verlauf')
        await page.keyboard.press('Escape')
      }
    }
    await page.fill('#search','fremd')
    assert.ok((await text('.hits')).includes(bad))
    assert.equal(await page.locator('.fremd').count(),0,'Suche')
    assert.deepEqual(errors,[])
    await context.close()
  },
  async 'Währungsfilter und Ist-Werte'(){
    const now=Date.parse('2026-12-28T00:10+01:00')
    const {page,context,errors,action,text}=await open({now,hash:'#kalender',answers:[answer(now)]})
    const rows=()=>page.locator('.event').count()
    assert.equal(await rows(),calendar.length)
    assert.equal(await page.locator('iframe').count(),0)
    await action('fx:JPY')
    assert.equal(await rows(),1)
    await action('fx:USD')
    assert.equal(await rows(),4)
    assert.match(await text('.calendar h3:last-of-type'),/Bankfeiertag: USD$/)
    await page.reload()
    await page.waitForSelector('.event')
    assert.equal(await rows(),4)
    const options=async()=>JSON.parse(decodeURIComponent(new URL(await page.getAttribute('iframe','src')).hash.slice(1)))
    await action('view:actual')
    assert.equal((await options()).countryFilter,'jp,us')
    await page.selectOption('#impact','High')
    assert.equal((await options()).importanceFilter,'1')
    await page.click('#theme')
    assert.equal((await options()).colorTheme,'light')
    await fits(page,'Ist-Werte')
    await audit(page)
    await action('view:list')
    await action('fx:')
    await action('fx:CHF')
    assert.match(await text('.calendar .blank'),/Keine Termine für diese Auswahl/)
    await action('events')
    assert.equal(await rows(),calendar.length)
    await page.click('nav a[href="#quellen"]')
    await action('widget')
    await page.waitForSelector('nav [aria-current][href="#kalender"]')
    assert.equal(await page.locator('iframe').count(),1)
    assert.deepEqual(errors,[])
    await context.close()
  }
}
try{
  const names=Object.keys(scenarios)
  const results=await Promise.allSettled(names.map(name=>scenarios[name]()))
  results.forEach(({status,reason},i)=>console.log(status==='fulfilled'?'✔':'✖',names[i],reason?'\n'+(reason.stack??reason):''))
  if(results.some(r=>r.status==='rejected'))process.exitCode=1
  else console.log('Browserprüfung bestanden')
}finally{await browser.close()}
