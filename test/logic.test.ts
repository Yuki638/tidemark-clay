import { describe, expect, it } from 'vitest';
import { makeClay, press, path, P, N, RMIN, ease, PRESETS } from '../src/clay';
import { CLASSES, slotsFor, toICS, fold, bookingRef } from '../src/booking';

describe('clay', () => {
  it('gets taller when you push in and squatter when you pull out', () => {
    const c = makeClay();
    const h0 = c.H;
    for (let i = 0; i < 60; i++) press(c, c.H * 0.5, 0.4, 1 / 60);
    expect(c.H).toBeGreaterThan(h0);
    const h1 = c.H;
    for (let i = 0; i < 60; i++) press(c, c.H * 0.5, 1.9, 1 / 60);
    expect(c.H).toBeLessThan(h1);
  });

  it('never goes thinner than the minimum radius', () => {
    const c = makeClay();
    for (let i = 0; i < 300; i++) press(c, c.H * 0.3, 0, 1 / 30);
    expect(Math.min(...c.r)).toBeGreaterThanOrEqual(RMIN - 1e-6);
  });

  it('writes a fixed number of path points with a closed top and bottom', () => {
    const c = makeClay();
    ease(c, PRESETS.vase, 1);
    const xy = new Float32Array(P * 2), s = new Float32Array(P), side = new Float32Array(P), pool = new Float32Array(P), ring = new Float32Array(P);
    expect(path(c, xy, s, side, pool, ring)).toBe(P);
    expect(xy[0]).toBe(0); // starts on the axis
    expect(xy[(P - 1) * 2]).toBe(0); // ends on the axis
    const tops = Array.from({ length: P }, (_, k) => xy[k * 2 + 1]);
    expect(Math.max(...tops)).toBeGreaterThan(c.H); // the rounded rim sits above the wall
    expect(side[2]).toBe(1);
    expect(side[2 + N]).toBe(0.5);
  });
});

describe('booking', () => {
  const today = new Date(2026, 11, 10);

  it('only offers future slots on the class days', () => {
    for (const c of CLASSES) {
      const slots = slotsFor(c, today);
      expect(slots.length).toBeGreaterThan(0);
      for (const s of slots) {
        const [y, m, d] = s.date.split('-').map(Number);
        const day = new Date(y, m - 1, d);
        expect(day > today).toBe(true);
        expect(c.days).toContain(day.getDay());
        expect(s.left).toBeGreaterThanOrEqual(0);
        expect(s.left).toBeLessThanOrEqual(c.seats);
      }
    }
  });

  it('is deterministic and has some full slots', () => {
    const a = slotsFor(CLASSES[0], today), b = slotsFor(CLASSES[0], today);
    expect(a).toEqual(b);
    expect(a.some((s) => s.left === 0)).toBe(true);
  });

  it('writes a valid calendar file', () => {
    const cls = CLASSES[0];
    const slot = slotsFor(cls, today).find((s) => s.left > 0)!;
    const ics = toICS({ ref: bookingRef('x'), cls, slot, guests: 2, name: 'Sam; Lee, Jr', email: 'sam@example.com' }, new Date(Date.UTC(2026, 11, 10, 9, 0, 0)));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('DTSTAMP:20261210T090000Z');
    expect(ics).toMatch(/DTSTART:\d{8}T\d{6}\r\n/);
    expect(ics.replace(/\r\n /g, '')).toContain('Sam\\; Lee\\, Jr');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.split('\r\n').every((l) => !l.includes('\n'))).toBe(true);
  });

  it('makes booking references from the safe alphabet only', () => {
    for (let i = 0; i < 500; i++) expect(bookingRef(`seed-${i}`)).toMatch(/^TDM-[A-HJ-NP-Z2-9]{5}$/);
  });

  it('folds long lines without breaking characters', () => {
    const f = fold('DESCRIPTION:' + 'é'.repeat(80));
    const unfolded = f.replace(/\r\n /g, '');
    expect(unfolded).toBe('DESCRIPTION:' + 'é'.repeat(80));
  });
});
