// Sign in with Google or with a link sent by email. Firebase confirms the email, then the BES server makes its own session.
// The Firebase library is loaded only on pages with a sign-in form. Nothing of it stays in the browser.
import * as api from './api.js';
import { html, put, field, dialog, closeDialog, toast } from './ui.js';

let F; // the Firebase library
const firebase = () => F ??= Promise.all([import('../vendor/firebase/app.js'), import('../vendor/firebase/auth.js')]).then(([a, m]) => { const auth = m.initializeAuth(a.initializeApp(api.mail()), { persistence: m.inMemoryPersistence, popupRedirectResolver: m.browserPopupRedirectResolver }); auth.languageCode = 'en'; return { m, auth }; }).catch((e) => { F = null; throw e; });
const SAY = { 'auth/popup-closed-by-user': 'The Google window was closed. Please try again.', 'auth/cancelled-popup-request': 'Please try again.', 'auth/popup-blocked': 'Your browser blocked the Google window. Allow it, or use the email link.', 'auth/invalid-action-code': 'This link was already used or is too old. Ask for a new one.', 'auth/expired-action-code': 'This link is too old. Ask for a new one.', 'auth/invalid-email': 'Use the same email address that got the link.', 'auth/network-request-failed': 'No connection. Check your internet and try again.', 'auth/quota-exceeded': 'Too many emails were sent today. Use Google, or try again tomorrow.', 'auth/too-many-requests': 'Too many tries. Please wait a few minutes.' };
const tidy = (e) => { if (!e.code) return e; console.warn(e.code); return Object.assign(new Error(SAY[e.code] || 'Sign-in did not work. Please try again.'), { status: 1 }); };
const remember = (k, v) => { try { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* storage is blocked: the person types the email again */ } }, recall = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

// as: 'customer', 'staff', or 'link' to add an email to an account that is already signed in with a PIN
async function finish(cred, as) { const { m, auth } = await firebase(), token = await cred.user.getIdToken(); await m.signOut(auth).catch(() => {}); return api.call(as === 'link' ? 'linkEmail' : 'loginEmail', { token, as }); }
const G = html`<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.500c3.540 0 6.710 1.220 9.210 3.600l6.850-6.850C35.900 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.500 24 9.500z"/><path fill="#4285F4" d="M46.980 24.550c0-1.570-.15-3.090-.38-4.550H24v9.020h12.940c-.58 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z"/><path fill="#FBBC05" d="M10.530 28.590c-.48-1.450-.76-2.990-.76-4.590s.27-3.140.76-4.590l-7.980-6.190C.92 16.460 0 20.120 0 24c0 3.880.92 7.540 2.560 10.780l7.970-6.190z"/><path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.300-8.160 2.300-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z"/></svg>`;

export function emailBlock(H, as, done, example = 'selma@example.com') {
  if (!api.mail()) return ''; if (!api.local()) firebase().catch(() => {}); // ready before the button is pressed, or the browser blocks the window
  const local = async (email) => { await api.call(as === 'link' ? 'linkEmail' : 'loginEmail', { email, as }); closeDialog(); await done(); };
  H.google = async () => { if (api.local()) return local(example); try { const { m, auth } = await firebase(), p = new m.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await finish(await m.signInWithPopup(auth, p), as); } catch (e) { throw tidy(e); } await done(); };
  H.mailLink = async (d, f) => { const email = d.email.trim().toLowerCase();
    if (api.local()) { H.mailOpen = () => local(email); dialog('Example email', html`<p>With real accounts we send a link to <b>${email}</b>. No email is sent now.</p><button class="btn" data-do="mailOpen">Example: open the link</button>`); return; }
    try { const { m, auth } = await firebase(); await m.sendSignInLinkToEmail(auth, email, { url: `${location.origin}${location.pathname}?as=${as}`, handleCodeInApp: true }); } catch (e) { throw tidy(e); }
    remember('bes-mail', email); f.outerHTML = String(html`<div class="note"><b>Look in your email.</b><p style="margin:6px 0 0">We sent a link to ${email}. Open it on this phone or computer. It can take a few minutes. Look in the spam folder too.</p></div>`.s); };
  return html`<button type="button" class="btn alt google" data-do="google">${G} ${as === 'link' ? 'Use Google' : 'Sign in with Google'}</button><p class="or">or</p><form data-form="mailLink">${field('Email', 'email', html`type="email" autocomplete="email" inputmode="email" required maxlength="120"`, 'We send you a link. You need no password.')}<p class="err" role="alert"></p><button class="btn">Send me the link</button></form>`;
}

// The person has opened the link in the email. true: signed in, 'wait': we ask for the email first, false: nothing to do
export async function openLink(main, H, done) {
  const q = new URLSearchParams(location.search); if (api.local() || !api.mail() || q.get('mode') !== 'signIn' || !q.get('oobCode')) return false;
  const href = location.href, as = ['staff', 'link'].includes(q.get('as')) ? q.get('as') : 'customer'; history.replaceState(null, '', location.pathname);
  const go = async (email) => { try { const { m, auth } = await firebase(); await finish(await m.signInWithEmailLink(auth, email, href), as); } catch (e) { throw tidy(e); } remember('bes-mail'); if (as === 'link') toast('You can now sign in with this email.'); };
  const saved = recall('bes-mail'); if (saved) { try { await go(saved); return true; } catch (e) { toast(e.message, true); return false; } }
  H.mailAgain = async (d) => { await go(d.email.trim().toLowerCase()); await done(); };
  put(main, html`<section class="band sun"><div class="wrap narrow"><h1>Confirm your email</h1><form data-form="mailAgain" class="panel"><p>You opened the link in another browser. Type the email address that got the link.</p>${field('Email', 'email', html`type="email" autocomplete="email" required`)}<p class="err" role="alert"></p><button class="btn">Sign in</button></form></div></section>`); return 'wait';
}
export { remember, recall };
