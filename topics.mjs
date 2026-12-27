/** Wortliste als Suchmuster. „_“ steht für den Wortanfang oder das Wortende, damit „Gold“ nicht in „Goldman“ gefunden wird. */
const words=list=>new RegExp(list.trim().split(/\s*[,\n]\s*/).map(word=>word.replace(/^_/,'(?<!\\p{L})').replaceAll('_','(?!\\p{L})')).join('|'),'iu')

const rules=[
  ['Agrar',words(`
    Ernte_, Erntemenge, Ernteausf, Ernteprognose, Erntebericht, Agrar, Landwirt, Bauern_, Bauernverband, Winzer, Weinbau
    Weizen, Getreide, Roggen, Gerste_, _Mais_, Maispreis, _Soja, _Raps_, Rapsöl, Rapspreis, Zuckerrübe, Zuckerpreis, Rohzucker, Kaffeepreis, Rohkaffee
    Kakao, Baumwoll, Palmöl, Dünger, Düngemittel, Saatgut, Aussaat, Milchpreis, Schweinepreis, Schweinepest, Vogelgrippe, Klauenseuche, Fischerei`)],
  ['Geldpolitik',words(`
    _EZB_(?!-Referenzkurs), _Fed_, _FOMC_, _BoJ_, _BoE_, _SNB_, _RBA_, _RBNZ_, _PBoC_, Federal Reserve, Bundesbank, Bank of England, Bank of Japan, Bank of Canada
    Notenbank, Zentralbank, Leitzins, Zinsentscheid, Zinsschritt, Zinssenkung, Zinserhöhung, Zinswende, Zinspause, Geldpolitik, geldpolitisch, Währungshüter`)],
  ['Unternehmen',words(`
    Aktie_, Kursziel, Dividende, Quartalszahlen, Quartalsbericht, Quartalsgewinn, Quartalsergebnis, Geschäftszahlen, Geschäftsbericht, Geschäfts- und Quartals
    Übernahme, Fusion_, Insolvenz, Vorstand, Aufsichtsrat, Konzern, _CEO_, Börsengang, _IPO, Gewinnwarnung, Umsatz, Stellenabbau, Branche_, Hersteller, Rückruf, Großauftrag, stuft
    Dollar General, Dollar Tree, _Tesla_, _Nvidia_, _Apple_, _Microsoft_, _Amazon_, _Google_, _Alphabet_, _Meta_, _OpenAI_, _Anthropic_, _SpaceX_, _Binance_, _Intel_, _Boeing_, _Airbus_
    _VW_, Volkswagen, _BMW_, Mercedes, Porsche, _Siemens, _SAP_, _Bayer_, _BASF_, _Allianz_, _Telekom_, Rheinmetall, Lufthansa, Thyssenkrupp, Adidas, Zalando, _ASML_, _Novo Nordisk`)],
  ['Makro',words(`
    Inflation, Verbraucherpreis, Erzeugerpreis, Importpreis, Großhandelspreis, _BIP_, Bruttoinlandsprodukt, Konjunktur, Wirtschaftswachstum, Wirtschaftsleistung, Wirtschaftsweise, Rezession
    Arbeitslos, Arbeitsmarkt, Arbeitsagentur, Erwerbstätig, Fachkräfte, Mindestlohn, Löhne, Einzelhandelsums, Industrieproduktion, Auftragseing, _Exporte, _Export_, Außenhandel
    Handelsbilanz, Handelsstreit, Handelskrieg, Handelsabkommen, _Zölle, _Zoll_, Strafzölle, Einkaufsmanager, _PMI_, _Ifo, _ZEW, _GfK, Konsumklima, Konsumausgaben, _PCE_
    Verbrauchervertrauen, Verbraucherstimmung, Staatsschulden, Staatsverschuldung, Schulden_, Bundeshaushalt, Steuereinnahmen, Wettbewerb
    Mieten, Hauspreise, Immobilienpreise, Wohnimmobilien, Baugenehmigung, Wohnungsbau, Statistisches Bundesamt`)],
  ['Märkte',words(`
    _DAX, MDAX, SDAX, TecDAX, Dow Jones, _Nasdaq, S&P 500, _Nikkei, Stoxx, Hang Seng, Wall Street, Leitindex, Marktbericht, Morning Briefing, Börse(?!ngang), Aktienmarkt, Aktienmärkte, Aktien_, Rally
    _Gold_, Goldpreis, _Silber_, Silberpreis, Platin_, Kupfer, _Öl_, Ölpreis, Rohöl, _Brent, _WTI_, Erdgas, Gaspreis, _LNG, Bitcoin, Ethereum, Krypto
    Devisen, Eurokurs, _Forex, Währungen, _Yen_, _Yuan, Pfund_, Franken_, Rupie, Rupiah, _Rubel, _Lira_, (?<!\\p{L})\\p{L}{3}/\\p{L}{3}_
    (?<!\\p{L}|(?:\\d|Million|Millionen|Milliarde|Milliarden|Mio\\.|Mrd\\.)\\s(?:US-)?)(?:US-)?(?:Dollar|Euro)(?!\\p{L}|-|\\sGeneral|\\sTree)
    Rendite, Anleihe, Risikoappetit`)]
]
// Diese Wörter zählen erst, wenn kein Wirtschaftsthema erkannt ist.
const general=words(`Tagesgeld, Festgeld, Altersvorsorge, _Rente_, Sparer_, Verbraucher_, Geldanlage, Urlaub, Militär, Waffenruhe, Streitkräfte`)
const sections=new Map(Object.entries({
  ard:{arbeitsmarkt:'Makro',konjunktur:'Makro',weltwirtschaft:'Makro',boerse:'Märkte',marktberichte:'Märkte',unternehmen:'Unternehmen'},
  inv:{'economic-indicators':'Makro','commodities-news':'Märkte','forex-news':'Märkte','cryptocurrency-news':'Märkte','stock-market-news':'Unternehmen'},
  fin:{aktien:'Unternehmen',rohstoffe:'Märkte',devisen:'Märkte',trading:'Märkte','private-finanzen':'Allgemein','geld-karriere-lifestyle':'Allgemein'}
}).map(([source,parts])=>[source,new Map(Object.entries(parts))]))
const fallback={ard:'Allgemein',inv:'Allgemein',fin:'Unternehmen',onv:'Märkte',fx:'Märkte',dest:'Allgemein'}

