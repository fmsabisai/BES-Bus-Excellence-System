# Design

## Parts

```
Passenger phone ─┐
Family phone ────┤                      ┌─ DPO Pay (cards and other methods)
Owner, driver ───┼── HTTPS ── BES server┼─ SMS provider
Office, desk ────┤            + SQLite  └─ Bank statement (pasted by the office)
Kiosk (ESP32-S3) ┤
Bus tracker ─────┘
```

One Node.js program serves the pages and the API and saves to one SQLite file. All rules are in `web/core/bes.js`, which has no network or file code, so the same rules run in the tests and in the browser example. One program handles one request at a time, so two people can never get the same seat. This is enough for a national start. If BES outgrows one server, replace `web/core/store.js` with PostgreSQL.

## Seats are sold by part of the trip

A trip is a list of towns. A booking uses one seat from town *i* to town *j*. A seat is free for you if nobody uses it on any part of *your* journey, so one seat can carry one person from Windhoek to Tsumeb and another from Tsumeb to Oshakati.

- Before the bus is full, seats are sold only from the first town. Otherwise someone boarding in Tsumeb could keep a seat empty from Windhoek and the bus would never fill.
- Once it is full (or the owner decides to leave with empty seats), seats that become free are sold from the towns on the way.
- Booking in a town closes 10 minutes before the bus gets there.
- Search puts the bus closest to full first, so buses fill one after the other.

## Trip states

`open` → `full` → `boarding` → `departed` → `arrived`, or `cancelled`.

"Full" means every seat from the first town is paid. An unpaid hold keeps a bus from being full, but holds always end.

## Money

| Case | What happens |
|---|---|
| Paid in time | Ticket and SMS |
| Paid after the hold ended | A free seat on the same bus if there is one, otherwise a refund |
| Paid too little | Seat still waits; SMS says how much is missing. Returned if the hold ends |
| Paid too much or twice | The extra is put on the refund list |
| The same payment arrives twice | Counted once, by its bank or DPO reference |
| Cash to the driver | Seat is marked; the owner keeps the cash and the fee comes off the payout |
| Trip cancelled after the owner was paid | Passengers are refunded; the amount comes off the owner's next payout |

### Refunds

No refund is paid until the passenger asks on the ticket page and chooses card, bank or wallet.

| Reason | Amount |
|---|---|
| Passenger cancels before boarding is called | 90%. The 10% stays with BES |
| Passenger cancels after boarding is called | 50%. The rest is shared as a normal fare |
| Bus has left, or the passenger came late | Nothing |
| Bus cancelled, or more than 2 hours late in leaving | 100% |
| Paid too much, twice or too late | 100% of the extra |
| Trip went wrong on the road, reported within 48 hours | The office decides after checking. It comes off the owner's money |

Money nobody has asked for stays on a separate line in the office, because it still belongs to the passenger. The office sees the request, pays it, and enters the reference. A request can be paid only once.

DPO: BES asks DPO for a payment page, and counts the money only after asking DPO itself (`verifyToken`) and checking the amount and currency. The address the passenger returns to proves nothing. BES also checks open payments every minute, in case the passenger closes the page.

BES never sends money by itself. The office makes the bank payment and enters the reference, so a fault in the software cannot empty the account.

## Tracking and arrival time

The tracker sends a position every 15 seconds. The server finds the nearest point on the stored road, which gives the distance covered. Arrival time = distance left ÷ the bus's own average speed (between 60 and 110 km/h) + 8 minutes for each town on the way. Within 1.5 km of a town the bus counts as arrived there, and passengers for that town are marked as off.

If the tracker fails, the driver's phone can send positions, or the driver presses "We are at Otavi".

The family link is long and random, shows only the first name and the bus, can be replaced at any time and closes two hours after arrival.

## Accident alarm

1. The tracker measures movement 200 times a second and looks for a big change of speed within 150 ms, a strong peak, a moving bus that then stands still, or a bus lying on its side. Potholes push mostly upwards and are ignored.
2. The buzzer sounds and the alarm goes to the server at once. The owner and office get an SMS with the place and the driver's number.
3. If all is well, the driver presses OK, or the owner or office clears the alarm.
4. If nobody clears it within 3 minutes, family gets an SMS. The office can also send it at once.

The wait is on purpose. A false message to 22 families is serious, but so is silence after a real crash.

## Safety of accounts

PINs are stored with scrypt, sign-in is limited to 6 tries for each number in 15 minutes, sessions last 12 hours, devices have their own keys that can be removed, every money action is written to a log, and pages allow no outside scripts. Office accounts should get a second sign-in step (SMS code) before launch; this is not built yet.

## Look

Sun yellow `#F0B323` and grey `#6D6F71` carry the design and red `#DA291C` is the accent. Century Gothic (Arial where it is missing), with Palatino Linotype Italic for sub-headings. No university name or logo is used.

## Good next steps

- Oshiwambo, Afrikaans, Rukwangali and Silozi, translated by speakers
- USSD booking for phones without internet
- Parcels: a sender's box travels and is tracked like a passenger
- Second sign-in step for the office, and two people to approve large payouts
- Automatic bank messages in place of pasted statements
