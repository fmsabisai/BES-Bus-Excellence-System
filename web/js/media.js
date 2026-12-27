// Adverts, posters and the picture guide. The files are made with tools/advert.
// This page is only on GitHub Pages: big files on Firebase Hosting would cost money (see "ignore" in firebase.json).
import { dress } from './links.js';
import { frame, PUBLIC_NAV, toast, $ } from './ui.js';
const NAMES = ['Front page', 'Book your seat', 'Travel day', 'Family follows the bus', 'Points and free seats', 'For bus owners', 'Good to know'];
$('.steps7').innerHTML = NAMES.map((n, i) => `<a href="./media/guide/page-${i + 1}.png" target="_blank" rel="noopener"><img src="./media/guide/small-${i + 1}.jpg" width="400" height="566" loading="lazy" alt="Page ${i + 1}: ${n}"></a>`).join('');
const TYPES = { mp4: 'video/mp4', png: 'image/png', pdf: 'application/pdf' }, ready = {}; // a file is fetched only when someone wants to send it, to save data
if (navigator.canShare) for (const b of document.querySelectorAll('[data-send]')) {
  b.hidden = false; const n = b.dataset.send;
  b.onclick = async () => { b.disabled = true;
    try {
      if (!ready[n]) { toast('Loading the file.'); const r = await fetch('./media/' + n).catch(() => null); if (!r?.ok) return toast('The file could not be loaded. Try again.', true); ready[n] = new File([await r.blob()], n, { type: TYPES[n.split('.').pop()] }); }
      const files = [ready[n]]; if (!navigator.canShare({ files })) return toast('This browser cannot send files. Download the file and send it from WhatsApp.', true);
      await navigator.share({ files }).catch((e) => { if (e.name === 'NotAllowedError') toast('The file is ready. Press the button again.'); else if (e.name !== 'AbortError') throw e; }); // on a slow connection the phone wants a second tap
    } finally { b.disabled = false; } };
}
frame(PUBLIC_NAV, 'Documents');
dress($('main'));
