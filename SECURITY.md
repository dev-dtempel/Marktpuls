# Sicherheitsprobleme melden

Bitte melde Sicherheitslücken vertraulich über den Tab **Security** auf GitHub, sofern dort **Report a vulnerability** verfügbar ist. Andernfalls kannst du in einem Issue um einen privaten Kontaktweg bitten. Lass technische Details bis dahin weg.

Für die vertrauliche Meldung helfen die betroffene Version, dein Betriebssystem, die Node.js-Version, reproduzierbare Schritte und die beobachtete Auswirkung. Ersetze Schlüssel, Kontaktangaben und lokale Pfade durch Beispieldaten. Hänge weder deine `.env` noch den Inhalt von `.cache` an.

## Lokaler Betrieb

Marktpuls lauscht auf `127.0.0.1` und hat keine Benutzeranmeldung. Gib den Dienst nicht über Portfreigaben, Tunnel oder einen öffentlichen Proxy frei. Auch andere Programme auf deinem Rechner können den lokalen Dienst aufrufen.

Deine Merkliste und Einstellungen liegen im jeweiligen Browserprofil. Der Server speichert Antworten der Anbieter im Datenordner. Wenn du einen eigenen Ordner über `MARKTPULS_CACHE` festlegst, wähle einen Pfad außerhalb des Git-Verzeichnisses.

Wenn ein API-Schlüssel öffentlich wurde, sperre ihn beim Anbieter und erstelle einen neuen. Das Löschen aus dem aktuellen Dateistand entfernt ihn nicht aus älteren Commits.
