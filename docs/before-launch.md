# Before BES takes real money

A new real server starts with bookings **closed**. Office > Opening lists what must be confirmed, and by whom. Prices, fees, times and bank details in the software are examples. These points need a decision or a signature from people, not code.

## 1. Holding other people's money (do this first)

BES collects fares, holds them, and pays bus owners later. Under the Payment System Management Act 14 of 2023, a "payment facilitator" is someone who **holds funds** while offering payment services, and that needs a licence from the Bank of Namibia. The Bank's guidance note of 5 November 2024 also describes platforms that connect buyers and sellers through a licensed provider and may fall outside this (paragraphs 4.3 and 4.4). Which side BES falls on is not clear from the text.

**Ask the Bank of Namibia in writing, and ask DPO, before launch.** Ways that may avoid a licence:

- DPO or a bank holds the money and splits it. DPO's API has "allocations" for sharing a payment (its documentation gives a limit of 89% of the total), so ask if this works in Namibia.
- BES sells the ticket itself and hires the bus owner as a contractor. This changes tax and legal responsibility, so ask a lawyer.

Keep passenger money in its own bank account, never mixed with BES's own money.

Sources: [guidance note](https://www.bon.com.na/CMSTemplates/Bon/Files/bon.com.na/47/4776d0bf-9670-4528-999d-137938081f31.pdf), [the Act](https://www.lac.org.na/laws/annoSTAT/Payment%20System%20Management%20Act%2014%20of%202023.pdf). This is not legal advice.

## 2. When to pay the owner

BES releases **80% when the bus leaves and 20% when it arrives**, together with money for seats sold on the road. Until the bus leaves, BES holds every fare, so a cancelled bus is refunded with the passengers' own money. The 20% covers refunds if the trip goes wrong on the road. A larger refund comes off the owner's next payout, so BES still carries some risk if that owner stops using BES.

Office > Rules can change both numbers, or release money as soon as the bus is full. Put the payout and refund rules in a signed agreement with each owner.

## 3. Decide these numbers (Office > Rules)

| Rule | Example now |
|---|---|
| BES fee | 3% of each fare. See [money.md](money.md), also for card costs |
| Card cost that the owner carries | 0%. Decide after DPO gives its price |
| Points | 1 for each N$10, rewards worth about 1%, paid by BES |
| Kept from the owner until arrival | 20% |
| Refund before boarding is called / after it / after leaving | 90% / 50% / nothing |
| Bus more than this late in leaving: full refund | 2 hours |
| Time to report a trip that went wrong | 48 hours |
| Time for the office to pay a refund | 5 working days |
| Time to pay: card / bank or wallet / cash desk | 15 min / 2 hours / 1 hour |
| Highest fare for each trip | A guess based on distance |
| Speed limit for reports | 100 km/h, the limit for buses and for minibuses for 12 or more people (regulation 324, Road Traffic and Transport Regulations, 2001). A server that was set up earlier keeps its saved limit: change it in Office > Rules |

Have a lawyer check the refund rules against Namibian consumer and transport law before launch.

Fares on public transport are regulated. In May 2026 the minister announced a 15% increase ([The Namibian](https://www.namibian.com.na/taxi-fares-increase-to-n15/)), and NABTA warns that overcharging can cost an operator the permit. Get the approved tariff and enter it. Owners then cannot charge more, even in the festive season.

## 4. Accounts to open

- **DPO Pay merchant account.** You receive a company token and a service type. Ask which payment methods are switched on for Namibia, what refunds cost and how soon money is settled.
  **Compare its price with the 3% fee first:** a card payment can cost more than BES earns on it.
- **Firebase pay-as-you-go plan**, with a budget alert. See [firebase.md](firebase.md).
- **Messages.** Until WhatsApp Business or an SMS provider is connected, a person must send every message by hand from Office > Messages, day and night. An alarm then shows only on the BES pages. Connect one of them before regular trips. An SMS provider also reaches people without WhatsApp. See [messages.md](messages.md).
- **Bank account** for transfers and instant payments. Namibia's instant payment system was reported to have started in June 2026 ([The Brief](https://thebrief.com.na/2026/07/namibia-becomes-fourth-african-country-to-launch-instant-payments-system/)). Ask your bank if it can send payment messages to your server, so that nobody has to paste statements.

## 5. People and safety

- Someone must answer the office alarm number day and night while buses are on the road. Fill in a second number in Office > Rules, for when the first one does not answer. If nobody has decided after 15 minutes, families get a message that BES is checking.
- Let the people who phone families practise with the words on the alarm page. Decide who does it, and agree with the police and hospitals that news of a death always comes from them. Let someone who works with trauma read the texts in [safety.md](safety.md).
- Agree with the MVA Fund (9682) and the police (10111) how you will report a possible accident. BES does not call them automatically.
- Crash detection is an extra. It can miss a crash and it can give a false alarm. Never sell it as a guarantee. The limits in the app are starting values, tested only with made-up movements. Drive some weeks with the app, note each false question, and adjust them.
- The driver app comes from outside the Play Store. Google is bringing in checks of developers for such apps, so register BES as a developer. See [driver-app.md](driver-app.md).
- Drivers must agree to being tracked, and passengers must be told what is stored: name, phone, trip, and the family number.
- Decide who checks registrations, and confirm the document list in [registration.md](registration.md) with the Roads Authority. BES will hold copies of IDs and licences, so also ask a lawyer about privacy duties.

## 6. Guides and consents

The [guides, consents and forms](documents.md) are drafts written from what the system does. Before real use:

- Let a lawyer check the bus owner agreement, the three consents, the refund rules and the privacy notice.
- Namibia has no general data protection law in force yet. A Data Protection Bill is expected in Parliament in February 2027 ([The Brief](https://thebrief.com.na/2026/12/namibias-data-protection-bill-to-advance-in-parliament-in-february-2027/)). Check the documents again when it passes.
- The Electronic Transactions Act 4 of 2019 has a consumer chapter (sections 34 and 35) that was not yet in force when we checked. Its text asks websites to show full contact details, the full price and the terms. The 7-day right to cancel leaves out transport for a set date or period ([the Act](https://www.lac.org.na/laws/annoSTAT/Electronic%20Transactions%20Act%204%20of%202019.pdf)).
- Decide how long bookings and payments are kept. BES does not delete them by itself.
- Put a printed passenger guide, the refund rules and the privacy notice at every kiosk and desk. The kiosk screen does not show them.
- Have the documents translated into the languages your passengers use.

## 7. Parcels, points and luggage

- **Parcels** need answers from CRAN and the Roads Authority first, and stay switched off until then. See [parcels.md](parcels.md).
- **Points** are free, cannot be cashed and are accepted only by BES, so they should not be electronic money. Mention them in the letter to the Bank of Namibia. If you offer lucky draws or prizes, ask a lawyer about the gambling and lottery laws first.
- **Extra luggage** is between the passenger, the driver and the owner. BES says so on the trip page, the ticket, the SMS messages, the kiosk and in the guides. Let the lawyer check that the owner agreement says who pays for lost luggage.
- **Personal data** is kept by Google in South Africa, and the server that works with it is in Belgium. Sign-in is checked by Google and can use other countries. The privacy notice says so. Ask the lawyer to check this against the Data Protection Bill.

## 8. Start small

One owner, one route (for example Windhoek to Oshakati), phones as trackers, and one staffed desk. Run it beside the old way for a month, then add trackers, then the first kiosk.
