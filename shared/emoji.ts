const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
/** The longest real ones, such as a family of four with skin tones, are shorter. */
const LONGEST = 40;

/** The first emoji in some text. One emoji can be many characters. */
export function firstEmoji(text: string): string | null {
	for (const { segment } of new Intl.Segmenter().segment(text)) {
		if (EMOJI.test(segment) && segment.length <= LONGEST) return segment;
	}
	return null;
}
