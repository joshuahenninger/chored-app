import { firstEmoji } from '../shared/emoji.ts';
import type { Extras, Goal, GroupSettings, Rest, Role, Schedule, Settings, StoreItem, Teamwork, Template } from '../shared/api.ts';
import { isPhoto } from './pictures.ts';
import type { PushAddress } from './push.ts';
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

function readInside(input: Input, field: string): Input {
	const value = input[field];
	if (typeof value !== 'object' || !value) throw new Refusal({ is: 'input' });
	return value as Input;
}

/** Reads a field that may be null. */
export function orNull<Value>(input: Input, field: string, readValue: () => Value): Value | null {
	return input[field] === null ? null : readValue();
}

export const readName = (input: Input) => read(input, 'name', /^.{1,30}$/u);
const isPicture = (value: string) => isPhoto(value) || (value !== '' && firstEmoji(value) === value);

export function readFace(input: Input): string {
	const face = read(input, 'face', /^\d/);
	if (!isPicture(face.slice(1))) throw new Refusal({ is: 'input' });
	return face;
}
export const readRole = (input: Input) => read(input, 'role', /^(leader|member)$/) as Role;
export const readPin = (input: Input) => read(input, 'pin', /^\d{4}$/);
export const readAbout = (input: Input) => read(input, 'about', /^.{1,60}$/u);
export const readId = (input: Input, field: string) => read(input, field, /^[\w-]{1,64}$/);
/** Reads a list of at least one id. */
export function readIds(input: Input, field: string): string[] {
	const ids = input[field];
	if (!Array.isArray(ids) || ids.length === 0) throw new Refusal({ is: 'input' });
	return [...new Set(ids.map((id) => readId({ id }, 'id')))];
}

/** The services that browsers get their notifications from. A group sends nothing anywhere else. */
const PUSH_SERVICE = /^https:\/\/(fcm\.googleapis|([\w-]+\.)+(google|push\.apple|push\.services\.mozilla|notify\.windows))\.com\/\S{1,1000}$/;

export const readPushAddress = (input: Input): PushAddress => ({
	endpoint: read(input, 'endpoint', PUSH_SERVICE),
	p256dh: read(input, 'p256dh', /^[\w-]{87}$/),
	auth: read(input, 'auth', /^[\w-]{22}$/),
});

export const readTitle = (input: Input) => read(input, 'title', /^.{1,80}$/u);
export const readNote = (input: Input) => orNull(input, 'note', () => read(input, 'note', /^[^]{1,500}$/u));
const readIcon = (input: Input) =>
	orNull(input, 'icon', () => {
		const icon = read(input, 'icon', /./);
		if (!isPicture(icon)) throw new Refusal({ is: 'input' });
		return icon;
	});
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
	icon: string | null;
	note: string | null;
	golden: boolean;
	due: number | null;
	minutes: number | null;
	reserved: string | null;
	teamwork: Teamwork | null;
}

function readTeamwork(input: Input): Teamwork {
	const teamwork = readInside(input, 'teamwork');
	const how = read(teamwork, 'is', /^(each|split|chosen)$/) as Teamwork['is'];
	if (how !== 'split') return { is: how };
	const rest = readInside(teamwork, 'rest');
	const is = read(rest, 'is', /^(up|claimant|people|everyone|nobody)$/) as Rest['is'];
	return { is: 'split', rest: is === 'people' ? { is, people: readIds(rest, 'people') } : { is } };
}

export function readTask(input: Input): TaskDetails {
	return {
		title: readTitle(input),
		icon: readIcon(input),
		note: readNote(input),
		...readRules(input),
		golden: 'golden' in input && readYesNo(input, 'golden'),
		due: orNull(input, 'due', () => readTime(input, 'due')),
		minutes: orNull(input, 'minutes', () => readWhole(input, 'minutes', WEEK_OF_MINUTES)),
		reserved: orNull(input, 'reserved', () => readId(input, 'reserved')),
		teamwork: 'teamwork' in input ? orNull(input, 'teamwork', () => readTeamwork(input)) : null,
	};
}

/** Reads how many coins each person gets, by their id, if anyone said so. */
export function readShares(input: Input): Map<string, number> | undefined {
	if (!('shares' in input)) return undefined;
	const shares = readInside(input, 'shares');
	return new Map(Object.keys(shares).map((person) => [person, readWhole(shares, person, MOST_COINS * 2)]));
}

export type ItemDetails = Omit<StoreItem, 'id' | 'bought'>;

const readCount = (input: Input, field: string, least: number) =>
	orNull(input, field, () => {
		const count = readWhole(input, field, 1000);
		if (count < least) throw new Refusal({ is: 'input' });
		return count;
	});

export const readPrice = (input: Input) => readWhole(input, 'price', MOST_COINS);

export function readItem(input: Input): ItemDetails {
	return { title: readTitle(input), icon: readIcon(input), note: readNote(input), price: readPrice(input), stock: readCount(input, 'stock', 0), weekly: readCount(input, 'weekly', 1) };
}

export function readExtras(input: Input): Extras {
	const currency = readInside(input, 'currency');
	const [celebrates, hasGolden, hasStreaks, hasLeaderboard] = ['celebrates', 'hasGolden', 'hasStreaks', 'hasLeaderboard'].map((field) => readYesNo(input, field)) as [boolean, boolean, boolean, boolean];
	return { currency: { name: read(currency, 'name', /^.{1,20}$/u), icon: readIcon(currency) }, celebrates, hasGolden, hasStreaks, hasLeaderboard };
}

export type GoalDetails = Pick<Goal, 'title' | 'icon' | 'amount'>;

export function readGoal(input: Input): GoalDetails {
	const amount = readWhole(input, 'amount', 10_000_000);
	if (amount < 1) throw new Refusal({ is: 'input' });
	return { title: readTitle(input), icon: readIcon(input), amount };
}

/** Coins to give, or to take when it is below zero. */
export function readAmount(input: Input): number {
	const amount = input.amount;
	if (typeof amount !== 'number' || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MOST_COINS) throw new Refusal({ is: 'input' });
	return amount;
}

/** Reads bytes that were sent as base64. */
export function readData(input: Input): Uint8Array {
	try {
		return Uint8Array.from(atob(read(input, 'data', /^[\w+/=]{1,200000}$/)), (character) => character.charCodeAt(0));
	} catch {
		throw new Refusal({ is: 'input' });
	}
}

export function readTimeZone(input: Input): string {
	const zone = read(input, 'timeZone', /^[\w+\-/]{1,64}$/);
	if (!isTimeZone(zone)) throw new Refusal({ is: 'input' });
	return zone;
}

const readClock = (input: Input, field: string) => read(input, field, /^([01]\d|2[0-3]):[0-5]\d$/);

function readSchedule(input: Input): Schedule {
	const schedule = readInside(input, 'schedule');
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

export type TemplateDetails = Omit<Template, 'id' | 'next' | 'teamwork'> & Pick<TaskDetails, 'teamwork'>;

export function readTemplate(input: Input): TemplateDetails {
	const { due: _, golden: __, ...details } = readTask({ ...input, due: null });
	return { ...details, schedule: readSchedule(input), missed: read(input, 'missed', /^(replace|add)$/) as Template['missed'] };
}
