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

/** What a group shows whoever is asking. */
export type GroupView =
	/** Someone who just set the group up, and still has to say who they are. */
	| { is: 'setup'; leaders: Person[] }
	/** A shared device that nobody has tapped into. */
	| { is: 'faces'; people: Person[] }
	/** Only a leader gets the devices. */
	| { is: 'person'; you: Person; isShared: boolean; people: Person[]; devices?: Device[] };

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
	| { is: 'lastLeader' };
