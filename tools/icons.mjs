// Takes the icons we use out of the free Lucide set (https://lucide.dev, ISC licence) and writes web/js/icons.js.
// npm pack lucide-static, unpack it, then: node tools/icons.mjs <the unpacked folder>
import { readFileSync, writeFileSync } from 'node:fs';
const USE = 'arrow-right log-out log-in key-round mail trash-2 message-circle list-checks user-plus refresh-cw circle-x flag sparkles credit-card landmark store banknote locate-fixed users package pencil bus smartphone files file-text hand-coins shield-check gift map-pin phone code images download printer share-2 send scan-line camera ticket circle-help user search bell triangle-alert circle-check plus upload eye siren'.split(' ');
const out = USE.map((n) => { const s = readFileSync(`${process.argv[2]}/icons/${n}.svg`, 'utf8'); return `  '${n}': '${s.slice(s.indexOf('>', s.indexOf('<svg')) + 1, s.indexOf('</svg>')).trim().replace(/\s*\n\s*/g, '').replace(/ \/>/g, '/>')}',`; });
writeFileSync(new URL('../web/js/icons.js', import.meta.url), `// Made by tools/icons.mjs from Lucide (https://lucide.dev), ISC licence: see web/vendor/lucide-LICENSE.txt. Do not edit by hand.\nexport const ICONS = {\n${out.join('\n')}\n};\n`);
