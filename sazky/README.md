# Sázky na kurzy (třídní hra o body)

Bez závislostí, stačí Node.js 18+. Spuštění lokálně: `node server.js` -> http://localhost:3000

- Žáci: adresa `/` (jméno + 4místný PIN, začínají s 1000 body)
- Učitel: adresa `/ucitel` (heslo z proměnné `TEACHER_PASSWORD`, výchozí `ucitel`)

## Nasazení na render.com
1. Nahraj obsah složky na GitHub.
2. Render -> New -> Web Service -> vyber repozitář.
3. Runtime: Node, Build Command: `echo ok`, Start Command: `node server.js`.
4. V Environment přidej `TEACHER_PASSWORD` (vlastní heslo učitele).

Pozn.: na bezplatném tarifu se služba po 15 min nečinnosti uspí a po probuzení se data
(žáci, body) mohou ztratit. Stránku si otevři pár minut před hodinou a během hodiny drž otevřenou.
