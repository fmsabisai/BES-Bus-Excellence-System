# Put BES on a server

GitHub Pages can show the example but cannot run BES, because bookings need a server and a database. A small Linux server (1 CPU, 1 GB memory) is enough to start.

1. Install Node.js 24 or newer and copy this folder to the server.
2. Copy `.env.example` to `.env` and fill it in.
3. Create the first office account. The PIN is shown once:

   ```
   node --env-file=.env server/server.js --add-admin "Your Name" 0811234567
   ```

4. Start BES: `npm start`. Use a service such as systemd so it starts again after a restart.
5. Put a web server with HTTPS in front, for example Caddy: `bes.example.com { reverse_proxy localhost:8080 }`. BES must never be used without HTTPS. Close port 8080 to the outside.
6. Sign in at `/office.html`, change the PIN, and enter your rules, bank account and fares.

## Update the online example

The `web` folder is published from the branch `gh-pages`. After committing a change, run `git subtree push --prefix web origin gh-pages`.

## Connections

**DPO:** set `DPO_COMPANY_TOKEN` and `DPO_SERVICE_TYPE`. Passengers return to `https://your-server/pay/return`. Test with DPO's test account first: pay, cancel, and close the page halfway.

**SMS:** BES sends `{"to": "+264811234567", "text": "..."}` to `SMS_URL`. If your provider needs another form, change `bySms` in `server/app.js`.

**WhatsApp:** see [messages.md](messages.md).

**Map:** BES starts with the free OpenStreetMap street map. Its [rules](https://operations.osmfoundation.org/policies/tiles/) say commercial services can lose access at any time, so before you grow, take a plan with a map provider and set `MAP_TILES` (an address with `{z}/{x}/{y}`) and `MAP_CREDIT`.

**Live tracking needs HTTPS.** Phones do not share their position with a page that is not secure.

## Backups

BES saves a copy of the database every day in `data/backups` and keeps 14. Copy that folder to another place every day too. To go back to a copy: stop BES, delete `bes.db-wal` and `bes.db-shm`, replace `data/bes.db` with the copy, and start BES.

## Add a town or road

Add it in `tools/build_geo.mjs` and run `node tools/build_geo.mjs`. Add it to the town list in the kiosk program too.
