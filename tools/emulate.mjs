// Writes the settings for a try-out of the Firebase version on this computer (project demo-bes, nothing leaves the machine). See docs/firebase.md.
import { writeFileSync } from 'node:fs';
const at = (f) => new URL('../functions/' + f, import.meta.url);
writeFileSync(at('.env.demo-bes'), `BES_SITE=http://127.0.0.1:5000/\nBES_AUTH={"apiKey":"x","authDomain":"demo-bes.firebaseapp.com","projectId":"demo-bes"}\nBES_BUCKET=demo-bes.appspot.com\nBES_ADMIN_EMAIL=boss@example.com\nBES_ADMIN_NAME=Boss\n`);
writeFileSync(at('.secret.local'), 'BES_KEYS={"clock":"testclock"}\n');
await import('./pack.mjs');
