import test from 'node:test'
import assert from 'node:assert/strict'
import {isPromotion,topic,withoutReposts} from '../topics.mjs'

const check=rows=>{
  for(const [source,section,title,expected] of rows)assert.equal(topic({source,title,url:'https://example.com/'+section+'/meldung-1.html'}),expected,title)
}

test('Das erste erkannte Stichwort einer Überschrift entscheidet über das Thema',()=>check([
  ['fx','news','Britisches Pfund steigt über 1,2800, aber Wetten auf eine Zinserhöhung der Fed begrenzen den Aufwärtstrend','Märkte'],
  ['fx','news','EZB-Mitglied Stournaras: EZB wird die Zinserhöhungen aussetzen','Geldpolitik'],
  ['inv','news/economic-indicators','US-Kern-PCE steigt auf 3,4 %: Fed-Inflationsmaß übertrifft Erwartungen','Makro'],
  ['inv','news/forex-news','Dollar gibt nach: Verlängerter Handelsfrieden stützt Yuan, US-Inflation bremst Verluste','Märkte'],
  ['inv','news/commodities-news','Euronext-Weizen legt leicht zu – Russland verlängert Aussetzung der Getreideexportzölle','Agrar'],
  ['fx','news','Rheinmetall Aktie springt an die DAX-Spitze','Unternehmen'],
  ['ard','wirtschaft','EZB warnt vor Risiken bei Büroimmobilien','Geldpolitik'],
  ['fx','news','EZB-Referenzkurs: Euro etwas fester','Märkte'],
  ['inv','news/commodities-news','Ölpreise ziehen nach Angriffen im Iran an, Militär in Bereitschaft','Märkte']
]))
test('Ohne Stichwort zählt das Ressort im Link, Vermischtes landet unter Allgemein',()=>check([
  ['ard','wirtschaft','Harry Potter kehrt zurück - diesmal als Serie','Allgemein'],
  ['ard','wirtschaft/unternehmen','Spionageskandal: Übergangsteam für die Nachfolge','Unternehmen'],
  ['ard','wirtschaft/konjunktur','Warum die Stimmung wieder steigt','Makro'],
  ['inv','news/economy-news','Flugverkehr in Beirut nach Protesten wieder aufgenommen','Allgemein'],
  ['inv','news/stock-market-news','Rekordauftrag aus Kanada','Unternehmen'],
  ['inv','news/stock-market-news','WSJ: Trump ordnet neue Militärschläge gegen den Iran an','Allgemein'],
  ['ard','wirtschaft/finanzen/marktberichte','Anleger greifen wieder zu','Märkte'],
  ['fin','nachricht/geld-karriere-lifestyle','Fremdwährung kann man spenden','Allgemein'],
  ['fin','nachricht/aktien','MORNING BRIEFING - USA/Asien','Märkte'],
  ['inv','news/commodities-news','Emirate steigern Ölexporte laut Energieminister','Märkte'],
  ['fin','unbekannt','Etwas Neues','Unternehmen'],
  // Namen aus dem Objekt-Prototyp sind kein Ressort.
  ['ard','constructor','Etwas Neues','Allgemein'],
  ['ard','__proto__','Etwas Neues','Allgemein']
]))
test('Kursziele in Euro oder Dollar sind keine Devisenmeldung',()=>check([
  ['onv','news/2026','SAP: Im Bereich um 180 Euro bietet sich ein Einstieg an','Unternehmen'],
  ['onv','news/2026','Dollar General: Ich sehe wenig Spielraum über 150 Dollar','Unternehmen'],
  ['inv','news/stock-market-news','General Dynamics sichert sich Aufträge über 273 Millionen US-Dollar','Unternehmen'],
  ['inv','news/forex-news','US-Dollar gibt nach','Märkte'],
  ['onv','news/2026','Dieser europäische Markt stach 2026 heraus','Märkte']
]))
test('Amtliche Quellen: Statistik ohne Wirtschaftsbezug ist Allgemein, Zentralbank bleibt Geldpolitik',()=>check([
  ['dest','DE/Presse','Zahl der Suizide 2025 in nahezu allen Altersgruppen gestiegen','Allgemein'],
  ['dest','DE/Presse','Beantragte Regelinsolvenzen im November 2026: +5,7 % zum Vorjahresmonat','Makro'],
  ['dest','DE/Presse','Apfelernte 2026: Mit 915 500 Tonnen drittniedrigste Ernte','Agrar'],
  ['ecb','press/pr','ECB selects design for new euro banknotes','Geldpolitik']
]))
test('Werbung der Portale entfällt, redaktionelle Titel bleiben',()=>{
  const home={onv:'https://www.onvista.de/news/2026/',fin:'https://www.finanzen.net/nachricht/',ard:'https://www.tagesschau.de/',estat:'https://ec.europa.eu/'}
  const ad=(source,title,path='x')=>isPromotion({source,title,url:home[source]+path})
  for(const title of [
    'Weihnachtsaktion bei Finanzen invest: Bis zu 300 € Prämie und Chance auf ein 10.000-€-Aktienpaket',
    'Scalable Capital zahlt 6 % aufs Tagesgeld: Neujahrszins für Neukunden bis 10.000 €',
    'Tagesgeld im Dezember 2026: Hier sind aktuell bis zu 6 Prozent Zinsen drin',
    'Welche Broker-App ist die beste? Fünf Depots im Vergleich',
    'Drei große Aktien haben 2026 enttäuscht. Entdecke gleich, welche drei es sind!',
    'Lass dich fürs Traden bezahlen: Hol dir bis zu 240 € Cashback bei unserem Broker',
    'Hier gibt es aktuell bis zu 4,0 Prozent Zinsen',
    'Drei günstige Broker, die du kennen solltest',
    '55 % Neujahrsrabatt auf InvestingPro',
    'SwissBorg Test 2026: Gebühren, Sicherheit & Erfahrungen im ausführlichen Review'
  ])assert.equal(ad('onv',title),true,title)
  assert.equal(ad('ard','So schlagen Tages- und Festgeld die Inflation'),false)
  assert.equal(ad('ard','Broker im Vergleich: Verbraucherschützer warnen'),false)
  assert.equal(ad('fin','Allianz-Aktie: Versicherer erhöht Prämien im Neugeschäft'),false)
  assert.equal(ad('onv','Fed hebt Leitzins auf bis zu 5 Prozent, Zinsen am Geldmarkt steigen'),false)
  assert.equal(ad('onv','Stresstest 2026: Alle Großbanken bestehen'),false)
  assert.equal(ad('estat','Under embargo'),true)
})
test('Werbung ist auch am Link erkennbar',()=>{
  const ad=(source,url)=>isPromotion({source,title:'Unverfängliche Überschrift',url})
  assert.equal(ad('fin','https://www.finanzen.net/nachricht/aktien/in-eigener-sache-neu-broker-cockpit-16028763'),true)
  assert.equal(ad('fin','https://www.finanzen.net/nachricht/aktien/hannover-rueck-uebertrifft-erwartungen-16049383'),false)
  assert.equal(ad('onv','https://www.onvista.de/news/2026/10-21-vw-bank-zahlt-3-75-41122918-19-26561818'),true)
  assert.equal(ad('onv','https://www.onvista.de/news/2026/10-21-dax-startet-41121301-19-26561818'),false)
  assert.equal(ad('onv','https://www.onvista.de/news/2026/12-22-aktien-41122786-19-26595942?utm_source=onvista&utm_campaign=premium'),true)
  assert.equal(ad('onv','https://www.lbbw-markets.de/portal/bonus-zertifikate'),true)
  assert.equal(ad('inv','https://de.investing.com/news/economy-news/meldung-3823083'),false)
})
test('Wieder eingestellte Werbung von Investing.com fällt durch ihre alte Artikelnummer auf',()=>{
  const HOUR=3600000,now=Date.parse('2026-12-27T12:00Z')
  const item=(number,hours,source='inv')=>({source,title:'T'+number,url:'https://de.investing.com/news/x/meldung-'+number,time:now-hours*HOUR})
  const regular=[item(3823083,0),item(3823070,3),item(3822888,30),item(3822142,90),item(3822004,95),item(3822147,96)]
  const promotion=item(3543991,1),foreign=item(12,1,'onv')
  assert.deepEqual(withoutReposts([promotion,...regular,foreign]),[...regular,foreign])
  // Ein einzelner Ausreißer mit falschem Datum verwirft nicht den ganzen Feed.
  const misdated={...item(3823090,0),time:0}
  assert.equal(withoutReposts([...regular,misdated]).length,regular.length+1)
})
