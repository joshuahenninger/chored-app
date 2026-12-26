import type { GroupProblem, GroupView } from '../shared/api.ts';

const SAVED = 'chored.group';
const PATIENCE = 180_000;

/** The group this device belongs to. */
export interface SavedGroup {
	url: string;
	/** The leader key until someone says who they are, and then this device's own secret. The group can tell which. */
	secret: string;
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

export function forgetGroup(): void {
	localStorage.removeItem(SAVED);
}

export type Trouble =
	| GroupProblem
	| { is: 'offline' }
	/** The browser was told not to show Chored's notifications. */
	| { is: 'blocked' }
	/** The browser couldn't get an address for notifications. */
	| { is: 'noPush' }
	/** Notifications have to wait until Chored is on the home screen. */
	| { is: 'notInstalled' };
export type Answer<Result> = { ok: Result } | { problem: Trouble };

/** Asks a group for something, such as `GET /group`. */
export async function ask<Result = GroupView>({ url, secret }: Pick<SavedGroup, 'url' | 'secret'>, route: string, input: object = {}): Promise<Answer<Result>> {
	const [method = '', path = ''] = route.split(' ');
	try {
		const response = await fetch(`${url}${path}`, {
			method,
			headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
			...(method === 'POST' ? { body: JSON.stringify(input) } : {}),
		});
		const body = await response.json();
		return response.ok ? { ok: body } : { problem: body.problem ?? { is: 'offline' } };
	} catch {
		return { problem: { is: 'offline' } };
	}
}

/** Waits for a newly installed group to answer. */
export async function waitForGroup(group: SavedGroup): Promise<Answer<GroupView>> {
	const deadline = Date.now() + PATIENCE;
	/*
		12/24/26 - JMH

		A router that is asked for a new address too early remembers for up to 30 minutes
		that it doesn't exist. Cloudflare's public DNS doesn't, so the page asks that first
		and leaves the address alone until it is there.

		Reason: Opening a new group too early locks the leader out of it for half an hour.
	*/
	while (!(await addressExists(new URL(group.url).hostname))) {
		if (Date.now() > deadline) return { problem: { is: 'offline' } };
		await pause();
	}
	// After an update, the old code can answer for a moment, and it refuses the new key.
	for (;;) {
		const answer = await ask(group, 'GET /group');
		if ('ok' in answer || Date.now() > deadline) return answer;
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
