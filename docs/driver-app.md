# BES Driver app

A native Android app for drivers and bus owners. Android 7 or newer. Written in Kotlin, in the folder `android`. It uses the same server and the same sign-in as the website.

Download: [app page](https://fmsabisai.github.io/BES-Bus-Excellence-System/app.html), [Releases on GitHub](https://github.com/fmsabisai/BES-Bus-Excellence-System/releases) or https://bes-namibia.web.app/app.html

## What it does

- **Scans tickets.** The camera reads the code and the server answers: paid and on this trip (green), not paid or too early (yellow), another trip or used before (red). Without signal it checks against the passenger list on the phone and tells the server later. Two phones without signal can both accept the same ticket.
- **Follows the bus** from "Bus is leaving" until the last town, also with the screen off. It asks for a position every few seconds and sends them together every 15 seconds. Without signal they are kept, also after a restart, and sent later.
- **Is known during the trip.** The server knows which phone follows the bus: make, model, Android and app version, battery, and a random number that the app makes. It does not read the IMEI or the phone number.
- **Feels strong jolts** with the accelerometer and the gyroscope, and asks "Is everyone OK?". What happens then: [safety.md](safety.md).
- **Practises** without an account, with the practice tickets on the app page.

## How it feels an accident

`CrashDetector.kt` looks at the movement of the last seconds, 100 to 200 times a second if the phone can:

| Sign | Meaning |
|---|---|
| Impact | A large change of speed, mostly sideways or forwards, within 150 ms, while the bus was driving |
| Rolled over | The phone turned strongly and stays at another angle, and the bus lost its speed |
| Not an accident | Mostly up and down (pothole), falling freely first (the phone fell), or the bus keeps driving |

Hard braking and sharp turns are written in the trip report and raise no alarm. A phone without a gyroscope still works, but is easier to fool. Many phones measure only up to 4 or 8 g; the app allows for that.

**The limits are starting values.** They were tested only with made-up movements, not on a road and not in a crash. It can miss an accident. Put the phone in a firm holder.

## Installing and Android's rules

The app is not in the Play Store, so Android asks if the browser may install apps, and Play Protect may warn.

Google is also bringing in [developer verification](https://android-developers.googleblog.com/2026/03/android-developer-verification.html). An app from a developer who is not verified then needs extra steps on the phone and a waiting time of one day. We did not find a date for Namibia. **To do:** register BES as a developer with Google, with the name `na.bes.driver` and the signing key below. Google describes a free account for up to 20 phones, which is enough for a test.

## The signing key

Every version must be signed with the same key, or phones refuse the update. The key is **not** in this repository. It is on the computer of the owner of BES, in the folder `BES App Signing Key`. Keep a copy in a safe place. If it is lost, every driver must delete the app and install a new one. Its SHA-256 fingerprint:

```
3bc143ab9d3cf05710aaf1c54789236ca8f88c29c9a8fefc9a3f0100e164b0c8
```

## Making a new version

1. Raise `versionCode` and `versionName` in `android/app/build.gradle.kts`.
2. Run the tests: `gradle :app:testDebugUnitTest`. You need JDK 21 and Android SDK 36. With `BES_TEST_SITE` set to a running `npm run demo`, they also sign in, scan, leave and feel a made-up crash against the server.
3. Run `android/release.ps1`. It builds, checks the signature and writes `web/app/BES-Driver.apk` and `web/app/version.json`.
4. Publish the website, and add the file to a new release on GitHub. Phones with the old version show a "Get it" button.

A new version must work with the old server and the other way round for a while, because drivers update late.

## Not done yet

- Only in English
- No version for iPhone. Those drivers can use the website
- Some makes of phone stop apps in the background to save power. If tracking stops, set the battery use of BES Driver to "Unrestricted"
