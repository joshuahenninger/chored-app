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

test('everyone can change their own picture and color, on their own device and on a shared one', async () => {
	const sam = await family.add('Sam');
	const [phone, tablet] = [await family.connect(sam.id), await family.connect(null)];
	expect((await family.call(phone, 'POST /face', { face: '4🐙' })).body).toMatchObject({ picksFace: true, you: { name: 'Sam', face: '4🐙', role: 'member' } });
	expect((await family.lead('GET /group')).people).toMatchObject([{ name: 'Dad', face: '0🦊' }, { name: 'Sam', face: '4🐙' }]);

	expect((await family.call(tablet, 'POST /face', { face: '5🐙' })).status).toBe(403);
	await family.call(tablet, 'POST /tap', { person: sam.id });
	// Naming someone else changes nothing about them.
	expect((await family.call(tablet, 'POST /face', { face: '5🐙', person: family.dad })).body.people).toMatchObject([{ face: '0🦊' }, { face: '5🐙' }]);

	for (const face of ['5', '🐙', '5two', '5🐙🐙', '']) expect([face, (await family.call(phone, 'POST /face', { face })).status]).toEqual([face, 400]);
	const [newest] = (await family.call(family.dad, 'GET /history')).body;
	expect(newest).toMatchObject({ is: 'personEdited', person: 'Sam', by: null });
});

test('members keep a photo that a leader gave them, and cannot take any other', async () => {
	const [theirs, tasks] = [await add(), await add()];
	const { people } = await family.lead('POST /people', { name: 'Sam', role: 'member', face: `2${theirs}` });
	await family.lead('POST /tasks', { ...DISHES, icon: tasks });
	const phone = await family.connect(people[1]?.id ?? '');
	const change = async (picture: string, secret = phone) => (await family.call(secret, 'POST /face', { face: `3${picture}` })).status;

	expect([await change(tasks), await change(theirs)]).toEqual([403, 200]);
	expect((await look(theirs)).status).toBe(200);
	expect(await change('🐙')).toBe(200);
	expect([(await look(theirs)).status, (await look(tasks)).status]).toEqual([404, 200]);
	expect(await change(await add(), family.dad)).toBe(200);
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
