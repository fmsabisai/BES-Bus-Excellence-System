// The narration, made on this computer with Kokoro (free, Apache 2.0 licence). npm install kokoro-js, then: node voice.mjs <out folder>
import { KokoroTTS } from 'kokoro-js'; import { phonemize } from 'phonemizer'; import { writeFileSync } from 'node:fs';
const out = process.argv[2], voice = process.argv[3] || 'bf_emma';
const LINES = [
  ['move', 'Every day, Namibia is on the move.', .95],
  ['wait', 'But how many hours have you lost, waiting for a bus to fill up?', 1],
  ['meet', 'Meet B. E. S. The Bus Excellence System!', 1],
  ['seat', 'Choose your seat on your phone. Then pay by card, by bank, or with cash at our desk.', 1.05],
  ['home', 'Stay at home. We send you a message when your bus is loading.', 1.07],
  ['live', 'Your family can see your bus move. From Vint-hook, all the way to Oshakati.', 1.02],
  ['points', 'And every trip earns you points. For cheaper seats, and even a free one!', 1.03],
  ['end', 'B. E. S. Book your bus seat. Skip the wait.', .95],
];
const t = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' }), info = {};
for (const [k, text, speed] of LINES) { const a = await t.generate(text, { voice, speed }); a.save(`${out}/${k}.wav`); info[k] = +(a.audio.length / a.sampling_rate).toFixed(2); console.log(k, info[k], (await phonemize(text, 'en-gb')).join(' ')); }
writeFileSync(`${out}/voice.json`, JSON.stringify(info));
