// The common emoji, each with words that find it. A task's name also suggests one by these words,
// so the most likely word comes first. `allEmoji.ts` has every emoji, with more words.

import { ALL_EMOJI } from './allEmoji.ts';

export type Emoji = [emoji: string, words: string];

export const FACES: Emoji[] = [
	['🦊', 'fox'],
	['🐶', 'dog puppy'],
	['🐱', 'cat kitten'],
	['🐼', 'panda'],
	['🦁', 'lion'],
	['🐯', 'tiger'],
	['🐸', 'frog'],
	['🐵', 'monkey'],
	['🐨', 'koala'],
	['🐻', 'bear'],
	['🐰', 'rabbit bunny'],
	['🐹', 'hamster'],
	['🐷', 'pig'],
	['🐮', 'cow'],
	['🐔', 'chicken hen'],
	['🐧', 'penguin'],
	['🦉', 'owl'],
	['🦄', 'unicorn'],
	['🐲', 'dragon'],
	['🦖', 'dinosaur'],
	['🐙', 'octopus'],
	['🦈', 'shark'],
	['🐬', 'dolphin'],
	['🐢', 'turtle'],
	['🦋', 'butterfly'],
	['🐝', 'bee'],
	['🐞', 'ladybug'],
	['🦥', 'sloth'],
	['🦔', 'hedgehog'],
	['🦝', 'raccoon'],
	['😀', 'happy smile'],
	['😎', 'cool sunglasses'],
	['🤓', 'nerd glasses'],
	['😜', 'silly wink'],
	['🥳', 'party'],
	['🤠', 'cowboy'],
	['😇', 'angel'],
	['🤖', 'robot'],
	['👽', 'alien'],
	['👻', 'ghost'],
	['🎃', 'pumpkin'],
	['🤡', 'clown'],
	['👩', 'woman mom'],
	['👨', 'man dad'],
	['👧', 'girl sister'],
	['👦', 'boy brother'],
	['👵', 'grandma'],
	['👴', 'grandpa'],
	['👸', 'princess queen'],
	['🤴', 'prince king'],
	['🥷', 'ninja'],
	['🧙', 'wizard'],
	['🧚', 'fairy'],
	['🧜', 'mermaid'],
	['🧛', 'vampire'],
	['🦸', 'superhero hero brave'],
	['🧑‍🚀', 'astronaut'],
];

export const THINGS: Emoji[] = [
	['🍽️', 'dishes dish plates dishwasher table'],
	['🧹', 'sweep broom floor tidy clean vacuum mop dust chore chores'],
	['🧽', 'wipe sponge scrub counter counters kitchen sink stove oven microwave fridge refrigerator'],
	['🧼', 'wash soap hands'],
	['🧺', 'laundry basket fold'],
	['👕', 'clothes shirt iron ironing'],
	['🧦', 'socks sock'],
	['🗑️', 'trash garbage bin bins rubbish'],
	['♻️', 'recycling recycle compost'],
	['🛏️', 'bed bedroom room sheets pillow blanket'],
	['🛁', 'bath bathroom tub'],
	['🚿', 'shower'],
	['🚽', 'toilet'],
	['🪥', 'teeth brush toothbrush floss'],
	['🪟', 'windows window curtains'],
	['🛋️', 'living couch sofa'],
	['🧸', 'toys toy teddy lego legos blocks dolls'],
	['🪴', 'plants plant'],
	['💧', 'water'],
	['🌻', 'garden flowers flower'],
	['🌿', 'weeds weed weeding'],
	['🍂', 'leaves rake gutters'],
	['🌱', 'lawn mow grass yard'],
	['❄️', 'snow shovel'],
	['🚗', 'car drive ride garage driveway'],
	['🚲', 'bike bicycle'],
	['🦮', 'walk'],
	['🥣', 'feed breakfast'],
	['🐟', 'fish aquarium'],
	['🐴', 'horse'],
	['🐦', 'bird'],
	['📬', 'mail letter'],
	['🛒', 'groceries shopping'],
	['🍳', 'cook cooking eggs'],
	['🍲', 'dinner supper soup'],
	['🥪', 'lunch sandwich lunchbox'],
	['🍪', 'cookies cookie bake snack'],
	['🎂', 'cake birthday'],
	['📚', 'books book library'],
	['📖', 'read reading bible journal'],
	['✏️', 'homework write writing school spelling'],
	['🧮', 'math'],
	['🎒', 'backpack bag pack'],
	['🎹', 'piano practice'],
	['🎸', 'guitar'],
	['🎵', 'music song sing'],
	['🎨', 'art paint draw'],
	['🏃', 'run running exercise'],
	['🏋️', 'workout gym pushups'],
	['🤸', 'stretch gymnastics trampoline cartwheel'],
	['⚽', 'soccer ball sport'],
	['🏀', 'basketball'],
	['🏊', 'swim swimming pool'],
	['👶', 'baby babysit'],
	['💊', 'medicine vitamins pills'],
	['🔧', 'fix repair tool drill'],
	['🔨', 'build hammer'],
	['💡', 'light lights idea'],
	['💻', 'computer laptop work'],
	['📧', 'email'],
	['📞', 'call phone'],
	['📝', 'note list report'],
	['📅', 'plan calendar meeting'],
	['📦', 'package box boxes'],
	['🍿', 'movie popcorn film'],
	['📺', 'tv television show netflix youtube'],
	['🎮', 'game games gaming video xbox nintendo minecraft roblox'],
	['📱', 'screen tablet ipad'],
	['🎲', 'board dice'],
	['🧩', 'puzzle'],
	['🍦', 'ice cream popsicle'],
	['🍕', 'pizza'],
	['🍔', 'burger'],
	['🍟', 'fries'],
	['🍗', 'nuggets wings'],
	['🌮', 'tacos taco nachos'],
	['🍣', 'sushi'],
	['🍩', 'donut'],
	['🍫', 'chocolate brownie brownies'],
	['🍬', 'candy sweets gum'],
	['🥤', 'soda drink slushie smoothie'],
	['🧋', 'boba tea'],
	['☕', 'coffee'],
	['🧑‍🍳', 'restaurant out'],
	['🌙', 'late stay bedtime night pajamas'],
	['😴', 'sleep nap'],
	['⏰', 'early wake alarm time'],
	['🛌', 'sleepover'],
	['👯', 'friend friends playdate'],
	['🎉', 'party celebrate'],
	['🎁', 'surprise gift present'],
	['💵', 'money cash dollar dollars allowance savings'],
	['🏖️', 'beach'],
	['🏞️', 'park'],
	['🦒', 'zoo'],
	['🎢', 'amusement coaster'],
	['🎳', 'bowling'],
	['🏕️', 'camping camp'],
	['🎣', 'fishing'],
	['⛸️', 'skating skate'],
	['🛍️', 'shop mall'],
	['👟', 'shoes shoe'],
	['💅', 'nails'],
	['💇', 'haircut hair'],
	['🎟️', 'ticket pass'],
	['👑', 'choose pick day'],
	['🏆', 'win trophy'],
	['⭐', 'star'],
	['❤️', 'heart love kind kindness help share'],
	['🙏', 'pray thank'],
	['🔥', 'fire'],
	['🚀', 'rocket launch ship'],
];

