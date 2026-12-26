import type { Role, Teamwork } from '../shared/api.ts';
import { countCoins, countTime } from '../shared/words.ts';
import type { Happened } from './history.ts';
import { isPhoto } from './pictures.ts';
import { newPushKey, type PushAddress, publicHalf, sendPush } from './push.ts';
import type { DeviceRow, Records } from './records.ts';

/** What the notifications use of the details that history keeps. */
interface Details {
	title?: string;
	icon?: string | null;
	note?: string | null;
	reward?: number;
	golden?: boolean;
	checked?: boolean;
	reserved?: string | null;
	teamwork?: Teamwork | null;
	said?: string;
}

interface Waiting {
	device: string;
	/** The device's address, as it is saved. */
	push: string;
	message: string;
	/** How long the push service keeps trying a device that is off. */
	seconds: number;
}

/** How many go out in one run. Sealing one takes about a millisecond, and Cloudflare's free plan may allow a run only ten. */
const MOST_AT_ONCE = 8;
const DAY = 86_400;
const HOME = 'https://chored.app/';
const minutesTo = (at: number) => Math.max(1, Math.round((at - Date.now()) / 60_000));

/** Tells people what is about them, on the devices where they turned notifications on. */
export class Notifier {
	private readonly records: Records;
	private readonly currency: () => string;
	private readonly waiting: Waiting[] = [];

	constructor(records: Records, currency: () => string) {
		this.records = records;
		this.currency = currency;
	}

	/** The public half of the group's key, which a browser needs before it can turn notifications on. */
	async key(): Promise<string> {
		const saved = this.records.fact('pushKey');
		if (saved) return publicHalf(JSON.parse(saved));
		const made = JSON.stringify(await newPushKey());
		// Someone else may have asked during the wait, and their browser already uses the first key.
		if (!this.records.fact('pushKey')) this.records.setFact('pushKey', made);
		return this.key();
	}

	/** Saves where a device gets its notifications. The first one says that they work. */
	turnOn(device: DeviceRow, address: PushAddress): void {
		const push = JSON.stringify(address);
		this.records.setPush(device.id, push);
		if (device.push === null) this.add({ ...device, push }, 'Notifications are on', "You'll hear about your tasks, coins, and tickets.", DAY);
	}

	/** Tells whoever should know about something that just happened, except the person who did it. */
	hear({ what, by, person, amount = 0, details = {} }: Happened): void {
		const { title = '', icon, note, reward = 0, golden, checked, reserved, teamwork, said }: Details = details;
		const it = icon && !isPhoto(icon) ? `${icon} ${title}` : title;
		const pays = golden ? reward * 2 : reward;
		const coins = (amount: number) => countCoins(amount, this.currency());
		const job = () => (pays > 0 ? `${it}, for ${coins(pays)}${teamwork && teamwork.is !== 'each' ? ' to split' : ''}` : it);
		const doer = () => (by ? this.records.person(by) : { name: '', role: 'leader' });
		const tell = (people: (string | null | undefined)[], says: string, more: string) => this.tell(people.filter((id) => id !== by), says, more);

		switch (what) {
			case 'task done':
				if (checked && doer().role === 'member') tell(this.everyone('leader'), `${doer().name} finished a task`, `${it} is ready for you to check.`);
				return;
			case 'task suggested':
				return tell(this.everyone('leader'), `${doer().name} has an idea`, it);
			case 'ticket used':
				if (doer().role === 'member') tell(this.everyone('leader'), `${doer().name} wants to use a ticket`, it);
				return;
			case 'task added':
				// A repeating task shows up at any hour, and nobody just gave it to them.
				if (!by || !reserved) return;
				return tell([reserved], `${doer().name} gave you a task`, job());
			case 'task assigned':
				return tell([person], `${doer().name} gave you a task`, job());
			case 'task joined':
				return tell([person], `${doer().name} added you to a team`, job());
			case 'task sent back':
				return tell([person], 'Not finished yet', said ? `${it}: ${said}` : `${doer().name} sent back ${it}.`);
			case 'task paid':
				return tell([person], amount > 0 ? `You got ${coins(amount)}!` : 'Nice work!', it);
			case 'coins given':
				return tell([person], `You got ${coins(amount)}!`, note || `They're from ${doer().name}.`);
			case 'ticket given':
				return tell([person], `${doer().name} said yes!`, it);
			case 'ticket declined':
				return tell([person], 'Not today', `You still have your ticket for ${it}. You can ask again later.`);
			case 'ticket refunded':
				return tell([person], `You got ${coins(amount)} back`, it);
			case 'goal reached':
				return tell(this.everyone(), 'You all did it!', it);
			case 'task turned golden':
				return tell(reserved ? [reserved] : this.everyone(), 'A task turned golden!', `${it} pays double now: ${coins(pays)}.`);
		}
	}

	/** Tells whoever is on a task that it is about to go back to the board. */
	warn(people: string[], title: string, until: number): void {
		const minutes = minutesTo(until);
		this.tell(people, `${countTime(minutes)} left`, `Finish ${title}, or it goes back on the board.`, minutes * 60);
	}

	/** Tells whoever is on a task that it is almost due. */
	remind(people: string[], title: string, due: number): void {
		const minutes = minutesTo(due);
		this.tell(people, `Due in ${countTime(minutes)}`, `Don't forget: ${title}`, minutes * 60);
	}

	private everyone(role?: Role): string[] {
		return this.records.people().filter((person) => !role || person.role === role).map(({ id }) => id);
	}

	private tell(people: (string | null | undefined)[], title: string, body: string, seconds = DAY): void {
		for (const device of this.records.devicesWithPush()) {
			if (people.includes(device.person)) this.add(device, title, body, seconds);
		}
	}

	private add({ id, push }: DeviceRow, title: string, body: string, seconds: number): void {
		// The number says that an iPhone may show this by itself, without waking the page's worker.
		const message = JSON.stringify({ web_push: 8030, notification: { title, body, navigate: HOME } });
		if (push) this.waiting.push({ device: id, push, message, seconds });
	}

	/** Whether there is anything to send. */
	isWaiting(): boolean {
		return this.waiting.length > 0;
	}

	/** Sends what is waiting, up to what one run may. A device that no longer has its address is marked, and gets a new one when someone opens it. */
	async send(): Promise<void> {
		const batch = this.waiting.splice(0, MOST_AT_ONCE);
		const key = this.records.fact('pushKey');
		if (!key) return;
		await Promise.all(
			batch.map(async ({ device, push, message, seconds }) => {
				const address: PushAddress = JSON.parse(push);
				const status = await sendPush(address, message, JSON.parse(key), seconds).catch((error: Error) => error.message);
				if (status === 404 || status === 410) this.records.losePush(device, push);
				else if (typeof status === 'string' || status >= 300) console.warn(`${new URL(address.endpoint).hostname} answered a notification with ${status}`);
			}),
		);
	}
}
