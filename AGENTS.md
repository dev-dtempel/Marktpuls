# Marktpuls

Deutschsprachiges Dashboard mit Node.js ab 22.12, ES-Modulen und Browser-JavaScript. Der lokale HTTP-Dienst lauscht standardmäßig auf `127.0.0.1:4178`.

## Befehle im Projektordner

| Befehl | Zweck |
| --- | --- |
| `npm ci` | Abhängigkeiten gemäß Sperrdatei installieren |
| `npm start` | Lokalen Dienst starten und optional `.env` einlesen |
| `npm test` | Offline-Tests aus `tests/*.test.mjs` ausführen |
| `npm run qa` | Laufende Anwendung mit Chrome, Playwright und axe prüfen |
| `./setup.sh` | Unter Bash Pakete installieren und Offline-Tests ausführen |

Der Browsertest benötigt lokal installiertes Chrome und Live-Daten. Für einen abweichenden Port die Variable `QA_URL` im Terminal setzen, einschließlich abschließendem Schrägstrich.

## Datenfluss

- `server.mjs` startet den Dienst, `app.mjs` beantwortet Anfragen, `store.mjs` regelt Abruffristen und gespeicherte Daten.
- `feeds.mjs`, `companies.mjs`, `statistics.mjs`, `international.mjs`, `harvest.mjs` und `outlook.mjs` beschreiben die Datenkanäle.
- `article.mjs` prüft einzelne Meldungen, `topics.mjs` ordnet Themen zu und erkennt Werbung.
- `public/app.js` zeichnet die Seite und reagiert auf Eingaben. Die Bereiche stehen in `markets.js` (Marktkacheln), `world.js` (Volkswirtschaft), `harvest.js` (Welternte) und `history.js` (Fenster mit Verlauf).
- `public/chart.js` berechnet Diagramme, `public/logic.js` enthält die Rechenregeln, `public/markup.js` die Bausteine für HTML, Zahlen und Zeitangaben.

Die Seite ruft `/api/data` und für die Welternte `/api/harvest` ab. Beim Neuladen können Daten aus dem Cache sichtbar bleiben, während neue Abrufe im Hintergrund laufen.

## Änderungen prüfen

- Beachte die vorhandene Formatierung. Verwende deutsche Texte und ergänze für geändertes Verhalten einen Test mit selbst erstellten Beispieldaten.
- Halte die Bindung an die lokale Adresse, die Host-Prüfung und die Dateifreigaben in `app.mjs` aufrecht. Prüfe externe Links und maskiere fremde Texte für die HTML-Ausgabe.
- Halte bei neuen Datenkanälen die Abruffristen der Anbieter ein. Prüfe bei Änderungen am Datenformat, ob die bisherige Cache-Version noch passt.
- Führe `npm test` aus. Prüfe bei Änderungen an der Oberfläche auch Tastaturbedienung und schmale Ansichten.

## Konfiguration

Alle Einstellungen sind optional. [`.env.example`](.env.example) enthält die Vorlage. Das [Handbuch](docs/benutzung.md#eigene-einstellungen) beschreibt Port, Cache, Windows-Start, Trading Economics und SEC EDGAR. Halte Schlüssel und Kontaktdaten aus Clientcode, Tests und Git heraus.

Weitere Hinweise stehen in [CONTRIBUTING.md](CONTRIBUTING.md).
