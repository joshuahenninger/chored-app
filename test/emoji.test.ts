import { expect, test } from 'vitest';
import { ALL_EMOJI } from '../src/text/allEmoji.ts';
import { FACES, findEmoji, suggestEmoji, THINGS } from '../src/text/emoji.ts';

const first = (...searches: string[]) => searches.map((search) => findEmoji(search)[0]);

test('many different words find the same emoji', () => {
	for (const word of ['broom', 'sweep', 'vacuum', 'mop', 'dust', 'cleaning', 'chores']) expect(findEmoji(word), word).toContain('🧹');
	for (const word of ['money', 'cash', 'dollar', 'allowance', 'savings', 'bill']) expect(findEmoji(word), word).toContain('💵');
});

test('emoji that are not common ones are found too', () => {
	expect(first('broccoli', 'rainbow', 'thumbs up', 'mexico')).toEqual(['🥦', '🌈', '👍', '🇲🇽']);
});

test('an emoji named by the word comes before ones that are only about it', () => {
	expect(first('car', 'heart', 'apple', 'football', 'sun', 'cat')).toEqual(['🚗', '❤️', '🍎', '🏈', '☀️', '🐱']);
});

test('the start of a word is enough', () => {
	expect(first('wiz', 'dino', 'broc')).toEqual(['🧙', '🦖', '🥦']);
});

test('words can be in any order, and the emoji that matches the most of them is first', () => {
	expect(first('wash dishes', 'dishes wash', 'cream ice')).toEqual(['🍽️', '🍽️', '🍦']);
	expect(findEmoji('feed the hamster').slice(0, 2)).toEqual(['🥣', '🐹']);
});

test('other forms, accents, capitals, and small misspellings still match', () => {
	expect(first('dogs', 'puppies', 'swimming', 'vacuuming', 'Piñata', 'PIZZA')).toEqual(['🐶', '🐶', '🏊', '🧹', '🪅', '🍕']);
	expect(first('brocoli', 'garbge', 'gutiar', 'pizzza')).toEqual(['🥦', '🗑️', '🎸', '🍕']);
});

test('nothing is found for something that is not a word', () => {
	expect(['zzqqxyzt', '!!', ' '].map(findEmoji)).toEqual([[], [], []]);
});

test('every common emoji is in a category, and no emoji is listed twice', () => {
	const all = Object.values(ALL_EMOJI).flat().map(([emoji]) => emoji);
	expect(all.length).toBeGreaterThan(1800);
	expect(new Set(all).size).toBe(all.length);
	expect([...FACES, ...THINGS].map(([emoji]) => emoji).filter((emoji) => !all.includes(emoji))).toEqual([]);
});

test('a name suggests only a common emoji, and only by a word that it has', () => {
	expect(['Vacuum the stairs', 'Dishes', 'Feed the cat', 'Eat broccoli', 'Pizza night'].map(suggestEmoji)).toEqual(['🧹', '🍽️', '🥣', null, '🍕']);
});
