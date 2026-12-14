# Coocks

Android-App (Handy & Tablet) für Rezeptsuche nach Kühlschrank-Inhalt, Pflichtzutat, Zeitspanne und Richtung.

## Installieren
`dist/coocks.apk` aufs Handy laden, öffnen, „Installation aus unbekannten Quellen“ einmalig erlauben.

## Neue Versionen verteilen (Update-Funktion)
Die App prüft beim Start eine Update-Adresse (in der App unter **Mehr → App-Updates** eintragen):

**Variante A – eigene Webseite:** Lade `coocks.apk` und `version.json` aus `dist/` in denselben Ordner deiner Webseite
(z.B. `https://deine-seite.de/coocks/`). In der App: `https://deine-seite.de/coocks/version.json`.

**Variante B – GitHub (eingestellt):** Neues Release in Scobecraft/Coocks mit Tag z.B. `v1.1.0` anlegen und die APK anhängen. Die App fragt standardmäßig `github:Scobecraft/Coocks` ab.
In der App: `github:benutzername/repo`.

Ist dort eine höhere Version, zeigt die App oben ein Banner „Neue Version verfügbar → Installieren“;
sie lädt die APK selbst herunter und öffnet den Android-Installer.

## Neue Version bauen
```
./release.sh 1.1.0 "Was ist neu"
```
Erhöht den versionCode, baut eine signierte APK und schreibt `dist/coocks.apk` + `dist/version.json`.

## WICHTIG: Signierschlüssel
`keys/coocks-release.jks` und `keys/signing.properties` (nicht im Repo!) **unbedingt sicher aufbewahren**.
Android installiert Updates nur, wenn sie mit genau diesem Schlüssel signiert sind. Geht er verloren,
muss die App einmal deinstalliert und neu installiert werden (gespeicherte Rezepte gehen dabei verloren).

## Aufbau
- `www/` – die App (HTML/CSS/JS): `js/search.js` Suche über Chefkoch, DuckDuckGo/Bing (site:-Suche über ~24 Rezeptseiten) und Pinterest,
  `js/parse.js` liest schema.org-Rezeptdaten und vereinheitlicht Zutaten/Schritte, Paywall-Erkennung.
- `android/` – Capacitor-Android-Projekt, `AppUpdaterPlugin.java` = Download & Installation von Updates.
