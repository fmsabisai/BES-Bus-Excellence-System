// Copies the shared rules and API into functions/lib, because Firebase uploads only the functions folder. Runs by itself before each deploy.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url)), lib = join(root, 'functions/lib');
rmSync(lib, { recursive: true, force: true }); mkdirSync(join(lib, 'server'), { recursive: true });
for (const f of ['app.js', 'firestore.js', 'dpo.js', 'whatsapp.js']) cpSync(join(root, 'server', f), join(lib, 'server', f));
cpSync(join(root, 'web/core'), join(lib, 'web/core'), { recursive: true });
console.log('functions/lib is ready');
