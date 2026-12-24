import type { GroupInfo, InstallAnswer, InstallProblem, InstallRequest } from '../shared/api.ts';
import { sha256 } from '../shared/hash.ts';
import { cancelToken, getToken, secret, takeReturn } from './cloudflare.ts';
import { openGroup, type SavedGroup, savedGroup, saveGroup, waitForGroup } from './group.ts';

export type Problem =
	| InstallProblem
	| { is: 'declined' }
	| { is: 'notOurs' }
	| { is: 'signIn'; message: string }
	| { is: 'installer' }
	/** Another setup of the same group replaced this device's key. */
	| { is: 'lockedOut' };

export type Screen =
	| { is: 'explain'; problem?: Problem }
	| { is: 'working'; on: 'signIn' | 'install' | 'address' | 'open' }
	| { is: 'unreachable' }
	| { is: 'group'; info: GroupInfo };

type Show = (screen: Screen) => void;

/** Works out what this page load is for and carries it through, showing each screen on the way. */
export async function start(show: Show): Promise<void> {
	const back = takeReturn();
	const group = savedGroup();
	if (back?.is === 'approved') return setUp(back.code, back.verifier, show);
	if (group) return open(group, show);
	if (!back) return show({ is: 'explain' });
	show({ is: 'explain', problem: back.is === 'failed' ? { is: 'signIn', message: back.message } : back });
}

async function setUp(code: string, verifier: string, show: Show): Promise<void> {
	show({ is: 'working', on: 'signIn' });
	const grant = await getToken(code, verifier).catch((error: Error) => ({ message: error.message }));
	if ('message' in grant) return show({ is: 'explain', problem: { is: 'signIn', message: grant.message } });

	show({ is: 'working', on: 'install' });
	const leaderKey = secret();
	const answer = await install(grant.token, leaderKey);
	// The permission also ends by itself, so a failed cancel doesn't undo a good install.
	await cancelToken(grant.token).catch(() => {});
	if ('problem' in answer) return show({ is: 'explain', problem: answer.problem });

	const group = { url: answer.url, leaderKey, reached: false };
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

async function open(group: SavedGroup, show: Show): Promise<void> {
	show({ is: 'working', on: group.reached ? 'open' : 'address' });
	const opened = await (group.reached ? openGroup(group) : waitForGroup(group));
	if (opened.is === 'lockedOut') return show({ is: 'explain', problem: opened });
	if (opened.is === 'unreachable') return show(opened);
	saveGroup({ ...group, reached: true });
	show({ is: 'group', info: opened.info });
}
