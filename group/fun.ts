import type { Extras, FunView, Goal } from '../shared/api.ts';
import type { Coins } from './coins.ts';
import type { History } from './history.ts';
import type { GoalDetails } from './input.ts';
import type { PersonRow, Records } from './records.ts';
import { dayOf, momentOn, weekStart } from './schedule.ts';

type GoalRow = {
	id: string;
	title: string;
	icon: string | null;
	amount: number;
	/** What everyone earned since it was set. */
	earned: number;
	reached: number | null;
	/** When a leader cleared it, or set another one after it was reached. */
	ended: number | null;
	added: number;
};

const TABLES = `
	CREATE TABLE IF NOT EXISTS goals (
		id TEXT PRIMARY KEY, title TEXT NOT NULL, icon TEXT, amount INTEGER NOT NULL, earned INTEGER NOT NULL, reached INTEGER, ended INTEGER, added INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS days (person TEXT NOT NULL, day INTEGER NOT NULL, tasks INTEGER NOT NULL, PRIMARY KEY (person, day)) WITHOUT ROWID;
`;

/** A streak survives one missed day, and then needs this many days before it can survive another. */
const DAYS_BETWEEN_MISSES = 7;
/** Tasks turn golden between nine and five. */
const [EARLIEST, LATEST] = [9 * 60, 17 * 60];

/** The extras: the currency, the goal, streaks, the leaderboard, and when a task turns golden. */
export class Fun {
	private readonly sql: SqlStorage;
	private readonly records: Records;
	private readonly history: History;
	private readonly coins: Coins;
	private readonly zone: () => string;

	constructor(sql: SqlStorage, records: Records, history: History, coins: Coins, zone: () => string) {
		this.sql = sql;
		this.records = records;
		this.history = history;
		this.coins = coins;
		this.zone = zone;
		sql.exec(TABLES);
	}

	view({ id }: PersonRow): FunView {
		const { currency, celebrates, hasStreaks, hasLeaderboard } = this.extras();
		return {
			currency,
			celebrates,
			streak: hasStreaks ? this.streak(id) : null,
			goal: this.goal(),
			leaderboard: hasLeaderboard ? this.leaderboard() : null,
		};
	}

	extras(): Extras {
		const saved = this.records.fact('extras');
		if (saved) return JSON.parse(saved);
		return { currency: { name: 'coins', icon: null }, celebrates: true, hasGolden: true, hasStreaks: true, hasLeaderboard: false };
	}

	saveExtras(extras: Extras, by: string): void {
		this.records.setFact('extras', JSON.stringify(extras));
		this.history.add({ what: 'extras changed', by, details: extras });
	}

	/** Counts a finished task toward its day. */
	addDay(person: string, at: number): void {
		this.sql.exec('INSERT INTO days VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET tasks = tasks + 1', person, dayOf(at, this.zone()));
	}

	/** Takes back a task that turned out not to be finished. */
	dropDay(person: string, at: number): void {
		this.sql.exec('UPDATE days SET tasks = tasks - 1 WHERE person = ? AND day = ? AND tasks > 0', person, dayOf(at, this.zone()));
	}

	/** How many days in a row a person finished something. Today only adds to it. */
	private streak(person: string): number {
		const today = dayOf(Date.now(), this.zone());
		let expected = today;
		let lastMiss: number | undefined;
		let streak = 0;
		for (const { day } of this.sql.exec<{ day: number }>('SELECT day FROM days WHERE person = ? AND day <= ? AND tasks > 0 ORDER BY day DESC', person, today)) {
			// Today isn't over, so it can't be missed yet.
			if (expected === today && day < today) expected = today - 1;
			if (day === expected - 1 && (lastMiss === undefined || lastMiss - expected >= DAYS_BETWEEN_MISSES)) lastMiss = expected;
			else if (day !== expected) break;
			streak++;
			expected = day - 1;
		}
		return streak;
	}

	/** What each person earned from tasks this week, most first. */
	private leaderboard(): FunView['leaderboard'] {
		const earned = this.coins.earnedSince(weekStart(Date.now(), this.zone()));
		return this.records
			.people()
			.map(({ id }) => ({ person: id, earned: earned.get(id) ?? 0 }))
			.sort((a, b) => b.earned - a.earned);
	}

	private goalRow(): GoalRow | undefined {
		return this.sql.exec<GoalRow>('SELECT * FROM goals WHERE ended IS NULL').toArray()[0];
	}

	private goal(): Goal | null {
		const goal = this.goalRow();
		return goal ? { title: goal.title, icon: goal.icon, amount: goal.amount, earned: Math.min(goal.earned, goal.amount), isReached: goal.reached !== null } : null;
	}

	/** Changes the goal, or starts a new one when there is none or it was reached. */
	setGoal(details: GoalDetails, by: string): void {
		const { title, icon, amount } = details;
		const current = this.goalRow();
		if (current && current.reached === null) {
			this.sql.exec('UPDATE goals SET title = ?, icon = ?, amount = ? WHERE id = ?', title, icon, amount, current.id);
			this.history.add({ what: 'goal edited', by, about: current.id, details: { ...details, before: { title: current.title, amount: current.amount } } });
			return this.addToGoal(0, by);
		}
		if (current) this.endGoal(by);
		const id = crypto.randomUUID();
		this.sql.exec('INSERT INTO goals VALUES (?, ?, ?, ?, 0, NULL, NULL, ?)', id, title, icon, amount, Date.now());
		this.history.add({ what: 'goal set', by, about: id, details });
	}

	endGoal(by: string): void {
		const goal = this.goalRow();
		if (!goal) return;
		this.sql.exec('UPDATE goals SET ended = ? WHERE id = ?', Date.now(), goal.id);
		this.history.add({ what: 'goal ended', by, about: goal.id, details: { title: goal.title, icon: goal.icon, amount: goal.amount, earned: goal.earned, wasReached: goal.reached !== null } });
	}

	/** Counts what someone earned toward the goal. `by` is whoever made it count. */
	addToGoal(earned: number, by: string): void {
		const goal = this.goalRow();
		if (!goal || goal.reached !== null) return;
		const isReached = goal.earned + earned >= goal.amount;
		this.sql.exec('UPDATE goals SET earned = earned + ?, reached = ? WHERE id = ?', earned, isReached ? Date.now() : null, goal.id);
		if (isReached) this.history.add({ what: 'goal reached', by, about: goal.id, details: { title: goal.title, icon: goal.icon, amount: goal.amount } });
	}

	/** Whether it is time for a task to turn golden. That comes once a day, at a time nobody can guess. */
	isGoldenTime(): boolean {
		const { hasGolden } = this.extras();
		const planned = Number(this.records.fact('goldenAt') ?? 0);
		const now = Date.now();
		if (planned > now) return false;
		const today = dayOf(now, this.zone());
		const minute = EARLIEST + Math.floor(Math.random() * (LATEST - EARLIEST));
		const isNew = planned === 0;
		const inTime = momentOn(today, minute, this.zone());
		this.records.setFact('goldenAt', String(isNew && inTime > now ? inTime : momentOn(today + 1, minute, this.zone())));
		return hasGolden && !isNew;
	}

	/** When a task may turn golden next. */
	nextGolden(): number | null {
		return this.extras().hasGolden ? Number(this.records.fact('goldenAt') ?? 0) || null : null;
	}
}
