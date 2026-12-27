# Guides, consents and forms

Everything is a PDF to download, print or share. The [documents page](https://fmsabisai.github.io/BES-Bus-Excellence-System/forms.html) shows the same documents and sends them on WhatsApp.

## Guides

| Document | For |
|---|---|
| [Passenger guide](../web/guides/BES-passenger-guide.pdf) | Passengers |
| [Guide for families](../web/guides/BES-family-guide.pdf) | Family that follows the bus |
| [Bus owner guide](../web/guides/BES-bus-owner-guide.pdf) | Bus owners |
| [Driver guide](../web/guides/BES-driver-guide.pdf) | Drivers |
| [Office and cash desk guide](../web/guides/BES-office-guide.pdf) | BES staff |

## Rules and privacy

| Document | For |
|---|---|
| [Refund rules](../web/guides/BES-refund-rules.pdf) | Everyone |
| [Privacy notice](../web/guides/BES-privacy-notice.pdf) | Everyone |

## Consents to sign

| Document | For |
|---|---|
| [Bus owner agreement and consent](../web/consents/BES-bus-owner-agreement.pdf) | Each bus owner |
| [Driver consent](../web/consents/BES-driver-consent.pdf) | Each driver |
| [Passenger consent](../web/consents/BES-passenger-consent.pdf) | People who book at a desk |
| [Consent for a child to travel](../web/consents/BES-child-travel-consent.pdf) | Parent or guardian of a child who travels without them |

## Application forms

| Document | For |
|---|---|
| [Bus owner application](../web/forms/BES-bus-owner-form.pdf) | New bus owners |
| [Bus registration](../web/forms/BES-bus-form.pdf) | Each bus |
| [Driver registration](../web/forms/BES-driver-form.pdf) | Each driver |

**The agreement and consents are drafts. A lawyer must check them before real use.** See [before-launch.md](before-launch.md).

## Where people agree

- **Passengers online:** the booking page links to the refund rules and the privacy notice above the button.
- **Passengers at a desk:** they sign the passenger consent. Messages to family are a separate yes or no.
- **Bus owners:** they tick that they accept the agreement when they apply online, or sign it on paper.
- **Drivers:** the owner or the office must tick that the driver has signed the driver consent. BES does not store a copy of the signed page, so keep the paper.

## Changing a document

Guides and consents are in `web/js/guides.js`. Refund percentages, fees and times come from the rules in `web/core/bes.js`. If you change a rule in Office > Rules, the PDFs do not change by themselves: change the starting value in `bes.js` too. Then set the new version, run `npm run demo`, and run `node tools/forms.cjs http://localhost:8080` to make new PDFs.

## Law used in the guides

From the [Road Traffic and Transport Regulations, 2001](http://www.lac.org.na/laws/annoREG/Road%20Traffic%20and%20Transport%20Act%2022%20of%201999-Regulations%202001-053.pdf), read in December 2026: seatbelts (232), driving hours (292 and 293), speed (323 and 324) and phones (342). This is not legal advice.
