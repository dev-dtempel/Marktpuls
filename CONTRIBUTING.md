# Zu Marktpuls beitragen

Ein Beispiel für eine falsch zugeordnete Meldung, eine genauere Beschreibung einer Datenreihe oder ein Test für eine fehlende Beobachtung sind gute erste Beiträge.

## Fehler und Ideen

Prüfe die offenen Issues und beschreibe, was du erreichen möchtest. Bei fehlerhaften Zahlen helfen die betroffene Quelle, Einheit und der Zeitraum. Verlinke möglichst die Originalquelle. Entferne persönliche Daten, Schlüssel und deine private Merkliste aus Bildern und Protokollen.

Für Sicherheitsprobleme folge bitte [SECURITY.md](SECURITY.md).

## Lokal entwickeln

Erstelle einen Fork, klone ihn und lege für deine Änderung einen eigenen Branch an. Im Projektordner brauchst du Node.js ab 22.12 und npm.

```sh
npm ci
npm test
npm start
```

Unter Bash erledigt `./setup.sh` die Installation und die Offline-Tests zusammen. Für den optionalen Browsertest öffne ein zweites Terminal und führe `npm run qa` aus. Er benötigt eine laufende Instanz, lokal installiertes Chrome und Live-Daten für die Währungsräume. Bei einem anderen Port setze `QA_URL` im Terminal auf die vollständige lokale Adresse mit abschließendem `/`.

## Pull Request

- Halte Änderungen auf ein Thema begrenzt. Orientiere dich an der Formatierung der jeweiligen Datei und schreibe Oberflächentexte auf Deutsch.
- Ergänze bei Verhaltensänderungen einen Test in `tests/`. Verwende kleine, selbst erstellte Beispieldaten, damit `npm test` ohne Netzwerk funktioniert.
- Prüfe bei Änderungen an der Oberfläche die Bedienung per Tastatur, die schmale Ansicht und beide Farbschemata.
- Führe `npm test` aus. Beschreibe im Pull Request das bisherige Verhalten, deine Änderung und die durchgeführten Prüfungen.

## Projektaufbau

[AGENTS.md](AGENTS.md) fasst Architektur und Prüfungen zusammen. Halte lokale Konfiguration, Cache und Zugangsdaten aus dem Commit heraus.
