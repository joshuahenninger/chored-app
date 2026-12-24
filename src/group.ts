import type { GroupInfo } from '../shared/api.ts';

const SAVED = 'chored.group';
const PATIENCE = 180_000;

/** The group this device leads. */
export interface SavedGroup {
	url: string;
	leaderKey: string;
	/** Whether this device has ever reached the group's address. */
	reached: boolean;
}

export function savedGroup(): SavedGroup | undefined {
	const saved = localStorage.getItem(SAVED);
	return saved ? (JSON.parse(saved) as SavedGroup) : undefined;
}

export function saveGroup(group: SavedGroup): void {
	localStorage.setItem(SAVED, JSON.stringify(group));
}

export type Opened = { is: 'open'; info: GroupInfo } | { is: 'lockedOut' } | { is: 'unreachable' };

export async function openGroup({ url, leaderKey }: SavedGroup): Promise<Opened> {
	try {
		const response = await fetch(`${url}/group`, { headers: { authorization: `Bearer ${leaderKey}` } });
		if (response.ok) return { is: 'open', info: await response.json() };
		return { is: response.status === 403 ? 'lockedOut' : 'unreachable' };
	} catch {
		return { is: 'unreachable' };
	}
}

/** Waits for a newly installed group to answer. */
export async function waitForGroup(group: SavedGroup): Promise<Opened> {
	const deadline = Date.now() + PATIENCE;
	/*
		12/24/26 - JMH

		A router that is asked for a new address too early remembers for up to 30 minutes
		that it doesn't exist. Cloudflare's public DNS doesn't, so the page asks that first
		and leaves the address alone until it is there.

		Reason: Opening a new group too early locks the leader out of it for half an hour.
	*/
	while (!(await addressExists(new URL(group.url).hostname))) {
		if (Date.now() > deadline) return { is: 'unreachable' };
		await pause();
	}
	// After an update, the old code can answer for a moment, and it refuses the new key.
	for (;;) {
		const opened = await openGroup(group);
		if (opened.is === 'open' || Date.now() > deadline) return opened;
		await pause();
	}
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 2000));

async function addressExists(hostname: string): Promise<boolean> {
	try {
		const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${hostname}&type=A`, { headers: { accept: 'application/dns-json' } });
		const { Answer }: { Answer?: unknown[] } = await response.json();
		return Boolean(Answer?.length);
	} catch {
		return false;
	}
}
