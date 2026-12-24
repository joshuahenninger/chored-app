import { DurableObject } from 'cloudflare:workers';
import type { GroupProblem, GroupView, InviteView } from '../shared/api.ts';
import { newSecret, sha256 } from '../shared/secrets.ts';
import { type Input, readAbout, readFace, readId, readName, readPin, readRole } from './input.ts';
import { type DeviceRow, type PersonRow, Records, showPerson } from './records.ts';
import { Refusal } from './refusal.ts';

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
/** How long a shared device stays with the person who tapped, after the last thing they did. */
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
	pinWait: 429,
};

/** Who is asking. The group works this out from the secret in each request. */
type Caller =
	| { is: 'setup' }
	| { is: 'invite'; person: PersonRow | null }
	| { is: 'faces'; device: DeviceRow }
	| { is: 'person'; device: DeviceRow; person: PersonRow };
type CallerWho<Is extends Caller['is']> = Extract<Caller, { is: Is }>;

/** Does one thing. When it returns nothing, the answer is the caller's new view. */
type Route = (group: Group, caller: Caller, input: Input, secretHash: string) => unknown;

function only<Is extends Caller['is']>(is: Is, run: (group: Group, caller: CallerWho<Is>, input: Input, secretHash: string) => unknown): Route {
	return (group, caller, input, secretHash) => {
		if (caller.is !== is) throw new Refusal({ is: 'notAllowed' });
		return run(group, caller as CallerWho<Is>, input, secretHash);
	};
}

function leader(run: (group: Group, input: Input) => unknown): Route {
	return only('person', (group, { person }, input) => {
		if (person.role !== 'leader') throw new Refusal({ is: 'notAllowed' });
		return run(group, input);
	});
}

const ROUTES: Record<string, Route> = {
	'GET /group': () => undefined,
	'POST /claim': only('setup', (group, _, input, secretHash) => group.claim(input, secretHash)),
	'GET /invite': only('invite', (_, { person }): InviteView => ({ person: person && showPerson(person) })),
	'POST /join': only('invite', (group, { person }, input, secretHash) => group.join(person, input, secretHash)),
	'POST /tap': only('faces', (group, { device }, input) => group.tap(device, input)),
	'POST /leave': only('person', (group, { device }) => group.records.setActing(device.id, null, 0)),
	'POST /pin': only('person', (group, { device, person }, input) => {
		// Anyone can tap a face that has no PIN, so a shared device can't be where one is chosen.
		if (!device.person) throw new Refusal({ is: 'notAllowed' });
		return group.setPin(person.id, input);
	}),
	'POST /people': leader((group, input) => void group.records.addPerson(readName(input), readFace(input), readRole(input))),
	'POST /people/edit': leader((group, input) => group.editPerson(input)),
	'POST /people/pin': leader((group, input) => group.setPin(readId(input, 'person'), input)),
	'POST /invites': leader((group, input) => group.invite(input)),
	'POST /devices/disconnect': leader((group, input) => group.records.removeDevice(readId(input, 'device'))),
};

/** One group's people, devices and rules. */
export class Group extends DurableObject<Env> {
	readonly records = new Records(this.ctx.storage.sql);

