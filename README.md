# BES, Bus Excellence System

BES helps owners of long-distance buses in Namibia to fill their buses, get paid and keep passengers safe. Passengers book on the web or at a kiosk, stay at home until the bus is loading, and let family follow the trip.

**Status: working first version.** The web system, server and rules are tested. The tracker and kiosk programs have not yet run on real hardware, and the driver app has not yet been on a real trip. DPO, automatic messages and the bank account must be connected before real use, and a real server keeps bookings closed until the office has confirmed the approvals. Read [docs/before-launch.md](docs/before-launch.md) first.

## Try it

**Online example: https://fmsabisai.github.io/BES-Bus-Excellence-System/** It runs only in your own browser. Do not enter real details.

**Real system, in testing: https://bes-namibia.web.app/** It runs on Firebase. Bookings are closed until the approvals are in place.

**BES Driver app for Android:** the [app page](https://fmsabisai.github.io/BES-Bus-Excellence-System/app.html) has the download, how to install it and practice tickets. The file is also under [Releases](https://github.com/fmsabisai/BES-Bus-Excellence-System/releases). How it works: [docs/driver-app.md](docs/driver-app.md).

**Logo and brand guide:** [docs/brand](docs/brand).

**Guides, consents and forms (PDF):** the [documents page](https://fmsabisai.github.io/BES-Bus-Excellence-System/forms.html) has them all to read, download or send on WhatsApp.

**Adverts and picture guide:** the [media page](https://fmsabisai.github.io/BES-Bus-Excellence-System/media.html) has the TV and phone adverts, posters and a [picture guide](web/media/BES-picture-guide.pdf). How they are made: [tools/advert](tools/advert).

| Guides and rules | Consents to sign (drafts) | Application forms |
|---|---|---|
| [Passenger guide](web/guides/BES-passenger-guide.pdf) | [Bus owner agreement and consent](web/consents/BES-bus-owner-agreement.pdf) | [Bus owner application](web/forms/BES-bus-owner-form.pdf) |
| [Guide for families](web/guides/BES-family-guide.pdf) | [Driver consent](web/consents/BES-driver-consent.pdf) | [Bus registration](web/forms/BES-bus-form.pdf) |
| [Bus owner guide](web/guides/BES-bus-owner-guide.pdf) | [Passenger consent](web/consents/BES-passenger-consent.pdf) | [Driver registration](web/forms/BES-driver-form.pdf) |
| [Driver guide](web/guides/BES-driver-guide.pdf) | [Consent for a child to travel](web/consents/BES-child-travel-consent.pdf) |  |
| [Office and cash desk guide](web/guides/BES-office-guide.pdf) |  |  |
| [Refund rules](web/guides/BES-refund-rules.pdf) |  |  |
| [Points rules](web/guides/BES-points-rules.pdf) |  |  |
| [Parcel guide](web/guides/BES-parcel-guide.pdf) and [parcel rules](web/guides/BES-parcel-rules.pdf) |  |  |
| [Privacy notice](web/guides/BES-privacy-notice.pdf) |  |  |

How registration works, and which documents are needed: [docs/registration.md](docs/registration.md). About the guides and consents: [docs/documents.md](docs/documents.md).

On your own computer:

You need [Node.js](https://nodejs.org) 24 or newer. There is nothing else to install.

```
npm run demo
```

Open http://localhost:8080. All people, buses and money are made up, and everything is forgotten when you stop it.

| Page | For | Example number, PIN 123456 |
|---|---|---|
| `/` | Passengers: search, choose a seat, pay, ticket | none |
| `/account.html` | Passenger account: points, rewards, trips. In the example press Sign in with Google; no real sign-in happens | none |
| `/parcel.html` | Send a small parcel with a bus | none |
| `/track.html` | Family: follow the bus from the ticket's private link | none |
| `/owner.html` | Bus owner, driver | 0815550101, 0815550111 |
| `/owner.html#apply` | A new bus owner applies | none |
| `/app.html` | Driver app: download and practice tickets | none |
| `/forms.html` | Guides, consents and paper forms: read, download, print, WhatsApp | none |
| `/media.html` | Adverts, posters and picture guide. Only on GitHub Pages | none |
| `/office.html` | BES office, cash desk | 0815550100, 0815550120 |
| `/kiosk.html` | The kiosk screen. Add `?full&town=oshakati` to run it on a tablet | none |

Accounts need the online example or Firebase, because `npm run demo` has no email sign-in.

The `web` folder also works alone on GitHub Pages as an example: the same rules then run inside the browser.

## How a trip works

1. The owner opens a trip: bus, towns, fare (never above the highest allowed fare), latest leaving time and pick-up point.
2. Passengers choose a seat and pay. An unpaid seat is kept for a limited time and then opens again.
3. When every seat is paid, the bus is **full**. The owner is told. The money stays with BES until the bus leaves.
4. The owner drives to the open market and calls boarding. Everyone gets a message with the place and time.
5. The driver checks tickets by scanning or typing the code, then leaves. Extra luggage is paid to the driver here, not to BES. 80% of the owner's money is released now, and the rest when the bus arrives.
6. When someone gets off in a town, that seat is sold again **from that town onwards**, while the bus is still on its way there. The page shows when the bus arrives.
7. Family sees the bus move on a live street map until the passenger arrives, with the distance left and arrival time. The position comes from the driver's phone or the bus tracker. After a strong jolt the phone asks the driver if everyone is OK, and a person at BES checks before families are told: [docs/safety.md](docs/safety.md).
8. A passenger who wants money back asks for it on the ticket page. The rules decide the amount, and the office pays it.
9. BES keeps 3% of each fare. Passengers with an account earn points, and BES pays for the rewards. How this compares with Yango: [docs/money.md](docs/money.md).
10. Small parcels can travel with a bus that has room. This is switched off on a real server until CRAN and the Roads Authority have answered: [docs/parcels.md](docs/parcels.md).

## What is in here

| Folder | Content |
|---|---|
| `web/core` | The rules: seats, payments, payouts, arrival times, safety. Used by the server and the browser example |
| `web` | All pages. No build step |
| `server` | The API with sign-in, DPO Pay, WhatsApp and SMS. Runs on your own computer or VPS with SQLite and a daily backup |
| `functions`, `firebase` | The same API on Firebase, with Firestore. See [docs/firebase.md](docs/firebase.md) |
| `android` | BES Driver app (Kotlin): scans tickets, follows the bus, feels strong jolts |
| `firmware/tracker` | Bus tracker: ESP32, 4G, GPS and motion sensor |
| `firmware/kiosk` | Kiosk: ESP32-S3 with 7 inch touch screen and receipt printer |
| `docs` | [Design](docs/design.md), [safety alarms](docs/safety.md), [driver app](docs/driver-app.md), [hardware](docs/hardware.md), [setup](docs/setup.md), [before launch](docs/before-launch.md), [money and points](docs/money.md), [parcels](docs/parcels.md), [Firebase and moving to a VPS](docs/firebase.md) |

## Tests

```
npm test
```

This checks the rules and the real server, including double booking, late and repeated payments, refunds, payouts and who may do what. `test/firebase.cjs` runs the whole Firebase version on your computer, `test/browser.cjs` walks through every page in Chrome, `test/live.cjs` tests live tracking with two phones, and `firmware/tracker/test` checks the crash detection with made-up movements.

## Credits

Road shapes: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). Outline of Namibia: Natural Earth. Map pictures: OpenStreetMap. Map library: [Leaflet](https://leafletjs.com), BSD-2 licence. QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase, MIT licence. Code reader in the driver app: [ZXing](https://github.com/zxing/zxing) and [zxing-android-embedded](https://github.com/journeyapps/zxing-android-embedded), Apache 2.0. Voice in the adverts: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache 2.0.
