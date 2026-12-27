# Adverts and picture guide

All adverts, posters and the picture guide are made by the programs in this folder. Nothing is bought, and there are no pictures or music from other people.

| Program | What it makes |
|---|---|
| `screens.cjs` | New pictures of the phone screens, from the online example (`node screens.cjs http://localhost:8092`) |
| `voice.mjs` | The narration, with the free voice model Kokoro-82M (Apache 2.0). Needs `npm install kokoro-js` |
| `sound.py` | Music and sound effects, calculated note by note, and the mix with the voice. Needs numpy and scipy |
| `ad.html`, `ad.js`, `ad.css` | The film, as a web page that can show any moment |
| `render.cjs` | Takes the pictures of the film. Needs puppeteer-core, Chrome and ffmpeg |
| `make.ps1` | Makes the finished films: 4K, Full HD and phone |
| `print.cjs`, `print.html`, `print.js`, `print.css` | Posters (PNG) and picture guide (PDF and PNG) |

- The sound of the TV films is -23 LUFS, the level TV stations usually ask for. The phone film is louder, -14 LUFS. Ask the TV station for its own rules before you send the film.
- Run `screens.cjs` and `print.cjs` again when the pages, prices or rules change.
- The web address is in `ad.js`, `print.js` and in the picture `screens/ticket-code.png`.
- The finished files go to `media downloads`. That folder is not in Git: the big films are in the GitHub release `adverts-1`, and the smaller files are in `web/media`.