function firstMatch(title){
  const hits=rules.map(([name,pattern])=>[title.search(pattern),name]).filter(([at])=>at>=0)
  return hits.sort(([a],[b])=>a-b)[0]?.[1]
}
/** Thema einer Meldung: zuerst das früheste Stichwort der Überschrift, dann das Ressort im Link, zuletzt der Standard der Quelle. */
export function topic({source,title,url}){
  const found=firstMatch(title)
  if(source==='dest')return found&&found!=='Agrar'?'Makro':found??'Allgemein'
  if(source==='ecb')return 'Geldpolitik'
  if(found)return found
  if(general.test(title))return 'Allgemein'
  const section=new URL(url).pathname.split('/').map(part=>sections.get(source)?.get(part)).find(Boolean)
  // Bei onvista steht vor dem Doppelpunkt der Name des Unternehmens.
  return section??(source==='onv'&&/^[^:]{2,40}: /.test(title)?'Unternehmen':fallback[source])
}

const HALF_DAY=12*3600000
const portals={inv:'investing.com',fin:'finanzen.net',onv:'onvista.de',fx:'fxstreet.de.com'}
const offers=words(`
  ProPicks, WarrenAI, InvestingPro, %\\s*(?:günstiger|Rabatt|sparen|Neujahrsrabatt), comdirect Girokonto, comdirect Pure Depot, finanzen\\.net ZERO, Neukunden, Weihnachtsaktion
  (?:€|Euro) (?:Prämie|Cashback), (?:Tagesgeld|Festgeld)\\S* im \\p{L}+ \\d{4}, bis zu \\d\\S* ?(?:%|Prozent) Zinsen, (?:günstige|beste|unser)\\S* Broker
  (?:Broker|Depot|Tagesgeld|Festgeld|Girokont|Kreditkarte).*im Vergleich, Börsenspiel, Erfahre im Video, Entdecke gleich, _Test 20\\d\\d_`)
// finanzen.net kennzeichnet Eigenwerbung im Link, onvista führt Bankangebote unter einer eigenen Rubriknummer.
const adLinks=/\/in-eigener-sache-|-whatsapp-channel-|-41122918-19-|[?&]utm_campaign=/
/** Eigenwerbung der Portale und Platzhalter ohne Inhalt. */
export function isPromotion({source,title,url}){
  const home=portals[source]
  if(!home)return title==='Under embargo'
  return offers.test(title)||adLinks.test(url)||!('.'+new URL(url).hostname).endsWith('.'+home)
}
/** Investing.com stellt alte Werbeartikel täglich neu ein. Ihre Nummer liegt unter der von älteren Meldungen. */
export function withoutReposts(items){
  const numbered=items.filter(n=>n.source==='inv').map(({url,time})=>({url,time,number:Number(url.match(/-(\d+)$/)?.[1])}))
  const reposts=new Set(numbered.filter(a=>numbered.filter(b=>b.time<=a.time-HALF_DAY&&b.number>a.number).length>2).map(n=>n.url))
  return items.filter(n=>!reposts.has(n.url))
}
