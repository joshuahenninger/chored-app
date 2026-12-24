import { afterEach, beforeEach, expect, test } from 'vitest';
import { firstEmoji } from '../shared/emoji.ts';
import { startFamily } from './family.ts';

const DAY = 86_400_000;
let family: Awaited<ReturnType<typeof startFamily>>;
beforeEach(async () => {
	family = await startFamily();
});
afterEach(() => family.cloudflare.stop());

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const upload = async (secret = family.dad, bytes = JPEG) => family.call(secret, 'POST /pictures', { data: bytes.toString('base64') });
const add = async (): Promise<string> => (await upload()).body.picture;
const look = (picture: string) => family.cloudflare.group(`/pictures/${picture.replace(/^\d?pic:/, '')}`);
const DISHES = { title: 'Dishes', icon: null, note: null, reward: 5, checked: true, due: null, minutes: null, reserved: null };

test('a photo comes back as it was sent, to anyone with its address', async () => {
	const photo = await look(await add());
	expect(photo.headers.get('content-type')).toBe('image/jpeg');
	expect(Buffer.from(await photo.arrayBuffer())).toEqual(JPEG);
	expect((await look('pic:made-up-address-that-is-long')).status).toBe(404);
});

test('only leaders can add photos, and only small JPEGs', async () => {
	const phone = await family.connect((await family.add('Sam')).id);
	expect((await upload(phone)).status).toBe(403);
	expect((await upload('made-up')).status).toBe(401);
	expect((await upload(family.dad, Buffer.from('<svg onload="alert(1)">'))).status).toBe(400);
	expect((await upload(family.dad, Buffer.concat([JPEG, Buffer.alloc(100_000)]))).status).toBe(400);
	expect((await family.call(family.dad, 'POST /pictures', { data: 'not base64!' })).status).toBe(400);
});

test('a face photo is deleted when the person changes it or leaves', async () => {
	const sam = { name: 'Sam', role: 'member' };
	const [first, second] = [await add(), await add()];
	const { people } = await family.lead('POST /people', { ...sam, face: `2${first}` });
	const person = people[1]?.id;
	expect(people[1]?.face).toBe(`2${first}`);
	await family.lead('POST /people/edit', { ...sam, person, face: `3${first}` });
	expect((await look(first)).status).toBe(200);
	await family.lead('POST /people/edit', { ...sam, person, face: `2${second}` });
	expect([(await look(first)).status, (await look(second)).status]).toEqual([404, 200]);
	await family.lead('POST /people/remove', { person });
	expect((await look(second)).status).toBe(404);
});

test('photos that nothing uses are deleted after a day', async () => {
	const [used, unused] = [await add(), await add()];
	await family.lead('POST /tasks', { ...DISHES, icon: used });
	await add();
	expect((await look(unused)).status).toBe(200);
	await family.cloudflare.skipAhead(2 * DAY);
	await add();
	expect([(await look(used)).status, (await look(unused)).status]).toEqual([200, 404]);
});

test('one emoji is found whole, however many characters it takes', () => {
	expect(['🧹', 'the 👨‍👩‍👧‍👦 family', '🇺🇸', '👍🏽👍', 'none', ''].map(firstEmoji)).toEqual(['🧹', '👨‍👩‍👧‍👦', '🇺🇸', '👍🏽', null, null]);
});
