# Coocks Update-Server

Kleine Webseite für deinen Server:
- **`/`**: Download-Seite mit der aktuellen Version und allen älteren Versionen
- **`/admin`**: Upload-Bereich mit Passwort, um neue APKs vom PC aus hochzuladen
- **`/version.json`**: Die App fragt diese Adresse ab und bietet dann das Update an

Version und versionCode werden automatisch aus der hochgeladenen APK gelesen.

## Installation mit Docker (empfohlen)

```bash
git clone https://github.com/Scobecraft/coocks.git
cd coocks/server
cp .env.example .env
nano .env                      # ADMIN_PASSWORD=dein-langes-passwort
docker compose up -d --build
```

Die Seite läuft dann auf Port **8080**: `http://dein-server:8080`.
Hochgeladene APKs liegen im Docker-Volume `coocks-data` und bleiben bei Neustarts und Updates erhalten.

**Server-Code aktualisieren:**
```bash
cd coocks && git pull && cd server && docker compose up -d --build
```

## Ohne Docker

Node.js 22 installieren, dann:
```bash
cd coocks/server
ADMIN_PASSWORD=dein-langes-passwort node server.js
```
Optional: `PORT` (Standard 8080) und `DATA_DIR` (Standard `./data`).

## HTTPS (empfohlen)

Am einfachsten mit [Caddy](https://caddyserver.com), das das Zertifikat automatisch holt. `Caddyfile`:
```
coocks.deine-domain.de {
    reverse_proxy localhost:8080
}
```
Ohne HTTPS wird das Passwort beim Hochladen unverschlüsselt übertragen.

## Neue Version veröffentlichen

1. Am PC `https://coocks.deine-domain.de/admin` öffnen und mit dem Passwort anmelden.
2. APK in das Feld ziehen, „Was ist neu?“ ausfüllen und auf **Veröffentlichen** klicken.
3. Die App zeigt beim nächsten Start „Neue Version verfügbar“ an.

Die neue APK muss einen **höheren versionCode** haben und mit **demselben Schlüssel** signiert sein
(`keys/coocks-release.jks`), sonst lehnt Android das Update ab.

## App einstellen

In Coocks unter **Mehr → App-Updates** die Adresse `https://coocks.deine-domain.de/version.json` eintragen.
