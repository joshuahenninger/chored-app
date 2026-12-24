import type { GroupSettings, Role, Schedule, Settings, Template } from '../shared/api.ts';
import { Refusal } from './refusal.ts';
import { isTimeZone } from './schedule.ts';

// Reads what a request sent. Anything that isn't right is refused here, so the rules never see it.

export type Input = Record<string, unknown>;

function read(input: Input, field: string, isRight: RegExp): string {
	const value = input[field];
	if (typeof value !== 'string' || !isRight.test(value.trim())) throw new Refusal({ is: 'input' });
	return value.trim();
}

function readWhole(input: Input, field: string, most: number): number {
	const value = input[field];
	if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > most) throw new Refusal({ is: 'input' });
	return value;
}

function readYesNo(input: Input, field: string): boolean {
	const value = input[field];
	if (typeof value !== 'boolean') throw new Refusal({ is: 'input' });
	return value;
}

/** Reads a field that may be null. */
export function orNull<Value>(input: Input, field: string, readValue: () => Value): Value | null {
	return input[field] === null ? null : readValue();
}

export const readName = (input: Input) => read(input, 'name', /^.{1,30}$/u);
export const readFace = (input: Input) => read(input, 'face', /^\d{4}$/);
export const readRole = (input: Input) => read(input, 'role', /^(leader|member)$/) as Role;
export const readPin = (input: Input) => read(input, 'pin', /^\d{4}$/);
export const readAbout = (input: Input) => read(input, 'about', /^.{1,60}$/u);
export const readId = (input: Input, field: string) => read(input, field, /^[\w-]{1,64}$/);
export const readTitle = (input: Input) => read(input, 'title', /^.{1,80}$/u);
export const readNote = (input: Input) => orNull(input, 'note', () => read(input, 'note', /^[^]{1,500}$/u));
const readRules = (input: Input): Settings => ({ checked: readYesNo(input, 'checked'), reward: readWhole(input, 'reward', MOST_COINS) });

export const readSettings = (input: Input): GroupSettings => ({ ...readRules(input), timeZone: readTimeZone(input) });

const MOST_COINS = 100_000;
const WEEK_OF_MINUTES = 7 * 24 * 60;

function readTime(input: Input, field: string): number {
	const time = Date.parse(read(input, field, /^\d{4}-\d\d-\d\dT[\d:.]+Z$/));
	if (Number.isNaN(time)) throw new Refusal({ is: 'input' });
	return time;
}

export interface TaskDetails extends Settings {
	title: string;
	note: string | null;
	due: number | null;
	minutes: number | null;
	reserved: string | null;
}

export function readTask(input: Input): TaskDetails {
	return {
		title: readTitle(input),
		note: readNote(input),
		...readRules(input),
		due: orNull(input, 'due', () => readTime(input, 'due')),
		minutes: orNull(input, 'minutes', () => readWhole(input, 'minutes', WEEK_OF_MINUTES)),
		reserved: orNull(input, 'reserved', () => readId(input, 'reserved')),
	};
}

export function readTimeZone(input: Input): string {
	const zone = read(input, 'timeZone', /^[\w+\-/]{1,64}$/);
	if (!isTimeZone(zone)) throw new Refusal({ is: 'input' });
	return zone;
}

const readClock = (input: Input, field: string) => read(input, field, /^([01]\d|2[0-3]):[0-5]\d$/);

function readSchedule(input: Input): Schedule {
	const given = input.schedule;
	if (typeof given !== 'object' || !given) throw new Refusal({ is: 'input' });
	const schedule = given as Input;
	const at = readClock(schedule, 'at');
	const due = orNull(schedule, 'due', () => readClock(schedule, 'due'));
	if (due !== null && due <= at) throw new Refusal({ is: 'input' });
	if (read(schedule, 'is', /^(week|month)$/) === 'month') {
		const day = readWhole(schedule, 'day', 31);
		if (day < 1) throw new Refusal({ is: 'input' });
		return { is: 'month', day, at, due };
	}
	const every = readWhole(schedule, 'every', 4);
	const from = read(schedule, 'from', /^\d{4}-\d\d-\d\d$/);
	const days = schedule.days;
	const areDays = Array.isArray(days) && days.length > 0 && days.every((day) => [0, 1, 2, 3, 4, 5, 6].includes(day));
	if (every < 1 || !areDays || Number.isNaN(Date.parse(from))) throw new Refusal({ is: 'input' });
	return { is: 'week', days: [...new Set<number>(days)].sort(), every, from, at, due };
}

export type TemplateDetails = Omit<Template, 'id' | 'next'>;

export function readTemplate(input: Input): TemplateDetails {
	const { due: _, ...details } = readTask({ ...input, due: null });
	return { ...details, schedule: readSchedule(input), missed: read(input, 'missed', /^(replace|add)$/) as Template['missed'] };
}
