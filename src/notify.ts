import type { Change } from './GroupPage.tsx';
import { ask, type SavedGroup, type Trouble } from './group.ts';
import { isAppleMobile, isInstalled } from './installed.ts';

/** How this browser can get notifications. An iPhone or iPad only allows them for an app on its home screen. */
export function waysToNotify(): 'switch' | 'homeScreen' | 'none' {
	if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'switch';
	return isAppleMobile() && !isInstalled() ? 'homeScreen' : 'none';
}

const isAllowed = () => waysToNotify() === 'switch' && Notification.permission === 'granted';

/** Whether this device gets notifications, going by the address that the group has for it. */
export const isNotified = (address: string | null) => address !== null && isAllowed();

/** Asks for permission, and then turns notifications on. Browsers only allow the question right after a tap. */
export async function turnOn(group: SavedGroup, change: Change): Promise<Trouble | undefined> {
	const permission = await Notification.requestPermission();
	if (permission === 'denied') return { is: 'blocked' };
	return permission === 'granted' ? subscribe(group, change) : undefined;
}

export async function turnOff(change: Change): Promise<Trouble | undefined> {
	const trouble = await change('POST /push/off');
	if (!trouble) await unsubscribe();
	return trouble;
}

/** Gives the group a new address when this browser no longer uses the one that the group has. */
export async function keepNotified(group: SavedGroup, address: string, change: Change): Promise<void> {
	if (!isAllowed()) return;
	const registration = await navigator.serviceWorker.getRegistration();
	const current = await registration?.pushManager.getSubscription();
	if (current?.endpoint !== address) await subscribe(group, change);
}

async function subscribe(group: SavedGroup, change: Change): Promise<Trouble | undefined> {
	const answer = await ask<{ key: string }>(group, 'GET /push/key');
	if ('problem' in answer) return answer.problem;
	try {
		await navigator.serviceWorker.register('/sw.js');
		const { pushManager } = await navigator.serviceWorker.ready;
		// A browser refuses a second group's key while it still has an address from the first one.
		await unsubscribe();
		const { endpoint, keys } = (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: answer.ok.key })).toJSON();
		return change('POST /push', { endpoint, ...keys });
	} catch {
		return { is: 'noPush' };
	}
}

/** Ends whatever address this browser has, so that a group it left can't reach it. */
export async function unsubscribe(): Promise<void> {
	if (waysToNotify() !== 'switch') return;
	const registration = await navigator.serviceWorker.getRegistration();
	const current = await registration?.pushManager.getSubscription();
	await current?.unsubscribe();
}
