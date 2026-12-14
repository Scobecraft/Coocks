# Coocks

Android-App (Handy & Tablet) für Rezeptsuche nach Kühlschrank-Inhalt, Pflichtzutat, Zeitspanne und Richtung.

## Installieren
`dist/coocks.apk` aufs Handy laden, öffnen, „Installation aus unbekannten Quellen“ einmalig erlauben.

## Neue Versionen verteilen (Update-Funktion)
Die App fragt beim Start `updates/version.json` in diesem Repo ab
(https://raw.githubusercontent.com/Scobecraft/coocks/main/updates/version.json).
Ist dort ein höherer `versionCode`, zeigt sie das Banner „Neue Version verfügbar → Installieren“,
lädt `updates/coocks.apk` selbst herunter und öffnet den Android-Installer.

**Eine neue Version veröffentlichen = `updates/` aktualisieren und pushen.** Fertig.

Die Adresse lässt sich in der App unter **Mehr → App-Updates** ändern (eigene Webseite mit version.json
oder `github:benutzer/repo` für GitHub-Releases mit angehängter APK).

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
