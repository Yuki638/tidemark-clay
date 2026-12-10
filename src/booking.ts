// Sample classes and open slots. There is no backend: every slot is made up
// from the date, so the calendar is always in the future and always the same.

export type ClassType = {
  id: string;
  name: string;
  blurb: string;
  minutes: number;
  seats: number;
  price: number; // sample price, GBP
  per: string;
  days: number[]; // 0 = Sunday
  times: string[]; // "HH:MM"
};

export const CLASSES: ClassType[] = [
  { id: 'first-throw', name: 'First Throw', blurb: 'Two hours on the wheel for complete beginners. Centre, open, pull a wall, keep your best pot.', minutes: 120, seats: 6, price: 45, per: 'person', days: [4, 6, 0], times: ['10:00', '14:00'] },
  { id: 'foundations', name: 'Wheel Foundations', blurb: 'Four Tuesday evenings: cylinders, bowls, trimming a foot and glazing. Starts on the date you pick.', minutes: 150, seats: 8, price: 220, per: 'course', days: [2], times: ['18:30'] },
  { id: 'glaze-lab', name: 'Glaze Lab', blurb: 'Mix, dip and test celadon, tenmoku, shino and jun on your own tiles. Fired and posted to you.', minutes: 180, seats: 8, price: 60, per: 'person', days: [6], times: ['11:00'] },
  { id: 'pair-throw', name: 'Pair Throw', blurb: 'One wheel, two people, a bottle of something. Make a pair of cups for each other.', minutes: 150, seats: 4, price: 85, per: 'pair', days: [5], times: ['19:00'] },
];

export type Slot = { date: string; time: string; left: number; seats: number };

/** Small deterministic hash, so a slot's seats never change between visits. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Open slots for a class from tomorrow, for `days` days. */
export function slotsFor(c: ClassType, today: Date, days = 63): Slot[] {
  const out: Slot[] = [];
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  for (let n = 0; n < days; n++, d.setDate(d.getDate() + 1)) {
    if (!c.days.includes(d.getDay())) continue;
    for (const time of c.times) {
      const h = hash(`${c.id}|${iso(d)}|${time}`);
      // Sooner dates are busier; about one slot in six is full.
      const busy = n < 10 ? 0.55 : 0.3;
      const left = h % 6 === 0 ? 0 : Math.max(1, Math.round(c.seats * (1 - busy) * ((h >>> 8) % 100) / 100) + 1);
      out.push({ date: iso(d), time, left: Math.min(left, c.seats), seats: c.seats });
    }
  }
  return out;
}

export function bookingRef(seed: string): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let h = hash(seed), s = '';
  for (let i = 0; i < 5; i++) {
    s += abc[h % abc.length];
    h = (Math.floor(h / abc.length) ^ hash(s)) >>> 0;
  }
  return `TDM-${s}`;
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Fold content lines at 75 octets (RFC 5545 3.1). */
export function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let cur = '', len = 0, limit = 75;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > limit) {
      parts.push(cur);
      cur = '';
      len = 0;
      limit = 74; // continuation lines start with a space
    }
    cur += ch;
    len += n;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const local = (date: string, time: string, addMin = 0) => {
  const [y, m, dd] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const d = new Date(y, m - 1, dd, hh, mm + addMin);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
};

export type Booking = { ref: string; cls: ClassType; slot: Slot; guests: number; name: string; email: string };

/** A calendar file for the booking. Times are floating local times. */
export function toICS(b: Booking, now = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Yuki Works//Tidemark concept//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${b.ref.toLowerCase()}@tidemark-clay.example`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${local(b.slot.date, b.slot.time)}`,
    `DTEND:${local(b.slot.date, b.slot.time, b.cls.minutes)}`,
    `SUMMARY:${esc(`${b.cls.name} at Tidemark Clay Studio (sample booking)`)}`,
    `LOCATION:${esc('Tidemark Clay Studio, The Old Boathouse, Saltmere (fictional)')}`,
    `DESCRIPTION:${esc(`Booking ${b.ref} for ${b.guests} ${b.guests === 1 ? 'guest' : 'guests'}, ${b.name}.\nTidemark is a fictional studio in a Yuki Works concept: this class does not exist and nothing was booked.\nhttps://yuki638.github.io/yuki-works/`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}
