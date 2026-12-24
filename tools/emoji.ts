// Writes src/text/allEmoji.ts. Run it again after updating emojilib or unicode-emoji-json.

import { writeFile } from 'node:fs/promises';
import words from 'emojilib' with { type: 'json' };
import groups from 'unicode-emoji-json/data-by-group.json' with { type: 'json' };

/** Phones from before 2024 show anything newer as an empty box. */
const NEWEST = 15.1;
/** Anyone can still type it. */
const NOT_FOR_FAMILIES = '🖕';
const SKIPPED_WORDS = new Set(['with', 'of', 'and', 'the', 'shit', 'shitface', 'crap', 'sexual', 'sexy']);

const NAMES = {
	'Smileys & Emotion': 'smileys',
	'People & Body': 'people',
	'Animals & Nature': 'animals',
	'Food & Drink': 'food',
	'Travel & Places': 'travel',
	Activities: 'activities',
	Objects: 'objects',
	Symbols: 'symbols',
	Flags: 'flags',
};

/** The words for an emoji, with its name first. */
function wordsFor(emoji: string): string {
	const plain = (words[emoji] ?? []).join(' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	const found = [...new Set(plain.match(/[\p{L}\p{N}]+/gu))].filter((word) => (word.length > 1 || /\d/.test(word)) && !SKIPPED_WORDS.has(word));
	// A country's flag is named "flag" and then the country, but people look for the country.
	return (found[0] === 'flag' ? [...found.slice(1), 'flag'] : found).join(' ');
}

const lines = groups.flatMap(({ name, emojis }) => [
	`\t${NAMES[name as keyof typeof NAMES]}: [`,
	...emojis.filter(({ emoji, emoji_version }) => Number(emoji_version) <= NEWEST && emoji !== NOT_FOR_FAMILIES).map(({ emoji }) => `\t\t['${emoji}', '${wordsFor(emoji)}'],`),
	'\t],',
]);

await writeFile(
	'src/text/allEmoji.ts',
	`// tools/emoji.ts writes this file, so don't edit it by hand.

import type { Emoji } from './emoji.ts';

export const ALL_EMOJI = {
${lines.join('\n')}
} satisfies Record<string, Emoji[]>;
`,
);
