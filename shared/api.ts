/** What the page sends the installer. The group's leader key itself never leaves the page. */
export interface InstallRequest {
	leaderKeyHash: string;
}

export type InstallProblem =
	/** The leader approved no account, or more than one. */
	| { is: 'accounts'; found: number }
	/** Cloudflare refused a step, in its own words. */
	| { is: 'refused'; message: string };

export type InstallAnswer = { url: string } | { problem: InstallProblem };

export type Role = 'leader' | 'member';

export interface Person {
	id: string;
	name: string;
	/** Four digits that pick the parts of a drawn face. */
	face: string;
	role: Role;
	hasPin: boolean;
}

export interface Device {
	id: string;
	/** Nobody, for a shared device. */
	person: string | null;
	/** What it is, such as "iPad". */
	about: string;
	added: string;
	seen: string;
	isThis: boolean;
}

export type TaskState =
	/** Waiting for a leader to set its reward. */
	| { is: 'suggested'; by: string }
	| { is: 'open' }
	/** `sentBack` is a leader's note when they sent it back. It is empty when they said nothing. */
	| { is: 'claimed'; by: string; until: string | null; sentBack: string | null }
	/** Waiting for a leader to check it. */
	| { is: 'done'; by: string };

export interface Task {
	id: string;
	title: string;
	note: string | null;
	reward: number;
	/** Whether a leader checks it before it pays. */
	checked: boolean;
	due: string | null;
	/** How long someone has after claiming it. */
	minutes: number | null;
	/** The only person who may claim it. */
	reserved: string | null;
	state: TaskState;
}

/** What a new task starts with. */
export interface Settings {
	checked: boolean;
	reward: number;
}

export interface GroupSettings extends Settings {
	/** Decides when a day starts and when repeating tasks show up, such as "America/Denver". */
	timeZone: string;
}

/** Times look like "07:00". `at` is when the task shows up, and `due` is later that day. */
export type Schedule =
	/** On some days of the week, where Sunday is 0. `every` counts weeks from the one with `from` in it. */
	| { is: 'week'; days: number[]; every: number; from: string; at: string; due: string | null }
	/** On a day of the month, or on the last one of a month that is too short. */
	| { is: 'month'; day: number; at: string; due: string | null };

/** A task as it was last set up, for filling in the next one. */
export type RememberedTask = Pick<Task, 'title' | 'note' | 'reward' | 'checked' | 'minutes' | 'reserved'>;

/** A task that repeats. */
export interface Template extends RememberedTask {
	id: string;
	schedule: Schedule;
	/** Whether a new task replaces one that nobody claimed, or adds to it. */
	missed: 'replace' | 'add';
	next: string;
}

/** A task that someone was paid for, or that nobody did in time. */
export interface HistoryEntry {
	id: number;
	/** When it was finished, or taken off the board. */
	at: string;
	title: string;
	isMissed: boolean;
	/** Who did it. For a missed one, whom it was for, if anyone. */
	person: string | null;
	/** The leader who checked it, if someone else did. */
	approvedBy: string | null;
	earned: number;
}

/** What only a leader sees. */
export interface LeaderView {
	devices: Device[];
	settings: GroupSettings;
	/** How each task name was last set up, newest first. */
	remembered: RememberedTask[];
	/** The tasks that repeat, soonest first. */
	templates: Template[];
	/** Each person's coins, by their id. */
	coins: Record<string, number>;
}

export interface PersonView {
	is: 'person';
	you: Person;
	isShared: boolean;
	people: Person[];
	tasks: Task[];
	coins: number;
	lead?: LeaderView;
}

/** Goes up when the page starts to need something that older group Workers don't do. */
export const ABILITY = 4;

/** What a group shows whoever is asking. A later view has a higher `version`. */
export type GroupView = { ability: number; version: number } & (
	/** Someone who just set the group up, and still has to say who they are. */
	| { is: 'setup'; leaders: Person[] }
	/** A shared device that nobody has tapped into. */
	| { is: 'faces'; people: Person[] }
	| PersonView
);

export interface InviteView {
	/** Nobody, for an invite that connects a shared device. */
	person: Person | null;
}

export type GroupProblem =
	/** The group doesn't know this device, or no longer does. */
	| { is: 'key' }
	| { is: 'notAllowed' }
	| { is: 'input' }
	| { is: 'route' }
	| { is: 'wrongPin' }
	/** Too many wrong PINs. */
	| { is: 'pinWait'; until: string }
	/** Leaders need a PIN on a shared device, and this one has none. */
	| { is: 'needsPin' }
	| { is: 'lastLeader' }
	/** Someone else has the task. */
	| { is: 'taken'; by: string }
	/** The task isn't in a state that allows this anymore. */
	| { is: 'changed' };
