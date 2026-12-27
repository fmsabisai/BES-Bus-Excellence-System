# Safety alarms: how families are told

A sensor can be wrong. A pothole, a hard stop or a phone that falls can look like a crash. So a machine may ask a question, but only a person may tell a family that there was an accident.

## The steps

| Step | What happens | Who knows |
|---|---|---|
| 1. The phone asks | After a strong jolt the driver's phone beeps and asks "Is everyone OK?". One button ends it. If the bus drives on, the alarm also ends | Driver. The office page shows it |
| 2. A person checks | No answer after about a minute, the driver asks for help, two devices felt it, or more than 40 km/h was lost in an instant. The office and the owner get a message with the place and the driver's number | Office and owner |
| 3. A person decides | The office phones the driver, the owner or a passenger, writes down who confirmed it, and chooses one of the three below | |
| All is well | Closed. Families who heard nothing get nothing | |
| Nobody is hurt | Families get: "Selma is safe. The bus has a flat tyre near Otavi and will be late." | Families |
| A real accident | **No message with bad news.** The office phones each family from a list, with words to use on the screen. Passengers get a button, "I am safe" | A person tells each family |

If nobody takes the alarm, the office and a second number get a reminder after 2, 5 and 10 minutes.

## If we cannot find out

Silence is hard too, and people hear things on social media. After 15 minutes without a decision, families get one quiet message:

> BES: Selma's bus has stopped near Otavi. A sensor asked us to check on it, and we have not reached the driver yet. Such signals are often false. We write again by 14:45. Questions: +264 61 ...

It says only what is true, does not use the word accident, and promises a time. The next ones come every 30 minutes, at most four in all. The office can ask for 10 more minutes, up to three times. No message goes out while the bus is moving.

## Rules behind the messages

1. The first words answer the first question: is my person safe?
2. No guesses. The family page never shows the place of an alarm on the map, other passengers or injuries.
3. Every message gives a time or a number to call.
4. If the family does not pick up, a message asks them to call. It does not say why in frightening words.
5. BES never says that someone has died. That is for the police or the hospital.
6. The passenger's own "I am safe" goes to the family at once, but not if the office has marked that person as needing care. Then a person phones.
7. Everything that a person decides is written in the log, with the name and the source.

8. While messages are sent by hand, an older message is taken back as soon as a newer one is true. "We are checking" can never arrive after "Selma is safe". A family that never got the first message gets no "good news" either.

These steps are our own design. They follow the idea in the guides below that families hear bad news from a person, in time and with facts. We found no study about text messages after false crash alarms, so let someone with experience in trauma care read the texts before real use.

- [ICAO Doc 9973, assistance to accident victims and their families](https://www.icao.int/SAM/Documents/2016-AIG-RECORDSPRO/Doc%209973.Family%20Assistance_en.pdf)
- [NTSB, Transportation Disaster Assistance](https://www.ntsb.gov/tda/ops)
- [FBI, trauma notification pocket guide](https://le.fbi.gov/file-repository/trauma-notification-pocket-guide.pdf)

## Numbers you can change (Office > Rules)

| Rule | Now |
|---|---|
| Seconds that the server waits for the driver's answer | 75 |
| Minutes before the calm message. 0 switches it off | 15 |
| Second alarm number | Empty. Fill it in |

BES does not phone the MVA Fund (9682) or the police (10111) by itself. A person must do it.

The rules are in `web/core/safety.js` and the tests in `test/safety.test.js`.
