import { ABILITY, type GroupView, type InstallAnswer, type InstallProblem, type InstallRequest, type InviteView, type Person } from '../shared/api.ts';
import { newSecret, sha256 } from '../shared/secrets.ts';
import { cancelToken, getToken, takeReturn } from './cloudflare.ts';
import { ask, forgetGroup, type SavedGroup, savedGroup, saveGroup, waitForGroup } from './group.ts';
import { aboutThisDevice, type Invite, readInvite } from './invite.ts';

export type Problem = InstallProblem | { is: 'declined' } | { is: 'notOurs' } | { is: 'signIn'; message: string } | { is: 'installer' };

export type Screen =
	| { is: 'explain'; problem?: Problem }
	| { is: 'working'; on: 'signIn' | 'install' | 'address' | 'open' }
	| { is: 'unreachable' }
	/** The group's Worker is too old for this page. */
	| { is: 'outdated' }
	/** A leader disconnected this device, or its key was already used. */
	| { is: 'disconnected' }
	/** The invite was used before, or is more than a day old. */
	| { is: 'badInvite' }
	| { is: 'join'; invite: Invite; person: Person | null }
	| { is: 'group'; group: SavedGroup; view: GroupView };

export type Show = (screen: Screen) => void;

/** Works out what this page load is for and carries it through, showing each screen on the way. */
export async function start(show: Show): Promise<void> {
	const back = takeReturn();
	const invite = readInvite();
	const group = savedGroup();
	if (back?.is === 'approved') return setUp(back.code, back.verifier, show);
	if (invite) return openInvite(invite, show);
	if (group) return open(group, show);
	if (!back) return show({ is: 'explain' });
	show({ is: 'explain', problem: back.is === 'failed' ? { is: 'signIn', message: back.message } : back });
}

async function setUp(code: string, verifier: string, show: Show): Promise<void> {
	show({ is: 'working', on: 'signIn' });
	const grant = await getToken(code, verifier).catch((error: Error) => ({ message: error.message }));
	if ('message' in grant) return show({ is: 'explain', problem: { is: 'signIn', message: grant.message } });

	show({ is: 'working', on: 'install' });
	const leaderKey = newSecret();
	const answer = await install(grant.token, leaderKey);
	// The permission also ends by itself, so a failed cancel doesn't undo a good install.
	await cancelToken(grant.token).catch(() => {});
	if ('problem' in answer) return show({ is: 'explain', problem: answer.problem });

	const group = { url: answer.url, secret: leaderKey, reached: false };
	saveGroup(group);
	return open(group, show);
}

async function install(token: string, leaderKey: string): Promise<{ url: string } | { problem: Problem }> {
	const request: InstallRequest = { leaderKeyHash: await sha256(leaderKey) };
	try {
		const response = await fetch(`${import.meta.env.VITE_INSTALLER}/install`, {
			method: 'POST',
			headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
			body: JSON.stringify(request),
		});
		return (await response.json()) as InstallAnswer;
	} catch {
		return { problem: { is: 'installer' } };
	}
}

async function openInvite(invite: Invite, show: Show): Promise<void> {
	show({ is: 'working', on: 'open' });
	const answer = await ask<InviteView>(invite, 'GET /invite');
	if ('ok' in answer) return show({ is: 'join', invite, person: answer.ok.person });
	show({ is: answer.problem.is === 'offline' ? 'unreachable' : 'badInvite' });
}

/** Leaves an invite behind, for the group this device is already in or the start page. */
export function dropInvite(show: Show): Promise<void> {
	history.replaceState(null, '', '/');
	return start(show);
}

/** Uses up an invite, and connects this device in place of any group it was in. */
export async function join({ url, secret }: Invite, show: Show): Promise<void> {
	show({ is: 'working', on: 'open' });
	const answer = await ask<{ secret: string }>({ url, secret }, 'POST /join', { about: aboutThisDevice() });
	if ('problem' in answer) return show({ is: answer.problem.is === 'offline' ? 'unreachable' : 'badInvite' });
	history.replaceState(null, '', '/');
	return connect(url, answer.ok.secret, show);
}

/** Saves this device's own secret and opens the group with it. */
export function connect(url: string, secret: string, show: Show): Promise<void> {
	const group = { url, secret, reached: true };
	saveGroup(group);
	return open(group, show);
}

async function open(group: SavedGroup, show: Show): Promise<void> {
	show({ is: 'working', on: group.reached ? 'open' : 'address' });
	const answer = await (group.reached ? ask(group, 'GET /group') : waitForGroup(group));
	if ('problem' in answer) return answer.problem.is === 'key' ? lose(show) : show({ is: 'unreachable' });
	saveGroup({ ...group, reached: true });
	if (!(answer.ok.ability >= ABILITY)) return show({ is: 'outdated' });
	show({ is: 'group', group, view: answer.ok });
}

/** Forgets a group that no longer knows this device. */
export function lose(show: Show): void {
	forgetGroup();
	show({ is: 'disconnected' });
}
