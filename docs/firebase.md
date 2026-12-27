# BES on Firebase, and moving away later

| Part | Where |
|---|---|
| Web pages | Firebase Hosting |
| Rules and API | One Cloud Function, `api`, in Belgium (`europe-west1`). Firebase Hosting cannot connect to a function in Johannesburg |
| Clock: ends unpaid bookings, sends messages, checks card payments | Cloud Function `clock`, every minute, also in Belgium |
| Data | Firestore, in Johannesburg |
| Uploaded documents | Cloud Storage, in Johannesburg |
| Sign-in with Google or an email link | Firebase Authentication |

A browser can never read Firestore or Storage by itself. Everything goes through the API, which checks who is asking.

**Cost.** Functions and Storage need the pay-as-you-go plan (Blaze) with a bank card. A small start should stay inside or near the free amounts, but nobody can promise a price. Set a budget alert in Google Cloud on the first day.

**Limit of this version.** The server keeps all rows in memory and reads them when it starts, and one server does all the work. That is right for a start with some tens of buses. Move to a VPS, or split the data, before it holds hundreds of thousands of bookings.

## Set up

You need Node 24 and `npm install -g firebase-tools`.

1. Make a project in the Firebase console, turn on Blaze, and add a web app.
2. Authentication: switch on **Google** and **Email/Password with Email link**.
3. Make Firestore and Storage in `africa-south1`.
4. Write `functions/.env.<project id>`. It stays off GitHub.

```
BES_SITE=https://<project id>.web.app/
BES_AUTH={"apiKey":"...","authDomain":"<project id>.firebaseapp.com","projectId":"<project id>"}
BES_BUCKET=<project id>.firebasestorage.app
BES_ADMIN_EMAIL=<email of the first office person>
BES_ADMIN_NAME=<name>
```

5. Save the keys as one secret. `clock` is a long random text. Add the DPO, SMS and WhatsApp keys when you have them (see [messages.md](messages.md)).

```
firebase functions:secrets:set BES_KEYS --project <project id>
{"clock":"...","dpoToken":"","dpoService":"","smsUrl":"","smsAuth":"","waToken":"","waPhone":"","waSecret":"","waVerify":""}
```

6. `npm install --prefix functions`, then `firebase deploy --project <project id>`.
7. Open `/office.html` and sign in with the email from step 4. **Bookings stay closed** until everything under Office > Opening is confirmed.
8. Switch on daily Firestore backups: `gcloud firestore backups schedules create --database="(default)" --recurrence=daily --retention=14d`.

Who signs in how:

| Person | Sign-in |
|---|---|
| Passenger | None needed. An account for points: Google or email link |
| Bus owner, driver | Cellphone number and PIN. They can add Google or an email |
| Cash desk | Cellphone number and PIN |
| Office | Google or email link only, and only emails that the office has added |

## Try it on your own computer

Needs Java 25. Nothing leaves the computer.

```
node tools/emulate.mjs
firebase emulators:exec --project demo-bes --only hosting,functions,firestore,auth,storage "node test/firebase.cjs"
```

The test also lets 40 people book the same seat at the same moment on two servers. One gets it.

## Move to your own server (VPS)

The same rules and pages run on a VPS with `server/server.js` and SQLite. See [setup.md](setup.md).

1. Close bookings under Office > Opening.
2. Copy the data: `node tools/export.mjs <project id> bes-copy.json`. The computer must be signed in with `gcloud auth application-default login`.
3. On the VPS: `node server/server.js --import bes-copy.json`, then start the server and check it.
4. Point the domain to the VPS, open bookings, and delete the copy.

Google and email sign-in keep working on the VPS: set `BES_AUTH`, set `BES_OFFICE_EMAIL_ONLY=1`, run `npm install firebase-admin`, and add the domain under Authentication > Settings.

**MySQL with phpMyAdmin, or MongoDB.** Not built yet, and not needed to leave Firebase. SQLite is one file, needs no database server and is enough for one VPS. If you want to look at the data with phpMyAdmin, only two small functions in `server/server.js` change: the one that loads the rows and the one that saves them. We suggest MySQL over MongoDB for BES, because money needs changes that are saved fully or not at all, and phpMyAdmin works only with MySQL. Never change bookings or payments by hand in phpMyAdmin: the rules would not know about it.
