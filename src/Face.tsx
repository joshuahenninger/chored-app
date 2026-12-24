import { useState } from 'react';
import { en as text } from './text/en.ts';

const COLORS = ['#ffb84d', '#7ed0a7', '#8db8ff', '#f59ab5', '#c3a4f7', '#ff9478', '#6fd3dc', '#d8d36a', '#e6b08a', '#b4c2d3'];

const INK = { fill: 'none', stroke: '#2c2440', strokeWidth: 4, strokeLinecap: 'round' as const };

const EYES = [
	<path key="dots" {...INK} strokeWidth={9} d="M36 48h.1M64 48h.1" />,
	<path key="happy" {...INK} d="M29 50q7-9 14 0M57 50q7-9 14 0" />,
	<path key="wink" {...INK} d="M29 48h14M64 48h.1" />,
	<g key="wide" fill="#fff" stroke="#2c2440" strokeWidth={3}>
		<circle cx={36} cy={47} r={8} />
		<circle cx={64} cy={47} r={8} />
		<path {...INK} strokeWidth={7} d="M37 48h.1M65 48h.1" />
	</g>,
	<path key="glasses" {...INK} strokeWidth={3} d="M26 47a10 10 0 1 0 20 0a10 10 0 1 0-20 0M54 47a10 10 0 1 0 20 0a10 10 0 1 0-20 0M46 46h8M36 48h.1M64 48h.1" />,
];

const MOUTHS = [
	<path key="smile" {...INK} d="M36 66q14 13 28 0" />,
	<path key="grin" fill="#fff" stroke="#2c2440" strokeWidth={3} strokeLinejoin="round" d="M35 64h30q-3 16-15 16t-15-16z" />,
	<circle key="oh" cx={50} cy={70} r={6} fill="#2c2440" />,
	<path key="smirk" {...INK} d="M40 71q12 3 21-7" />,
	<path key="tongue" fill="#f2607d" stroke="#2c2440" strokeWidth={3} strokeLinejoin="round" d="M36 66h28M50 66v6m-7-6v6a7 7 0 0 0 14 0v-6" />,
];

const TOPS = [
	null,
	<path key="hair" {...INK} strokeWidth={5} d="M42 14q2-9-6-11M50 13V1M58 14q-2-9 6-11" />,
	<path key="ears" fill="#2c2440" d="M13 34 14 4l24 13zM87 34 86 4 62 17z" />,
	<path key="crown" fill="#ffd84d" stroke="#2c2440" strokeWidth={3} strokeLinejoin="round" d="M29 21 26 1l13 10L50 0l11 11L74 1l-3 20z" />,
	<path key="cap" fill="#5b4bd1" stroke="#2c2440" strokeWidth={3} strokeLinejoin="round" d="M17 31a33 27 0 0 1 66 0h13q0 5-8 5H17z" />,
];

const part = <Part,>(parts: Part[], digit: string | undefined) => parts[Number(digit) % parts.length];

/** Draws a face from its four digits. The name next to it says whose it is. */
export function Face({ face, size = 56 }: { face: string; size?: number }) {
	return (
		<svg viewBox="-2 -4 104 106" width={size} height={size} aria-hidden="true" className="face">
			<circle cx={50} cy={53} r={44} fill={part(COLORS, face[0])} />
			{part(TOPS, face[3])}
			{part(EYES, face[1])}
			{part(MOUTHS, face[2])}
		</svg>
	);
}

/** Four random digits. */
export const randomFace = () => String(crypto.getRandomValues(new Uint32Array(1))[0]).padStart(4, '0').slice(-4);

export function FacePicker({ face, onPick }: { face: string; onPick: (face: string) => void }) {
	const [choices, setChoices] = useState(() => [face, ...Array.from({ length: 7 }, randomFace)]);
	return (
		<fieldset>
			<legend>{text.person.face}</legend>
			<div className="faces">
				{choices.map((choice, index) => (
					// The same face can come up twice, so its place is part of its key.
					<label key={`${index}-${choice}`}>
						<input type="radio" name="face" checked={choice === face} onChange={() => onPick(choice)} aria-label={text.person.faceNumber(index + 1)} />
						<Face face={choice} />
					</label>
				))}
			</div>
			<button type="button" className="plain" onClick={() => setChoices([face, ...Array.from({ length: 7 }, randomFace)])}>
				{text.person.moreFaces}
			</button>
		</fieldset>
	);
}
