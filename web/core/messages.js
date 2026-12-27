// How messages leave BES: by hand from the office's own WhatsApp, by itself through the WhatsApp Business Platform, or by SMS. See docs/messages.md.
//   queued    waiting        sent     WhatsApp or the SMS company took it (got: delivered or read)
//   opened    a person opened it in WhatsApp to send it by hand
//   failed    could not be sent by itself: send it by hand or phone
//   replaced  a newer message says it better    old  too late to be useful    skipped  the office decided not to send it
const HOUR = 60;
export const LIFE = { held: 1 * HOUR, short: 1 * HOUR, nag: 3 * HOUR, full: 3 * HOUR, boarding: 3 * HOUR, onway: 3 * HOUR, seat: 6 * HOUR, family: 4 * HOUR, alarm: 2 * HOUR, safety: 12 * HOUR }; // minutes a message stays true. All others: 3 days
export const lifeOf = (kind) => (LIFE[kind] || 72 * HOUR) * 60e3;
export const waiting = (m) => m.status === 'queued' || m.status === 'failed';
export const urgent = (m) => ({ safety: 2, alarm: 1 }[m.kind] || 0);
export const byNeed = (a, b) => urgent(b) - urgent(a) || a.t - b.t;
export const secret = (m) => /PIN: \d{6}/.test(m.body); // a PIN never goes on WhatsApp: Meta does not allow it in these messages, and the office must not read it
export const waLink = (phone, text) => `https://wa.me/${String(phone).replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

// WhatsApp lets a business start a conversation only with a text that Meta approved before. The words around {{1}} say what the message is about.
const FOOT = 'Call BES with questions. Write STOP to end these messages.';
const T = (name, before, after, example) => ({ name, text: `${before} {{1}} ${after}`.replace(' \n', '\n').replace('\n ', '\n'), example, foot: FOOT });
export const TEMPLATES = {
  ticket: T('bes_ticket', 'BES bus ticket update.', '\nYou get this because you booked a seat with this number.', 'Paid. Ticket K7M2QX, seat 4, Windhoek to Oshakati, Okalongo Liner (N 1201 SH).'),
  money: T('bes_payment', 'BES payment update.', '\nYou get this because of a payment for a BES bus trip.', 'We received N$400.00 for K7M2QX. N$50.00 is still needed.'),
  family: T('bes_family', 'BES trip update for family.', '\nYou get this because the passenger gave us your number for this trip.', 'Selma\'s bus left Windhoek at 08:10. Expected in Oshakati at 16:20.'),
  staff: T('bes_owner', 'BES update for bus owners and drivers.', '\nYou get this because you are registered with BES.', 'The roadworthy certificate of N 1201 SH ends on 4 March. Please send the new one.'),
  alarm: T('bes_alarm', 'BES safety check, please read now.', '\nYou get this because your number is saved for safety alarms.', 'Okalongo Liner (N 1201 SH) reported a strong jolt at 14:05. Call the driver now: 081 234 5678.'),
  parcel: T('bes_parcel', 'BES parcel update.', '\nYou get this because your number is on this parcel.', 'The driver has parcel P7M2QX. Expected in Rundu at 17:00.'),
};
const TOPIC = { held: 'money', short: 'money', late: 'money', refund: 'money', payout: 'money', family: 'family', safety: 'family', alarm: 'alarm', full: 'staff', nag: 'staff', papers: 'staff', apply: 'staff', parcel: 'parcel' };
export const templateFor = (m) => TEMPLATES[TOPIC[m.kind] || 'ticket'];
export const valueOf = (m) => m.body.replace(/^BES(?: SAFETY CHECK| SAFETY)?: /, '').replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase()).slice(0, 800); // one line: the template gives the shape
