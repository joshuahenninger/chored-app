import { expect, test } from 'vitest';
import { firstTurn, nextTurn } from '../group/schedule.ts';
import type { Schedule } from '../shared/api.ts';

const DENVER = 'America/Denver';
const daily = (at: string, due: string | null = null): Schedule => ({ is: 'week', days: [0, 1, 2, 3, 4, 5, 6], every: 1, from: '2026-01-01', at, due });

/** The next few turns after a moment. */
function turns(schedule: Schedule, after: string, count: number, zone = DENVER): string[] {
	const found: string[] = [];
	let at = Date.parse(after);
	for (let i = 0; i < count; i++) {
		at = nextTurn(schedule, at, zone).at;
		found.push(new Date(at).toISOString().slice(0, 16));
	}
	return found;
}

test('seven in the morning stays seven when the clocks go forward and back', () => {
	expect(turns(daily('07:00'), '2027-03-12T20:00:00Z', 3)).toEqual(['2027-03-13T14:00', '2027-03-14T13:00', '2027-03-15T13:00']);
	expect(turns(daily('07:00'), '2026-10-30T20:00:00Z', 3)).toEqual(['2026-10-31T13:00', '2026-11-01T14:00', '2026-11-02T14:00']);
});

test('a time that the clocks skip comes an hour later, once', () => {
	expect(turns(daily('02:30'), '2027-03-13T20:00:00Z', 2)).toEqual(['2027-03-14T09:30', '2027-03-15T08:30']);
});

test('a time that the clocks repeat comes the first time only', () => {
	expect(turns(daily('01:30'), '2026-10-31T20:00:00Z', 2)).toEqual(['2026-11-01T07:30', '2026-11-02T08:30']);
});

test('days are the days of the group, not of UTC', () => {
	const fridays: Schedule = { is: 'week', days: [5], every: 1, from: '2026-12-24', at: '20:00', due: null };
	expect(turns(fridays, '2026-12-24T12:00:00Z', 2)).toEqual(['2026-12-26T03:00', '2027-01-02T03:00']);
	expect(turns(fridays, '2026-12-24T12:00:00Z', 1, 'Pacific/Auckland')).toEqual(['2026-12-25T07:00']);
});

test('every other week counts from the week it started', () => {
	const recycling: Schedule = { is: 'week', days: [1, 4], every: 2, from: '2026-12-24', at: '07:00', due: null };
	expect(turns(recycling, '2026-12-24T12:00:00Z', 4)).toEqual(['2026-12-24T14:00', '2027-01-04T14:00', '2027-01-07T14:00', '2027-01-18T14:00']);
});

test('the 31st is the last day of a shorter month', () => {
	const rent: Schedule = { is: 'month', day: 31, at: '07:00', due: null };
	expect(turns(rent, '2027-01-01T12:00:00Z', 4)).toEqual(['2027-01-31T14:00', '2027-02-28T14:00', '2027-03-31T13:00', '2027-04-30T13:00']);
});

test('a new schedule starts today unless today is already overdue', () => {
	const noon = Date.parse('2026-12-24T19:00:00Z');
	const first = (schedule: Schedule) => new Date(firstTurn(schedule, noon, DENVER).at).toISOString().slice(0, 16);
	expect(first(daily('07:00'))).toBe('2026-12-24T14:00');
	expect(first(daily('07:00', '20:00'))).toBe('2026-12-24T14:00');
	expect(first(daily('07:00', '09:00'))).toBe('2026-12-25T14:00');
	expect(first(daily('18:00'))).toBe('2026-12-25T01:00');
});

test('a due time is on the same day', () => {
	expect(nextTurn(daily('07:00', '20:00'), Date.parse('2026-12-24T19:00:00Z'), DENVER)).toEqual({ at: Date.parse('2026-12-25T14:00:00Z'), due: Date.parse('2026-12-26T03:00:00Z') });
});
