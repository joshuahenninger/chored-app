import type { LeaderView, Person, PersonView } from '../shared/api.ts';
import { sha256 } from '../shared/secrets.ts';
import { startFakeCloudflare } from './fakeCloudflare.ts';

export type Lead = PersonView & { lead: LeaderView };

/** Dad's PIN, once he has one. */
export const DADS_PIN = '2468';

/** A new group with one leader, Dad, on his laptop. */
export async function startFamily() {
	const cloudflare = await startFakeCloudflare();

	async function call(secret: string | undefined, route: string, input: object = {}) {
		const [method = '', path = ''] = route.split(' ');
		const response = await cloudflare.group(path, {
			method,
			headers: secret ? { authorization: `Bearer ${secret}` } : {},
			...(method === 'POST' ? { body: JSON.stringify(input) } : {}),
		});
		return { status: response.status, body: (await response.json()) as any };
	}

	await cloudflare.install(await sha256('leader-key'));
	const dad: string = (await call('leader-key', 'POST /claim', { name: 'Dad', face: '0🦊', about: 'Laptop', timeZone: 'America/Denver' })).body.secret;
	const lead = async (route: string, input?: object): Promise<Lead> => (await call(dad, route, input)).body;
	const invite = async (person: string | null): Promise<string> => (await call(dad, 'POST /invites', { person })).body.invite;

	return {
		cloudflare,
		call,
		dad,
		/** Asks as Dad. */
		lead,
		invite,
		async add(name: string, role = 'member'): Promise<Person> {
			const { people } = await lead('POST /people', { name, face: '1🐸', role });
			return people.at(-1) as Person;
		},
		/** Gives someone a PIN as Dad, who needs one of his own for that. */
		async givePin(person: string, pin: string): Promise<void> {
			await lead('POST /pin', { pin: DADS_PIN, yourPin: DADS_PIN });
			await lead('POST /people/pin', { person, pin, yourPin: DADS_PIN });
		},
		/** Connects a device to a person, or a shared one to nobody, and returns its secret. */
		connect: async (person: string | null): Promise<string> => (await call(await invite(person), 'POST /join', { about: 'Phone' })).body.secret,
		/** Turns notifications on for a device, and returns the address they go to. */
		async notify(secret: string, service?: string): Promise<string> {
			const address = cloudflare.push.subscribe((await call(secret, 'GET /push/key')).body.key, service);
			await call(secret, 'POST /push', address);
			return address.endpoint;
		},
		/** Opens a live connection, and returns what it gets. */
		async watch(secret: string) {
			const { status, webSocket } = await cloudflare.group('/live', { headers: { upgrade: 'websocket', 'sec-websocket-protocol': `chored, ${secret}` } });
			const views: any[] = [];
			webSocket?.addEventListener('message', ({ data }) => views.push(JSON.parse(String(data))));
			webSocket?.accept();
			return { status, views };
		},
	};
}
