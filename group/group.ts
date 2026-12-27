import { DurableObject } from 'cloudflare:workers';
import { ABILITY, type GroupProblem, type GroupView, type InviteView, type LeaderView } from '../shared/api.ts';
import { newSecret, sha256 } from '../shared/secrets.ts';
import { Coins } from './coins.ts';
import { exportAll } from './export.ts';
import { Fun } from './fun.ts';
import { History } from './history.ts';
import { type Input, orNull, readAbout, readAmount, readData, readExtras, readFace, readGoal, readId, readIds, readItem, readName, readNote, readPin, readPrice, readPushAddress, readRole, readSettings, readTask, readTemplate, readTimeZone, readTitle, type TaskDetails } from './input.ts';
import { Notifier } from './notifier.ts';
import { isPhoto, Pictures } from './pictures.ts';
import type { PushAddress } from './push.ts';
import { type DeviceRow, type PersonRow, Records, showPerson } from './records.ts';
import { Refusal } from './refusal.ts';
import { Store } from './store.ts';
import { Tasks } from './tasks.ts';
import { Templates } from './templates.ts';

export interface Env {
	GROUP: DurableObjectNamespace<Group>;
	LEADER_KEY_HASH: string;
}

// Any page may call, because the key in the request is what grants access. There are no cookies to misuse.
export const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': 'authorization, content-type',
	'access-control-allow-methods': 'GET, POST, OPTIONS',
	'access-control-max-age': '86400',
};

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** How long a device that everyone can use stays with the person who tapped, after the last thing they did. */
const STAY = 5 * MINUTE;
const FREE_GUESSES = 4;

const STATUS: Record<GroupProblem['is'], number> = {
	input: 400,
	key: 401,
	notAllowed: 403,
	wrongPin: 403,
	needsPin: 403,
	route: 404,
	lastLeader: 409,
	taken: 409,
	changed: 409,
	coins: 409,
	soldOut: 409,
	weekLimit: 409,
	pinWait: 429,
};

/** Who is asking. The group works this out from the secret in each request. */
type Caller =
	| { is: 'setup' }
	| { is: 'invite'; person: PersonRow | null }
	| { is: 'faces'; device: DeviceRow }
	| { is: 'person'; device: DeviceRow; person: PersonRow };
type CallerWho<Is extends Caller['is']> = Extract<Caller, { is: Is }>;

/** Whether the device belongs to the person who is using it, and not to everyone or to someone who signed out. */
const isOwn = ({ device, person }: CallerWho<'person'>) => device.person === person.id;

/** Does one thing. When it returns nothing, the answer is the caller's new view. */
type Route = (group: Group, caller: Caller, input: Input, secretHash: string) => unknown;

function only<Is extends Caller['is']>(is: Is, run: (group: Group, caller: CallerWho<Is>, input: Input, secretHash: string) => unknown): Route {
	return (group, caller, input, secretHash) => {
		if (caller.is !== is) throw new Refusal({ is: 'notAllowed' });
		return run(group, caller as CallerWho<Is>, input, secretHash);
	};
}

function leader(run: (group: Group, input: Input, person: PersonRow) => unknown): Route {
	return only('person', (group, { person }, input) => {
		if (person.role !== 'leader') throw new Refusal({ is: 'notAllowed' });
		return run(group, input, person);
	});
}

/** For what someone may only do on their own device. */
function own(run: (group: Group, device: DeviceRow, person: PersonRow, input: Input) => unknown): Route {
	return only('person', (group, caller, input) => {
		if (!isOwn(caller)) throw new Refusal({ is: 'notAllowed' });
		return run(group, caller.device, caller.person, input);
	});
}

const taskId = (input: Input) => readId(input, 'task');
const templateId = (input: Input) => readId(input, 'template');
const itemId = (input: Input) => readId(input, 'item');
const ticketId = (input: Input) => readId(input, 'ticket');

