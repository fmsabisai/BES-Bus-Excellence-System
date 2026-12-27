// Copies everything from Firebase into one file, to keep as a backup or to move to your own server. See docs/firebase.md.
//   node tools/export.mjs <project id> <new file>
// The file holds personal details, IDs and PIN hashes. Keep it off GitHub, chat and email, and delete it when you are done.
import { createRequire } from 'node:module';
import { existsSync, writeFileSync } from 'node:fs';
import { TABLES } from '../server/firestore.js';

const [project, file] = process.argv.slice(2); if (!project || !file) { console.error('Use: node tools/export.mjs <project id> <new file>'); process.exit(1); } if (existsSync(file)) { console.error('That file already exists. Nothing was changed.'); process.exit(1); }
const need = createRequire(new URL('../functions/package.json', import.meta.url)), { initializeApp } = need('firebase-admin/app'), { getFirestore } = need('firebase-admin/firestore'), { getStorage } = need('firebase-admin/storage');
initializeApp({ projectId: project, storageBucket: process.env.BES_BUCKET || `${project}.firebasestorage.app` });
const fs = getFirestore(), rev = async () => (await fs.doc('sys/rev').get()).data()?.rev ?? 0; let tables, before;
do { before = await rev(); tables = {}; for (const t of TABLES) if (t !== 'sessions') { const rows = (await fs.collection(t).get()).docs.map((d) => d.data()); if (rows.length) tables[t] = rows; } } while (before !== await rev()); // someone saved while we were copying: start again
const files = {}, missing = []; for (const d of tables.docs || []) if (d.file) try { files[d.file] = (await getStorage().bucket().file('docs/' + d.file).download())[0].toString('base64'); } catch { missing.push(d.id); }
writeFileSync(file, JSON.stringify({ made: new Date().toISOString(), project, tables, files }), { mode: 0o600, flag: 'wx' });
console.log(Object.entries(tables).map(([t, r]) => `${t}: ${r.length}`).join('\n') + `\ndocument files: ${Object.keys(files).length}`); if (missing.length) { console.error(`PROBLEM: ${missing.length} document files could not be copied: ${missing.join(', ')}`); process.exitCode = 1; }
process.exit();
