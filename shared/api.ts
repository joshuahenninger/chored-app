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

/** What only a leader sees. */
export interface LeaderView {
	devices: Device[];
	settings: Settings;
	/** The latest reward for each task name, newest first. */
	recent: { title: string; reward: number }[];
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
export const ABILITY = 3;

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
