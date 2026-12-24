import type { Schedule } from '../shared/api.ts';

// Works out when a repeating task shows up. Days and times are the group's own, so 7:00 stays 7:00
// when the clocks change. These are pure.

const DAY = 86_400_000;
/** Longer than any schedule goes without a turn. */
const HORIZON = 63;

const formats = new Map<string, Intl.DateTimeFormat>();

export function isTimeZone(zone: string): boolean {
	try {
		new Intl.DateTimeFormat('en', { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}

/** What a clock in the zone shows at a moment, written as if it were UTC. */
function wallClock(at: number, zone: string): number {
	let format = formats.get(zone);
	if (!format) {
		format = new Intl.DateTimeFormat('en-US', {
			timeZone: zone,
			hourCycle: 'h23',
			year: 'numeric',
			month: 'numeric',
			day: 'numeric',
			hour: 'numeric',
			minute: 'numeric',
			second: 'numeric',
		});
		formats.set(zone, format);
	}
	const parts = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
	return Date.UTC(parts.year ?? 0, (parts.month ?? 1) - 1, parts.day, parts.hour, parts.minute, parts.second);
}

/**
 * The moment a clock in the zone shows a time. When the clocks go back and show it twice, it is the first.
 * When they skip it, it is as much later as they skipped.
 */
function momentOf(wall: number, zone: string): number {
	const offsetAt = (at: number) => wallClock(at, zone) - at;
	const before = offsetAt(wall - DAY);
	const after = offsetAt(wall + DAY);
	const matches = [wall - before, wall - after].filter((at) => wallClock(at, zone) === wall);
	return matches.length > 0 ? Math.min(...matches) : wall - before;
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

const weekOf = (day: number) => Math.floor((day / DAY - new Date(day).getUTCDay()) / 7);

/** The number of a group's day, counting from 1970. */
export const dayOf = (at: number, zone: string) => Math.floor(wallClock(at, zone) / DAY);

/** The moment of a time on one of a group's days, in minutes after midnight. */
export const momentOn = (day: number, minutes: number, zone: string) => momentOf(day * DAY + minutes * 60_000, zone);

/** When the week began, on Sunday at midnight. */
export function weekStart(now: number, zone: string): number {
	const today = Math.floor(wallClock(now, zone) / DAY) * DAY;
	return momentOf(today - new Date(today).getUTCDay() * DAY, zone);
}

/** Whether a day, given as its midnight in UTC, is one of the schedule's. */
function hasTurn(schedule: Schedule, day: number): boolean {
	const date = new Date(day);
	if (schedule.is === 'month') {
		const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
		return date.getUTCDate() === Math.min(schedule.day, last);
	}
	return schedule.days.includes(date.getUTCDay()) && (weekOf(day) - weekOf(Date.parse(schedule.from))) % schedule.every === 0;
}

export interface Turn {
	at: number;
	due: number | null;
}

/** The first turn after a moment. */
export function nextTurn(schedule: Schedule, after: number, zone: string): Turn {
	const today = Math.floor(wallClock(after, zone) / DAY) * DAY;
	for (let day = today; day <= today + HORIZON * DAY; day += DAY) {
		if (!hasTurn(schedule, day)) continue;
		const at = momentOf(day + minutesOf(schedule.at) * 60_000, zone);
		if (at > after) return { at, due: schedule.due ? momentOf(day + minutesOf(schedule.due) * 60_000, zone) : null };
	}
	throw new Error('A schedule has no next turn.');
}

/** The first turn of a new schedule. It is today's, even if its time has passed, unless it would already be overdue. */
export function firstTurn(schedule: Schedule, now: number, zone: string): Turn {
	const midnight = momentOf(Math.floor(wallClock(now, zone) / DAY) * DAY, zone);
	const turn = nextTurn(schedule, midnight - 1, zone);
	return turn.due !== null && turn.due <= now ? nextTurn(schedule, now, zone) : turn;
}
