const INK = '#6b3d00';
const EDGE = '#cf8508';

export type Mood = 'smile' | 'wink' | 'cheer' | 'asleep';

const ARMS_AND_LEGS = {
	still: 'M7 50L-8 66M73 50L88 66M29 78V99H21M51 78V99H59',
	up: 'M7 34L-12 8M73 34L92 8M28 78L20 98H12M52 78L60 98H68',
};

function Eyes({ mood }: { mood: Mood }) {
	if (mood === 'asleep') return <path d="M23 34q6 6 12 0M45 34q6 6 12 0" fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />;
	return (
		<>
			{(mood === 'wink' ? [29] : [29, 51]).map((x) => (
				<g key={x}>
					<ellipse cx={x} cy={31} rx={5.4} ry={7.4} fill={INK} />
					<circle cx={x + 2} cy={28} r={2.2} fill="#fff" />
				</g>
			))}
			{mood === 'wink' && <path d="M45.500 32.500q6-6.500 12 0" fill="none" stroke={INK} strokeWidth={4.8} strokeLinecap="round" />}
		</>
	);
}

function Mouth({ mood }: { mood: Mood }) {
	if (mood === 'asleep') return <ellipse cx={40} cy={51} rx={4} ry={5} fill={INK} />;
	if (mood === 'smile') return <path d="M27 45.500q12.500 13 26 0" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />;
	return (
		<>
			<path d="M24.500 43Q40 48 55.500 43 54.500 62.500 40 62.500 25.500 62.500 24.500 43Z" fill={INK} />
			<path d="M30.500 57.500q9.500-7.500 19 0-3.500 5-9.500 5t-9.500-5Z" fill="#ff7d6b" />
		</>
	);
}

/** Chored's coin character. It is only a picture, so the words near it have to say what it means. */
export function Buddy({ mood, size, hasBody = false }: { mood: Mood; size: string; hasBody?: boolean }) {
	return (
		<svg className="buddy" viewBox={hasBody ? '-22 -4 124 110' : '2 0 76 84'} style={{ width: size }} aria-hidden="true">
			{hasBody && <path d={ARMS_AND_LEGS[mood === 'cheer' ? 'up' : 'still']} fill="none" stroke={EDGE} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />}
			<circle cx={40} cy={46} r={36} fill={EDGE} />
			<path d="M73.400 51.500v8M68.400 60.200v8M61.200 67.100v8M52.300 71.800v8M40 74v8M27.700 71.800v8M18.800 67.100v8M11.600 60.200v8M6.600 51.500v8" stroke="#9c5f00" strokeWidth={2.4} />
			<circle cx={40} cy={38} r={36} fill="#ffc53d" />
			<circle cx={40} cy={38} r={30.5} fill="none" stroke="#ffe08f" strokeWidth={3.4} />
			<g fill="#ff9d5c" opacity={0.8}>
				<circle cx={19.5} cy={45} r={4.6} />
				<circle cx={60.5} cy={45} r={4.6} />
			</g>
			<Eyes mood={mood} />
			<Mouth mood={mood} />
		</svg>
	);
}