export type Category = 'common' | keyof typeof ALL_EMOJI;

/** The categories to browse, in order, each with the emoji that stands for it. */
export const CATEGORIES: [category: Category, icon: string][] = [
	['common', '⭐'],
	['smileys', '😀'],
	['people', '👋'],
	['animals', '🐶'],
	['food', '🍎'],
	['activities', '⚽'],
	['travel', '🚗'],
	['objects', '💡'],
	['symbols', '❤️'],
	['flags', '🏁'],
];

const COMMON = [...THINGS, ...FACES];

/** Makes "dishes" and "dish", "puppies" and "puppy", or "swimming" and "swim" the same. */
const rootOf = (word: string) =>
	word
		.replace(/^(.{3,}?)(es|e|s|ing|ed)$/, '$1')
		.replace(/y$/, 'i')
		.replace(/(.)\1$/, '$1');

interface Word {
	word: string;
	root: string;
}
const wordsIn = (text: string): Word[] => (text.match(/[\p{L}\p{N}]+/gu) ?? []).map((word) => ({ word, root: rootOf(word) }));

function indexAll() {
	const all = new Map(COMMON);
	for (const [emoji, words] of Object.values(ALL_EMOJI).flat()) all.set(emoji, `${all.get(emoji) ?? ''} ${words}`);
	const entries = [...all].map(([emoji, words]) => ({ emoji, words: wordsIn(words) }));
	return { entries, known: entries.flatMap(({ words }) => words) };
}
let index: ReturnType<typeof indexAll> | undefined;

/** Whether two words differ by one letter that is missing, extra, wrong, or swapped with the next. */
function isOneSlipAway(one: string, other: string): boolean {
	if (Math.abs(one.length - other.length) > 1) return false;
	const withOneCut = (word: string) => [word, ...Array.from(word, (_, at) => word.slice(0, at) + word.slice(at + 1))];
	const cuts = new Set(withOneCut(one));
	return withOneCut(other).some((cut) => cuts.has(cut));
}

/** How well a word fits what someone typed, from 0 to 3. */
function fit(known: Word, typed: Word): number {
	if (known.word === typed.word) return 3;
	if (known.root === typed.root) return 2;
	return known.word.startsWith(typed.word) ? 1 : 0;
}

/** Finds emoji by the words for them, with the best matches first. */
export function findEmoji(search: string): string[] {
	const { entries, known } = (index ??= indexAll());
	const typed = wordsIn(search.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()).map((one) => {
		if (one.word.length < 4 || known.some((other) => fit(other, one))) return one;
		return known.find((other) => isOneSlipAway(other.word, one.word)) ?? one;
	});

	// Matching more of the typed words comes first, then matching them better, and then matching a word that is
	// nearer the front, because an emoji's name comes before the words that are only about it.
	const score = (words: Word[], one: Word) =>
		Math.max(...words.map((word, at) => (fit(word, one) ? 100 + 5 * fit(word, one) - Math.min(at, 4) : 0)));
	return entries
		.map(({ emoji, words }) => ({ emoji, score: typed.reduce((sum, one) => sum + score(words, one), 0) }))
		.filter(({ score }) => score > 0)
		.sort((one, other) => other.score - one.score)
		.map(({ emoji }) => emoji);
}

/** Guesses an emoji from what something is called. The one that matches the most words wins. */
export function suggestEmoji(title: string): string | null {
	const said = new Set(title.toLowerCase().match(/\p{L}+/gu) ?? []);
	let best: string | null = null;
	let most = 0;
	for (const [emoji, words] of COMMON) {
		const matches = words.split(' ').filter((word) => said.has(word)).length;
		if (matches > most) [best, most] = [emoji, matches];
	}
	return best;
}