const ROUTES: Record<string, Route> = {
	'GET /group': () => undefined,
	'POST /claim': only('setup', (group, _, input, secretHash) => group.claim(input, secretHash)),
	'GET /invite': only('invite', (_, { person }): InviteView => ({ person: person && showPerson(person) })),
	'POST /join': only('invite', (group, { person }, input, secretHash) => group.join(person, input, secretHash)),
	'POST /tap': only('faces', (group, { device }, input) => group.tap(device, input)),
	'POST /leave': only('person', (group, { device }) => group.records.setActing(device.id, null, 0)),
	'POST /sign-out': own((group, device, person) => {
		// Without a PIN, anyone could sign back in as them.
		if (!person.pin) throw new Refusal({ is: 'needsPin' });
		group.records.setSignedOut(device.id, true);
	}),
	// Anyone can tap a face that has no PIN, so a shared device can't be where one is chosen.
	'POST /pin': own((group, _, person, input) => group.setPin(person.id, input, person.id)),
	'POST /face': only('person', (group, { person }, input) => group.setFace(person, readFace(input))),
	'GET /history': leader((group, { before }) => group.history.shown(Number(before ?? Number.MAX_SAFE_INTEGER))),
	'POST /pictures': (group, caller, input) => {
		// A new group's first leader chooses a face before they are in it.
		if (caller.is !== 'setup' && !(caller.is === 'person' && caller.person.role === 'leader')) throw new Refusal({ is: 'notAllowed' });
		return { picture: group.pictures.add(readData(input)) };
	},
	'POST /items': leader((group, input, by) => group.store.add(readItem(input), by.id)),
	'POST /items/edit': leader((group, input, by) => group.store.edit(itemId(input), readItem(input), by.id)),
	'POST /items/remove': leader((group, input, by) => group.store.remove(itemId(input), by.id)),
	'POST /items/buy': only('person', (group, { person }, input) => group.store.buy(itemId(input), readPrice(input), person.id)),
	'POST /tickets/use': only('person', (group, { person }, input) => group.store.use(ticketId(input), person)),
	'POST /tickets/give': leader((group, input, by) => group.store.give(ticketId(input), by.id)),
	'POST /tickets/decline': leader((group, input, by) => group.store.decline(ticketId(input), by.id)),
	'POST /tickets/refund': leader((group, input, by) => group.store.refund(ticketId(input), by.id)),
	'POST /coins': leader((group, input, by) => group.adjustCoins(readId(input, 'person'), readAmount(input), readNote(input), by.id)),
	'GET /export': leader((group) => group.everything()),
	'POST /people': leader((group, input, by) => group.addPersonAs(by.id, input)),
	'POST /people/edit': leader((group, input, by) => group.editPerson(input, by.id)),
	'POST /people/remove': leader((group, input, by) => group.removePerson(readId(input, 'person'), by.id)),
	'POST /people/pin': leader((group, input, by) => group.setPin(readId(input, 'person'), input, by.id)),
	'POST /invites': leader((group, input, by) => group.invite(input, by.id)),
	// For moving to the home screen, where a phone may not know the group yet.
	'POST /invites/mine': own((group, _, person) => group.invite({ person: person.id }, person.id)),
	'GET /push/key': only('person', async (group) => ({ key: await group.notifier.key() })),
	// Whoever walks past a shared device would read what is for someone else.
	'POST /push': own((group, device, _, input) => group.notifier.turnOn(device, readPushAddress(input))),
	'POST /push/off': own((group, device) => group.records.setPush(device.id, null)),
	'POST /devices/disconnect': leader((group, input, by) => group.disconnect(readId(input, 'device'), by.id)),
	'POST /settings': leader((group, input, by) => group.saveSettings(input, by.id)),
	'POST /extras': leader((group, input, by) => group.fun.saveExtras(readExtras(input), by.id)),
	'POST /goal': leader((group, input, by) => group.fun.setGoal(readGoal(input), by.id)),
	'POST /goal/remove': leader((group, _, by) => group.fun.endGoal(by.id)),
	'POST /templates': leader((group, input, by) => group.templates.add(group.known(readTemplate(input)), by.id)),
	'POST /templates/edit': leader((group, input, by) => group.templates.edit(templateId(input), group.known(readTemplate(input)), by.id)),
	'POST /templates/remove': leader((group, input, by) => group.templates.remove(templateId(input), by.id)),
	'POST /tasks': leader((group, input, by) => group.tasks.add(group.known(readTask(input)), by.id)),
	'POST /tasks/edit': leader((group, input, by) => group.tasks.edit(taskId(input), group.known(readTask(input)), by.id)),
	'POST /tasks/remove': leader((group, input, by) => group.tasks.remove(taskId(input), by.id)),
	'POST /tasks/assign': leader((group, input, by) => group.tasks.assign(taskId(input), orNull(input, 'person', () => group.records.person(readId(input, 'person')).id), by.id)),
	'POST /tasks/approve': leader((group, input, by) => group.tasks.approve(taskId(input), by.id)),
	'POST /tasks/send-back': leader((group, input, by) => group.tasks.sendBack(taskId(input), readNote(input), by.id)),
	'POST /tasks/suggest': only('person', (group, { person }, input) => group.tasks.suggest(readTitle(input), readNote(input), person.id)),
	'POST /tasks/claim': only('person', (group, { person }, input) => group.tasks.claim(taskId(input), person.id)),
	'POST /tasks/give-back': only('person', (group, { person }, input) => group.tasks.giveBack(taskId(input), person.id)),
	'POST /tasks/team': only('person', (group, { person }, input) => group.tasks.setTeam(taskId(input), readIds(input, 'people').map((id) => group.records.person(id).id), person)),
	'POST /tasks/done': only('person', (group, { person }, input) => group.tasks.finish(taskId(input), person)),
};

