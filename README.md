# Coocks

Android-App (Handy & Tablet) für Rezeptsuche nach Kühlschrank-Inhalt, Pflichtzutat, Zeitspanne und Richtung.

## Installieren
`dist/coocks.apk` aufs Handy laden, öffnen, „Installation aus unbekannten Quellen“ einmalig erlauben.

## Neue Versionen verteilen (Update-Funktion)
**Eigener Server (empfohlen):** Im Ordner [`server/`](server/README.md) liegt eine fertige Update-Webseite
mit Download-Seite und Upload-Bereich (`/admin`). APK am PC hochladen, fertig. Die Adresse
`https://deine-domain/version.json` in der App unter **Mehr → App-Updates** eintragen.

**Alternative ohne Server:** Standardmäßig liest die App `updates/version.json` aus diesem Repo.

## Neue Version bauen
```
./release.sh 1.1.0 "Was ist neu"
```
Erhöht den versionCode, baut eine signierte APK und schreibt `updates/coocks.apk` + `updates/version.json`. Danach committen und pushen.

## WICHTIG: Signierschlüssel
`keys/coocks-release.jks` und `keys/signing.properties` (nicht im Repo!) **unbedingt sicher aufbewahren**.
Android installiert Updates nur, wenn sie mit genau diesem Schlüssel signiert sind. Geht er verloren,
muss die App einmal deinstalliert und neu installiert werden (gespeicherte Rezepte gehen dabei verloren).

## Aufbau
- `www/` – die App (HTML/CSS/JS): `js/search.js` Suche über Chefkoch, DuckDuckGo/Bing (site:-Suche über ~24 Rezeptseiten) und Pinterest,
  `js/parse.js` liest schema.org-Rezeptdaten und vereinheitlicht Zutaten/Schritte, Paywall-Erkennung.
- `android/` – Capacitor-Android-Projekt, `AppUpdaterPlugin.java` = Download & Installation von Updates.
