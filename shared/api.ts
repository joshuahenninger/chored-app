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
	/** A digit that picks the color, and then a picture. */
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

/** Whoever claimed a task, and then the people on their team, in the order they were added. A group from before teamwork doesn't list any. */
interface Doers {
	by: string;
	helpers?: string[];
}

export type TaskState =
	/** Waiting for a leader to set its reward. */
	| { is: 'suggested'; by: string }
	| { is: 'open' }
	/** `sentBack` is a leader's note when they sent it back. It is empty when they said nothing. */
	| ({ is: 'claimed'; until: string | null; sentBack: string | null } & Doers)
	/** Waiting for a leader to check it. */
	| ({ is: 'done' } & Doers);

/** How people who do a task together are paid. */
export type Teamwork =
	/** Everyone gets the whole reward. */
	| { is: 'each' }
	/** Everyone gets the same whole number of coins, and `rest` says what happens to the few that are left over. */
	| { is: 'split'; rest: Rest };

/** What a task may have saved. Nobody can pick `chosen`, and `teamworkOf` says what it counts as. */
export type SavedTeamwork = Teamwork | { is: 'chosen' };

/** Who gets the coins that a team can't split evenly. */
export type Rest =
	/** Everyone's share goes up to the next whole coin. */
	| { is: 'up' }
	/** Whoever claimed the task. */
	| { is: 'claimant' }
	/** Certain people. It passes over the ones who didn't help, and goes to whoever claimed the task when none of them did. */
	| { is: 'people'; people: string[] }
	/** Everyone gets all of it. */
	| { is: 'everyone' }
	| { is: 'nobody' };

