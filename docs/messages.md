# Messages: WhatsApp and SMS

| Way | Cost | What you need | Who presses send |
|---|---|---|---|
| **1. WhatsApp by hand** (works now) | Free | A BES phone number with WhatsApp or WhatsApp Business | The office, for each message |
| **2. WhatsApp Business Platform** | Paid to Meta for each delivered message | An account at Meta and approved texts | Nobody |
| **3. SMS provider** | Paid for each SMS | A contract | Nobody |

BES picks by itself: WhatsApp Business first, then SMS, and what cannot leave waits for the office.

## 1. By hand

Office > Messages shows what is waiting, families in an alarm first. **Send on WhatsApp** opens WhatsApp with the text written. BES cannot see if the person then pressed send, so the list says "Opened in WhatsApp by ...".

- An older message is taken back when a newer one replaces it, and a message that is too late (for example a loading time after 3 hours) is not offered any more.
- Use one BES number. Do not use a private phone: names and numbers of passengers would stay on it.
- Somebody must watch the page while buses are on the road. Alarms do not reach the owner or the office by phone in this way.
- A first PIN never goes on WhatsApp.

## 2. WhatsApp Business Platform

1. Make an account at [business.facebook.com](https://business.facebook.com) and an app with WhatsApp at [developers.facebook.com](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started). Add a BES phone number and a way to pay. The number should not be the one you use by hand: sharing one number needs a partner company of Meta.
2. Make a permanent token (a system user with the WhatsApp permissions).
3. Send the texts to Meta for approval, and look at the answer later:

```
node tools/whatsapp.mjs create     (asks Meta to approve the six texts)
node tools/whatsapp.mjs list       (shows which are approved)
node tools/whatsapp.mjs test +264811234567
```

   The tool reads `WA_TOKEN`, `WA_ACCOUNT_ID` (WhatsApp Business Account) and `WA_PHONE_ID` from `.env`.
4. On your own server put `WA_TOKEN`, `WA_PHONE_ID`, `WA_APP_SECRET` and `WA_VERIFY` in `.env`. On Firebase put `waToken`, `waPhone`, `waSecret` and `waVerify` in the secret `BES_KEYS` and deploy again. `WA_VERIFY` is a long text that you make up.
5. In the Meta app set the webhook to `https://<your site>/api/whatsapp` with the same text, and choose the field **messages**. BES then sees Delivered, Read and Failed. Without this step a failed message still says "Sent".

Rules of Meta that shape this:

- BES may start a chat only with an approved text. The six texts are in `web/core/messages.js`. Each has one open place for the facts. Meta can refuse a text that is too open, or call it marketing. Then we need more, narrower texts.
- A new business can write to 250 different people in 24 hours. It goes up after Meta has checked the business.
- People must agree to get messages. The booking page and kiosk say that BES writes by WhatsApp or SMS, and tell passengers to ask their family first. Meta's rules do not say if a passenger may agree for the family, so ask the lawyer.
- Someone who answers STOP gets nothing by itself any more. A message for them waits in the office with the advice to phone. START turns it on again.
- Namibia is in the price group "Rest of Africa". Look at the price list before you start.

Sources: [prices](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing), [limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits), [agreement](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in), [kinds of texts](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization), [links by hand](https://faq.whatsapp.com/5913398998672934).
