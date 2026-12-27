# Registering owners, buses and drivers

## Two ways in, one place

| | Online | On paper |
|---|---|---|
| Bus owner | Applies at `owner.html#apply` and uploads documents | Fills in the [bus owner form](../web/forms/BES-bus-owner-form.pdf) and brings it to the office |
| Bus | The approved owner adds it under My buses | [Bus form](../web/forms/BES-bus-form.pdf) |
| Driver | The approved owner adds the driver under My drivers | [Driver form](../web/forms/BES-driver-form.pdf), signed by the driver and the owner |

The page `forms.html` lets anyone download, print or send the empty forms on WhatsApp.

The office types a paper form in at **Office > Registrations**. It is saved in the same tables, with the same checks, as an online application. BES gives it a form number (for example D-0032) to write on the paper, and a scan of the signed form is needed before approval. The first PIN goes to the person's own phone by SMS. The office cannot see it on screen, and it never goes on WhatsApp. Without an SMS provider, ask the person to apply online instead: there they choose their own PIN.

## Checking

1. The office opens a registration, looks at each document and accepts or refuses it. A refusal is sent to the owner with the reason.
2. When every needed document is accepted, the office records how it checked them (originals seen, or checked with the Roads Authority) and approves.
3. An owner gets the full account only after approval. A bus can take bookings only when the owner, the bus and its driver are approved, the driver's licence code fits the weight of the bus, and no document ends before the trip does.
4. BES warns the owner 30 and 7 days before a document ends. After that, new trips are stopped until the new one is accepted.
5. Changing a name, number plate, seats, weight or licence code sends the record back to the office.

Seeing a scan does not prove that a permit is real. Agree with the Roads Authority how BES can check permits, operator cards and licences.

## Which documents, and why

Checked in December 2026. This is not legal advice. **Ask the Roads Authority (NaTIS) to confirm this list before launch.**

| Document | Where it comes from |
|---|---|
| **Bus:** road carrier permit | Law. Road Transportation Act 74 of 1977 and its 2022 regulations. Some permits have no end date, so the date may be left empty |
| **Bus:** operator card, category P | Law. Regulations 284 to 286 |
| **Bus:** roadworthy certificate | Law. Regulations 153 and 160. It ends with the licence disc |
| **Bus:** licence disc | Law. Regulation 33, valid for 12 months |
| **Bus:** registration certificate | Vehicles must be registered. BES also uses it for the owner and weight |
| **Bus:** photo | BES rule |
| **Bus:** passenger insurance | Optional. We did not find a law that requires it. BES should decide |
| **Driver:** licence with the right code | Law. B up to 3 500 kg, C1 up to 16 000 kg, C above that |
| **Driver:** professional authorisation P | Law. Regulation 127. The driver must be 25 or older (regulation 129) |
| **Driver:** medical certificate | Law asks for one not older than 2 months when applying for the authorisation (regulation 128). A new one every 12 months is a BES rule |
| **Driver:** police certificate | Law asks for it when applying for the authorisation. The 6-month limit, and a new one every 2 years, are BES rules |
| **Driver:** ID | BES rule |
| **Owner:** ID, police certificate | The Roads Authority asks for these for a permit. BES asks for them again |
| **Owner:** company registration, bank letter | BES rules |
| **Owner:** tax and Social Security good standing | Optional. BES should decide |

"Regulation" means the Road Traffic and Transport Regulations, 2001.

Sources: [Road Traffic and Transport Regulations 2001](http://www.lac.org.na/laws/annoREG/Road%20Traffic%20and%20Transport%20Act%2022%20of%201999-Regulations%202001-053.pdf), [Road Transportation Regulations 2022](http://www.lac.org.na/laws/annoREG/Road%20Transportation%20Act%2074%20of%201977-Regulations%202022-112.pdf), [Roads Authority permits](https://ra.org.na/permits), [Roads Authority licences](https://ra.org.na/natis-licence).

## Looking after the documents

- On the real server, files are kept in `docs` inside the data folder, outside the website. Only the office and the owner who sent them can open them. Each time the office opens one, it is written in the log.
- Files must be a JPG, PNG or PDF of at most 3 MB. Replaced files are removed. An application that was not approved is removed after 90 days, an unfinished one after 60 days.
- **The daily database backup does not include these files.** Copy the `docs` folder too, and keep both copies encrypted.
- Never take filled-in forms or IDs over WhatsApp. Lock paper forms away.

## Changing the list or the forms

The list is `PAPERS` in `web/core/registry.js`. The website, the office and the paper forms all use it. After a change, run `npm run demo` and `node tools/forms.cjs http://localhost:8080` to make new PDFs.

An owner also accepts the bus owner agreement, and each driver signs the driver consent. See [documents.md](documents.md).