export interface Task {
	id: string;
	title: string;
	/** A picture, which is an emoji or `pic:` and the id of a photo. */
	icon: string | null;
	note: string | null;
	reward: number;
	/** Whether it pays double. The reward is what it pays before that. */
	golden: boolean;
	/** Whether a leader checks it before it pays. */
	checked: boolean;
	due: string | null;
	/** How long someone has after claiming it. */
	minutes: number | null;
	/** The only person who may claim it. If it is for a team, they can still add anyone to it. */
	reserved: string | null;
	/** How a team is paid. Nothing, when only one person can do it. A group from before teamwork doesn't say. */
	teamwork?: SavedTeamwork | null;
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
export type RememberedTask = Pick<Task, 'title' | 'icon' | 'note' | 'reward' | 'checked' | 'minutes' | 'reserved' | 'teamwork'>;

/** A task that repeats. */
export interface Template extends RememberedTask {
	id: string;
	schedule: Schedule;
	/** Whether a new task replaces one that nobody claimed, or adds to it. */
	missed: 'replace' | 'add';
	next: string;
}

/** Something that leaders sell. */
export interface StoreItem {
	id: string;
	title: string;
	icon: string | null;
	note: string | null;
	price: number;
	/** How many are left. Nothing, when it never runs out. */
	stock: number | null;
	/** How many each person can buy a week. */
	weekly: number | null;
	/** How many of those the person who is asking bought this week. */
	bought: number;
}

/** Something that a person bought and hasn't been given yet. */
export interface Ticket {
	id: string;
	person: string;
	title: string;
	icon: string | null;
	note: string | null;
	paid: number;
	/** Whether they asked to use it, and a leader has to answer. */
	isAsked: boolean;
	/** Whether a leader said "not today" the last time. */
	wasDeclined: boolean;
}

/** Something that happened in the group. Only leaders see these. */
export interface HistoryEntry {
	id: number;
	/** For a task that paid, when it was finished and not when it was checked. */
	at: string;
	is:
		| 'claimed'
		/** Someone gave a task back. */
		| 'returned'
		| 'ranOut'
		/** A leader gave someone a task. */
		| 'assigned'
		/** A leader put someone's task back on the board. */
		| 'freed'
		/** Someone was added to a team, left it, or was taken off it. */
		| 'joined'
		| 'left'
		| 'paid'
		| 'missed'
		| 'bought'
		| 'given'
		| 'refunded'
		| 'declined'
		| 'adjusted'
		| 'suggested'
		| 'added'
		| 'edited'
		| 'deleted'
		| 'sentBack'
		/** These three are about a repeating task, and the ones after that about the store. */
		| 'repeatAdded'
		| 'repeatEdited'
		| 'repeatDeleted'
		| 'itemAdded'
		| 'itemEdited'
		| 'itemDeleted'
		| 'personAdded'
		| 'personEdited'
		| 'madeLeader'
		| 'madeMember'
		| 'personRemoved'
		| 'pinSet'
		| 'pinRemoved'
		| 'invited'
		/** A device was connected or disconnected. */
		| 'connected'
		| 'disconnected'
		| 'settings'
		| 'extras'
		| 'goalSet'
		| 'goalEdited'
		| 'goalReached'
		| 'goalEnded';
	/** What it was. For coins that a leader gave or took, their reason. Nothing, when it is about a person or the settings. */
	title: string | null;
	icon: string | null;
	/** Whose it was. For a missed task, whom it was for, if anyone. */
	person: string | null;
	/** Who else was on it with them. */
	helpers?: string[];
	/** Who did it to them or for them, if someone else did. For a task that paid, who approved it. */
	by: string | null;
	/** How many coins the person got. It is below zero when they spent some. */
	amount: number;
	/** What a change renamed it from. */
	was?: string | null;
	/** What something pays or costs, or what a goal takes, when someone added, changed or deleted it. `before` is only there when a change made it different. */
	worth?: { now: number; before: number | null } | null;
}

export interface Currency {
	name: string;
	/** A picture. Nothing, for the coin that a new group starts with. */
	icon: string | null;
}

/** What leaders can change to make things more fun. */
export interface Extras {
	currency: Currency;
	/** Whether coins land with an animation and a sound. */
	celebrates: boolean;
	/** Whether a task turns golden by itself once a day. */
	hasGolden: boolean;
	hasStreaks: boolean;
	hasLeaderboard: boolean;
}

/** A reward that everyone earns together. */
export interface Goal {
	title: string;
	icon: string | null;
	amount: number;
	earned: number;
	isReached: boolean;
}

export interface FunView {
	currency: Currency;
	celebrates: boolean;
	/** The person's days in a row, unless streaks are off. */
	streak: number | null;
	goal: Goal | null;
	/** What everyone earned this week, most first, unless it is off. */
	leaderboard: { person: string; earned: number }[] | null;
}

/** What only a leader sees. */
export interface LeaderView {
	/** Whether a task can be for a team. A group from before teamwork doesn't say. */
	hasTeamwork?: boolean;
	devices: Device[];
	settings: GroupSettings;
	extras: Extras;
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
	/** Whether the device is everyone's, or belongs to someone else who signed out of it. */
	isShared: boolean;
	/** Whether this person can sign out and leave the device to everyone. A group from before that doesn't say. */
	canSignOut?: boolean;
	/** Whether everyone on a team can finish its task, add people, and leave it to the others. In a group from before that, only whoever claimed it can. */
	hasEqualTeams?: boolean;
	/** Whether changing a PIN, or making someone a leader, takes the PIN of whoever does it. A group from before that doesn't ask, and doesn't say. */
	guardsPins?: boolean;
	/** Whether people can change their own picture. In a group from before that, only leaders can. */
	picksFace?: boolean;
	/**
	 * Where this device gets notifications. Nothing, while they are off, and empty when its address stopped
	 * working. A group from before notifications doesn't say.
	 */
	push?: string | null;
	people: Person[];
	tasks: Task[];
	coins: number;
	store: StoreItem[];
	/** The person's own. For a leader, also everyone's that are waiting for one. */
	tickets: Ticket[];
	fun: FunView;
	lead?: LeaderView;
}

/** What this version of the group Worker can do. It goes up with every change that the page can notice. */
export const ABILITY = 15;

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
	/** They don't have enough coins. */
	| { is: 'coins' }
	| { is: 'soldOut' }
	/** They bought as many as they can this week. */
	| { is: 'weekLimit' }
	/** The task, item or ticket isn't in a state that allows this anymore. */
	| { is: 'changed' };