	override async fetch(request: Request): Promise<Response> {
		const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: { ...CORS, 'cache-control': 'no-store' } });
		try {
			const secretHash = await sha256(request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '');
			const input: unknown = request.method === 'POST' ? await request.json().catch(() => null) : {};
			const caller = this.identify(secretHash);
			const route = ROUTES[`${request.method} ${new URL(request.url).pathname}`];
			if (!route) throw new Refusal({ is: 'route' });
			if (typeof input !== 'object' || !input) throw new Refusal({ is: 'input' });
			const result = await route(this, caller, input as Input, secretHash);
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
			if (device.person) return { is: 'person', device, person: this.records.person(device.person) };
			if (!device.acting || device.acting_until < now) return { is: 'faces', device };
			this.records.setActing(device.id, device.acting, now + STAY);
			return { is: 'person', device, person: this.records.person(device.acting) };
		}
		const invite = this.records.invite(secretHash, now);
		if (invite) return { is: 'invite', person: invite.person ? this.records.person(invite.person) : null };
		if (secretHash === this.env.LEADER_KEY_HASH && secretHash !== this.records.fact('usedKey')) return { is: 'setup' };
		throw new Refusal({ is: 'key' });
	}

	private view(caller: Caller): GroupView {
		const people = this.records.people();
		switch (caller.is) {
			case 'setup':
				return { is: 'setup', leaders: people.filter(({ role }) => role === 'leader') };
			case 'faces':
				return { is: 'faces', people };
			case 'person': {
				const { device, person } = caller;
				const view: GroupView = { is: 'person', you: showPerson(person), isShared: !device.person, people };
				return person.role === 'leader' ? { ...view, devices: this.records.devices(device.id) } : view;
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
		const person = 'person' in input ? this.leaderCalled(readId(input, 'person')) : this.records.addPerson(readName(input), readFace(input), 'leader');
		this.records.setFact('usedKey', keyHash);
		this.records.addDevice(secretHash, person, about);
		return { secret };
	}

	private leaderCalled(id: string): string {
		if (this.records.person(id).role !== 'leader') throw new Refusal({ is: 'notAllowed' });
		return id;
	}

	async invite(input: Input): Promise<{ invite: string }> {
		const invite = newSecret();
		const inviteHash = await sha256(invite);
		const person = input.person === null ? null : this.records.person(readId(input, 'person')).id;
		this.records.addInvite(inviteHash, person, Date.now() + DAY);
		return { invite };
	}

	async join(person: PersonRow | null, input: Input, inviteHash: string): Promise<{ secret: string }> {
		const secret = newSecret();
		const secretHash = await sha256(secret);
		const about = readAbout(input);
		if (!this.records.takeInvite(inviteHash)) throw new Refusal({ is: 'key' });
		this.records.addDevice(secretHash, person?.id ?? null, about);
		return { secret };
	}

	/** Lets a person use a shared device, after checking their PIN if they have one. */
	async tap(device: DeviceRow, input: Input): Promise<void> {
		const id = readId(input, 'person');
		const guess = 'pin' in input ? await hashPin(id, readPin(input)) : null;
		const person = this.records.person(id);
		const now = Date.now();
		if (person.pin) {
			if (person.pin_wait > now) throw new Refusal({ is: 'pinWait', until: new Date(person.pin_wait).toISOString() });
			if (guess !== person.pin) {
				const misses = person.pin_misses + 1;
				// One minute after the fifth wrong guess, then twice as long each time, up to an hour.
				const wait = misses > FREE_GUESSES ? now + Math.min(60, 2 ** (misses - FREE_GUESSES - 1)) * MINUTE : 0;
				this.records.setPinMisses(id, misses, wait);
				throw new Refusal(wait ? { is: 'pinWait', until: new Date(wait).toISOString() } : { is: 'wrongPin' });
			}
			this.records.setPinMisses(id, 0, 0);
		} else if (person.role === 'leader') {
			throw new Refusal({ is: 'needsPin' });
		}
		this.records.setActing(device.id, id, now + STAY);
	}

	async setPin(id: string, input: Input): Promise<void> {
		const pin = input.pin === null ? null : await hashPin(id, readPin(input));
		this.records.person(id);
		this.records.setPin(id, pin);
		this.records.endActing(id);
	}

	editPerson(input: Input): void {
		const before = this.records.person(readId(input, 'person'));
		const [name, face, role] = [readName(input), readFace(input), readRole(input)];
		if (before.role === 'leader' && role === 'member' && this.records.leaderCount() === 1) throw new Refusal({ is: 'lastLeader' });
		this.records.editPerson(before.id, name, face, role);
		// A face without a PIN may be open on a shared device, and must not become a leader there.
		if (role !== before.role) this.records.endActing(before.id);
	}
}

const hashPin = (person: string, pin: string) => sha256(`${person}:${pin}`);
