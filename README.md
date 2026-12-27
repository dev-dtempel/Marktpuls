# Marktpuls

Marktpuls bringt Kurse, Wirtschaftsnachrichten und die nächsten Konjunkturtermine auf eine Seite. Vergleiche die Inflation verschiedener Länder, öffne den Verlauf eines Leitzinses oder sieh nach, wie sich die Weizenernte entwickelt hat.

![Marktpuls – lokales Dashboard mit Kursdiagrammen und Kennzahlen für den Euroraum](docs/marktpuls.png)

[Schnellstart](#schnellstart) · [Screenshots](#screenshots) · [Handbuch](docs/benutzung.md)

## Schnellstart

Du brauchst [Node.js](https://nodejs.org/) ab 22.12 mit npm und für aktuelle Daten eine Internetverbindung. Der Einstieg funktioniert ohne API-Schlüssel. Öffne nach dem Entpacken oder Klonen ein Terminal im Projektordner.

```sh
npm ci
npm start
```

Öffne [127.0.0.1:4178](http://127.0.0.1:4178/) im Browser. Lass das Terminal geöffnet und beende den Dienst mit `Strg+C`. Beim ersten Start lädt Marktpuls die Daten nach und nach. Das Archiv für die Welternte kann länger brauchen.

**Unter Windows** kannst du auch das ZIP-Archiv des Projekts entpacken und auf `Marktpuls.cmd` doppelklicken. Der Starter installiert fehlende Pakete beim ersten Start und öffnet die Seite im Standardbrowser.

## Erste Schritte

- Drücke `/` und suche etwa nach „Inflation“. Auf der Übersicht findest du Meldungen und Termine der Woche.
- Öffne **Wirtschaft** und wähle eine Kennzahl. Der Verlauf zeigt die einzelnen Werte und verlinkt die Quelle.
- Vergleiche unter **Wichtigste Anbauländer weltweit** die Ernten verschiedener Jahre. Für ausgewählte Kulturen gibt es auch Prognosen.

Das [Handbuch](docs/benutzung.md) erklärt Datenquellen, Zeiträume und Statusanzeigen. Über die optionale [Konfiguration](docs/benutzung.md#eigene-einstellungen) kannst du eigene US-Unternehmen auswählen oder Trading Economics anbinden.

## Screenshots

Alle Ansichten zeigen Beispieldaten. Klicke auf ein Bild, um es in voller Größe zu öffnen.

### Marktübersicht auf Desktop und Smartphone

<p>
  <a href="docs/screenshots/marktuebersicht.png"><img src="docs/screenshots/marktuebersicht.png" width="70%" alt="Desktop mit vier Kursdiagrammen, Kennzahlen, Meldungen und den nächsten Wirtschaftsterminen"></a>
  <a href="docs/screenshots/mobil.png"><img src="docs/screenshots/mobil.png" width="28.7%" alt="Mobile Marktübersicht mit Kursen, Kennzahlen für den Euroraum und Nachrichtenfiltern"></a>
</p>

| Wirtschaft im Ländervergleich | Inflationsverlauf |
| --- | --- |
| [![Leitzinsen, Renditen, Wachstum und Preise in elf Währungsräumen](docs/screenshots/wirtschaft.png)](docs/screenshots/wirtschaft.png) | [![Inflation im Euroraum mit ausgewähltem Monatswert und Datenquelle](docs/screenshots/inflationsverlauf.png)](docs/screenshots/inflationsverlauf.png) |
| **Wirtschaftskalender** | **Welternte** |
| [![Termine nach Währung mit Prognosen und Vorwerten](docs/screenshots/kalender.png)](docs/screenshots/kalender.png) | [![Die zehn größten Weizenerzeuger mit Erntemengen und Weltanteilen](docs/screenshots/welternte.png)](docs/screenshots/welternte.png) |

## Daten und Privatsphäre

Der Server läuft auf deinem Rechner und ruft Daten bei externen Anbietern ab. Er speichert die Ergebnisse in `.cache/`. Merkliste und Einstellungen bleiben im Browser. Wählst du im Kalender „Ist-Werte“, lädt der Browser ein Widget von TradingView. Diese Wahl bleibt gespeichert, bis du zur Wochenliste zurückkehrst.

Der Projektcode steht unter der [MIT-Lizenz](LICENSE). Die [Lizenzhinweise zur Oberfläche](docs/lizenzen.md) nennen die Urheber von Schrift, Symbolen und Flaggen. Für Nachrichten und Marktdaten gelten die Bedingungen der jeweiligen Anbieter.

## Mitmachen

Im [Leitfaden für Beiträge](CONTRIBUTING.md) findest du Hinweise zu Tests, Fehlermeldungen und Pull Requests. Für Sicherheitsmeldungen lies bitte [SECURITY.md](SECURITY.md).