/** The protocol that a live page asks for. */
const LIVE = 'chored';

/** One group's people, devices and rules. */
export class Group extends DurableObject<Env> {
	readonly records = new Records(this.ctx.storage.sql);
	readonly history = new History(this.ctx.storage.sql, (happened) => this.notifier.hear(happened));
	readonly pictures = new Pictures(this.ctx.storage.sql);
	readonly coins = new Coins(this.ctx.storage.sql);
	readonly fun = new Fun(this.ctx.storage.sql, this.records, this.history, this.coins, () => this.timeZone());
	readonly notifier = new Notifier(this.records, () => this.fun.extras().currency.name);
	readonly tasks = new Tasks(this.ctx.storage.sql, this.records, this.history, this.coins, this.fun);
	readonly templates = new Templates(this.ctx.storage.sql, this.tasks, this.history, () => this.timeZone());
	readonly store = new Store(this.ctx.storage.sql, this.coins, this.history, () => this.timeZone());

	override async fetch(request: Request): Promise<Response> {
		const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: { ...CORS, 'cache-control': 'no-store' } });
		const [, photo] = request.method === 'GET' ? (/^\/pictures\/([\w-]+)$/.exec(new URL(request.url).pathname) ?? []) : [];
		if (photo) return this.pictures.show(photo);
		try {
			// A browser can't add headers to a live connection, so its secret comes in the list of protocols.
			const [, protocolSecret] = request.headers.get('sec-websocket-protocol')?.split(/, */) ?? [];
			const secretHash = await sha256(request.headers.get('authorization')?.replace(/^Bearer /, '') ?? protocolSecret ?? '');
			const { pathname, searchParams } = new URL(request.url);
			const input: unknown = request.method === 'POST' ? await request.json().catch(() => null) : Object.fromEntries(searchParams);
			if (this.catchUp()) await this.changed();
			const caller = this.identify(secretHash);
			if (request.headers.get('upgrade') === 'websocket') return this.goLive(caller);
			const route = ROUTES[`${request.method} ${pathname}`];
			if (!route) throw new Refusal({ is: 'route' });
			if (typeof input !== 'object' || !input) throw new Refusal({ is: 'input' });
			const result = await route(this, caller, input as Input, secretHash);
			if (request.method === 'POST') {
				this.catchUp();
				await this.changed();
			}
			return answer(result ?? this.view(this.identify(secretHash)));
		} catch (error) {
			if (error instanceof Refusal) return answer({ problem: error.problem }, STATUS[error.problem.is]);
			throw error;
		}
	}

	private identify(secretHash: string): Caller {
		const now = Date.now();
		const device = this.records.deviceBySecret(secretHash);
		if (device) {
			this.records.markSeen(device, now);
			const caller = this.callerOn(device, now);
			if (caller.is === 'person' && !isOwn(caller)) this.records.setActing(device.id, device.acting, now + STAY);
			return caller;
		}
		const invite = this.records.invite(secretHash, now);
		if (invite) return { is: 'invite', person: invite.person ? this.records.person(invite.person) : null };
		if (secretHash === this.env.LEADER_KEY_HASH && secretHash !== this.records.fact('usedKey')) return { is: 'setup' };
		throw new Refusal({ is: 'key' });
	}

	private callerOn(device: DeviceRow, now: number): CallerWho<'person' | 'faces'> {
		const { person, signed_out, acting, acting_until } = device;
		const id = person && !signed_out ? person : acting_until >= now ? acting : null;
		return id ? { is: 'person', device, person: this.records.person(id) } : { is: 'faces', device };
	}

	/** Keeps a connection open that gets the device's view after every change. */
	private goLive(caller: Caller): Response {
		if (!('device' in caller)) throw new Refusal({ is: 'notAllowed' });
		const { 0: client, 1: server } = new WebSocketPair();
		this.ctx.acceptWebSocket(server, [caller.device.id]);
		this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
		server.send(JSON.stringify(this.view(caller)));
		return new Response(null, { status: 101, webSocket: client, headers: { 'sec-websocket-protocol': LIVE } });
	}

	/** Shows every live page the group as it is now, and wakes the group for whatever happens next. */
	private async changed(): Promise<void> {
		this.records.setFact('version', String(this.version() + 1));
		for (const socket of this.ctx.getWebSockets()) {
			if (socket.readyState !== WebSocket.OPEN) continue;
			const [id = ''] = this.ctx.getTags(socket);
			const device = this.records.device(id);
			if (device) {
				socket.send(JSON.stringify(this.view(this.callerOn(device, Date.now()))));
				continue;
			}
			// Closing can take ten seconds to reach a page, so this tells it first.
			const news: { problem: GroupProblem } = { problem: { is: 'key' } };
			socket.send(JSON.stringify(news));
			socket.close();
		}
		await this.wakeNext();
	}

	private async wakeNext(): Promise<void> {
		const next = [...this.tasks.nextNotices(), this.templates.nextRun(), this.fun.nextGolden(), this.notifier.isWaiting() ? Date.now() : null].filter((at) => at !== null);
		if (next.length > 0) await this.ctx.storage.setAlarm(Math.min(...next));
		else await this.ctx.storage.deleteAlarm();
	}

	/*
		12/25/26 - JMH

		Notifications go out from here and never from the request that caused them. Sealing one
		takes about a millisecond, and Cloudflare's free plan stops a request after ten. If that
		ever happens here, some notifications are lost, but nobody's tap fails.

		Reason: Keep the cost of notifications away from what people are waiting for.
	*/
	override async alarm(): Promise<void> {
		if (this.catchUp()) await this.changed();
		await this.notifier.send();
		await this.wakeNext();
	}

	/** Does what time has brought since the last request, and says whether there was anything. */
	private catchUp(): boolean {
		const didExpire = this.tasks.expire();
		const didRepeat = this.templates.run();
		const didTurnGolden = this.fun.isGoldenTime() && this.tasks.turnGolden();
		const almostUp = this.tasks.takeWarnings();
		const almostDue = this.tasks.takeReminders();
		for (const { people, title, at } of almostUp) this.notifier.warn(people, title, at);
		for (const { people, title, at } of almostDue) this.notifier.remind(people, title, at);
		return didExpire || didRepeat || didTurnGolden || almostUp.length + almostDue.length > 0;
	}

	private timeZone(): string {
		return this.records.fact('timeZone') ?? 'UTC';
	}

	private version(): number {
		return Number(this.records.fact('version') ?? 0);
	}

	private view(caller: Caller): GroupView {
		const people = this.records.people();
		const now = { ability: ABILITY, version: this.version() };
		switch (caller.is) {
			case 'setup':
				return { ...now, is: 'setup', leaders: people.filter(({ role }) => role === 'leader') };
			case 'faces':
				return { ...now, is: 'faces', people };
			case 'person': {
				const { device, person } = caller;
				const view: GroupView = {
					...now,
					is: 'person',
					you: showPerson(person),
					isShared: !isOwn(caller),
					canSignOut: isOwn(caller),
					hasEqualTeams: true,
					guardsPins: true,
					picksFace: true,
					// Someone who borrows a device doesn't see where its owner's notifications go.
					push: isOwn(caller) ? device.push && (JSON.parse(device.push) as PushAddress).endpoint : null,
					people,
					tasks: this.tasks.board(person),
					coins: this.coins.balance(person.id),
					store: this.store.items(person.id),
					tickets: this.store.tickets(person),
					fun: this.fun.view(person),
				};
				if (person.role !== 'leader') return view;
				const lead: LeaderView = {
					hasTeamwork: true,
					devices: this.records.devices(device.id),
					settings: { ...this.tasks.settings(), timeZone: this.timeZone() },
					extras: this.fun.extras(),
					remembered: this.tasks.remembered(),
					templates: this.templates.list(),
					coins: Object.fromEntries(people.map(({ id }) => [id, this.coins.balance(id)])),
				};
				return { ...view, lead };
			}
			case 'invite':
				throw new Refusal({ is: 'notAllowed' });
		}
	}

	// Hashing lets other requests in. Everything below hashes first, and then checks and saves in one go.

	/** Connects the device that set the group up, to a new leader or to one who is getting back in. */
	async claim(input: Input, keyHash: string): Promise<{ secret: string }> {
		const secret = newSecret();
		const secretHash = await sha256(secret);
		if (this.records.fact('usedKey') === keyHash) throw new Refusal({ is: 'key' });
		const about = readAbout(input);
		const timeZone = readTimeZone(input);
		const person = 'person' in input ? this.leaderCalled(readId(input, 'person')) : this.addPerson({ ...input, role: 'leader' }, null);
		if (!this.records.fact('timeZone')) this.records.setFact('timeZone', timeZone);
		this.records.setFact('usedKey', keyHash);
		// Only the Cloudflare account can bring someone here, and a group's only leader has no other way past a PIN they forgot.
		if (this.records.person(person).pin) this.savePin(person, null, person);
		this.addDevice(secretHash, person, about);
		return { secret };
	}

	private leaderCalled(id: string): string {
		if (this.records.person(id).role !== 'leader') throw new Refusal({ is: 'notAllowed' });
		return id;
	}

	addPerson(input: Input, by: string | null): string {
		const [name, face, role] = [readName(input), readFace(input), readRole(input)];
		const id = this.records.addPerson(name, face, role);
		this.history.add({ what: 'person added', by, person: id, details: { name, face, role } });
		return id;
	}

	/** Adds a person, when a leader asks for it. */
	async addPersonAs(by: string, input: Input): Promise<void> {
		const guess = await readGuess(input, by);
		if (readRole(input) === 'leader') this.prove(by, guess);
		this.addPerson(input, by);
	}

	private addDevice(secretHash: string, person: string | null, about: string): void {
		const device = this.records.addDevice(secretHash, person, about);
		this.history.add({ what: 'device connected', by: person, person, about: device, details: { about } });
	}

	disconnect(id: string, by: string): void {
		const device = this.records.device(id);
		if (!device) return;
		this.records.removeDevice(id);
		this.history.add({ what: 'device disconnected', by, person: device.person, about: id, details: { about: device.about } });
	}

	async invite(input: Input, by: string): Promise<{ invite: string }> {
		const invite = newSecret();
		const inviteHash = await sha256(invite);
		const person = input.person === null ? null : this.records.person(readId(input, 'person')).id;
		this.records.addInvite(inviteHash, person, Date.now() + DAY);
		this.history.add({ what: 'invite made', by, person });
		return { invite };
	}

	async join(person: PersonRow | null, input: Input, inviteHash: string): Promise<{ secret: string }> {
		const secret = newSecret();
		const secretHash = await sha256(secret);
		const about = readAbout(input);
		if (!this.records.takeInvite(inviteHash)) throw new Refusal({ is: 'key' });
		this.addDevice(secretHash, person?.id ?? null, about);
		return { secret };
	}

	/** Lets a person use a device that everyone can use, after checking their PIN if they have one. A device of their own is theirs again. */
	async tap(device: DeviceRow, input: Input): Promise<void> {
		const id = readId(input, 'person');
		const guess = 'pin' in input ? await hashPin(id, readPin(input)) : null;
		const person = this.records.person(id);
		if (person.pin) this.checkPin(person, guess);
		else if (person.role === 'leader') throw new Refusal({ is: 'needsPin' });
		if (device.person === id) this.records.setSignedOut(device.id, false);
		else this.records.setActing(device.id, id, Date.now() + STAY);
	}

	/** Refuses any guess that isn't the person's PIN. Too many wrong ones in a row make them wait. */
	private checkPin({ id, pin, pin_misses, pin_wait }: PersonRow, guess: string | null): void {
		const now = Date.now();
		if (pin_wait > now) throw new Refusal({ is: 'pinWait', until: new Date(pin_wait).toISOString() });
		if (guess !== pin) {
			const misses = pin_misses + 1;
			// One minute after the fifth wrong guess, then twice as long each time, up to an hour.
			const wait = misses > FREE_GUESSES ? now + Math.min(60, 2 ** (misses - FREE_GUESSES - 1)) * MINUTE : 0;
			this.records.setPinMisses(id, misses, wait);
			throw new Refusal(wait ? { is: 'pinWait', until: new Date(wait).toISOString() } : { is: 'wrongPin' });
		}
		this.records.setPinMisses(id, 0, 0);
	}

	/** Makes sure that whoever asks is who the device says, if they have a PIN. They may have left it open for anyone. */
	private prove(by: string, guess: string | null): void {
		const asker = this.records.person(by);
		if (asker.pin) this.checkPin(asker, guess);
	}

	/** Makes sure that the people a task names are in the group. */
	known<Details extends Pick<TaskDetails, 'reserved' | 'teamwork'>>(details: Details): Details {
		const { reserved, teamwork } = details;
		if (reserved) this.records.person(reserved);
		if (teamwork?.is === 'split' && teamwork.rest.is === 'people') for (const id of teamwork.rest.people) this.records.person(id);
		return details;
	}

	everything(): object {
		return exportAll(this.ctx.storage.sql);
	}

	/** Gives a person coins, or takes some. Nobody can end up below zero. */
	adjustCoins(id: string, amount: number, note: string | null, by: string): void {
		this.coins.add(this.records.person(id).id, amount, 'adjustment', crypto.randomUUID());
		this.history.add({ what: amount > 0 ? 'coins given' : 'coins taken', by, person: id, amount, details: { note } });
	}

	saveSettings(input: Input, by: string): void {
		const { checked, reward, timeZone } = readSettings(input);
		const isMoved = timeZone !== this.timeZone();
		this.records.setFact('checked', checked ? 'yes' : 'no');
		this.records.setFact('reward', String(reward));
		this.records.setFact('timeZone', timeZone);
		if (isMoved) this.templates.reschedule();
		this.history.add({ what: 'settings changed', by, details: { checked, reward, timeZone } });
	}

	removePerson(id: string, by: string): void {
		const { name, face } = this.records.person(id);
		// Leaders can't remove themselves, so a group always has one.
		if (id === by) throw new Refusal({ is: 'lastLeader' });
		this.tasks.freeAllOf(id, by);
		this.templates.freeAllOf(id);
		this.records.removePerson(id);
		this.pictures.forgetFace(face);
		this.history.add({ what: 'person removed', by, person: id, details: { name, coins: this.coins.balance(id) } });
	}

	/** Sets or removes a PIN, after checking the PIN of whoever asks. */
	async setPin(id: string, input: Input, by: string): Promise<void> {
		const pin = input.pin === null ? null : await hashPin(id, readPin(input));
		const guess = await readGuess(input, by);
		this.records.person(id);
		// Someone without a PIN can't prove who they are, so all they can do is choose their own.
		if (id !== by && !this.records.person(by).pin) throw new Refusal({ is: 'needsPin' });
		this.prove(by, guess);
		this.savePin(id, pin, by);
	}

	private savePin(id: string, pin: string | null, by: string): void {
		this.records.setPin(id, pin);
		this.records.endActing(id);
		this.history.add({ what: pin ? 'pin set' : 'pin removed', by, person: id });
	}

	async editPerson(input: Input, by: string): Promise<void> {
		const guess = await readGuess(input, by);
		const before = this.records.person(readId(input, 'person'));
		const [name, face, role] = [readName(input), readFace(input), readRole(input)];
		// A new leader could change the PIN of whoever left this device open.
		if (before.role === 'member' && role === 'leader') this.prove(by, guess);
		if (before.role === 'leader' && role === 'member' && this.records.leaderCount() === 1) throw new Refusal({ is: 'lastLeader' });
		this.savePerson(before, { name, face, role }, by);
		// A face without a PIN may be open on a shared device, and must not become a leader there.
		if (role !== before.role) this.records.endActing(before.id);
	}

	/** Changes someone's own picture and color. */
	setFace(person: PersonRow, face: string): void {
		const isNewPhoto = isPhoto(face.slice(1)) && face.slice(1) !== person.face.slice(1);
		if (isNewPhoto && person.role !== 'leader') throw new Refusal({ is: 'notAllowed' });
		this.savePerson(person, { name: person.name, face, role: person.role }, person.id);
	}

	private savePerson(before: PersonRow, { name, face, role }: Pick<PersonRow, 'name' | 'face' | 'role'>, by: string): void {
		this.records.editPerson(before.id, name, face, role);
		if (face.slice(1) !== before.face.slice(1)) this.pictures.forgetFace(before.face);
		this.history.add({ what: 'person edited', by, person: before.id, details: { name, face, role, was: before.name, wasRole: before.role } });
	}
}

const hashPin = (person: string, pin: string) => sha256(`${person}:${pin}`);
/** Reads what whoever asks says their own PIN is, hashed. Nothing, when they didn't say. */
const readGuess = async (input: Input, by: string) => ('yourPin' in input ? hashPin(by, readPin(input, 'yourPin')) : null);
