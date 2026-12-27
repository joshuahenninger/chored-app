interface Metal {
	face: string;
	edge: string;
	ridge: string;
	light: string;
	shade: string;
	ink: string;
	cheek: string;
}

export const GOLD: Metal = { face: '#ffc53d', edge: '#cf8508', ridge: '#9c5f00', light: '#ffe08f', shade: '#f2ae27', ink: '#6b3d00', cheek: '#f7953f' };
export const SILVER: Metal = { face: '#d6deea', edge: '#8191a8', ridge: '#5a6a81', light: '#ffffff', shade: '#b3c0d2', ink: '#34425a', cheek: '#ee8fa0' };

/** A blank coin about 200 across, with the middle of its front at 0 0. */
export function Blank({ metal }: { metal: Metal }) {
	return (
		<g fill="none" strokeLinecap="round">
			<path d="M101.7 20C101.7 55.4 81.6 87.5 50.7 105.2C19.7 122.9-17.6 122.7-48.6 105C-79.5 87.3-100.2 55.4-100.2 20C-100.2-15.4-79.9-48-49-65.7C-18-83.4 19.9-83.1 50.8-65.4C81.7-47.7 101.7-15.4 101.7 20Z" fill={metal.edge} />
			<path d="M96 28v13M88 49v15M75 69v12M58 84v14M35 96v13M12 102v15M-12 102v12M-37 96v14M-58 84v13M-76 68v15M-88 49v12M-96 28v14" stroke={metal.ridge} strokeWidth={5} />
			<path d="M101.3 0C101.3 35.2 80.7 67.3 49.7 84.8C18.8 102.4-19 102.8-50 85.3C-80.9 67.7-100.7 35.2-100.7 0C-100.7-35.2-81.3-68.3-50.3-85.9C-19.4-103.4 18-101.1 49-83.5C79.9-65.9 101.3-35.2 101.3 0Z" fill={metal.face} />
			<path d="M-84 14Q-90-30-58-62Q-30-88 8-86M28-82Q34-80 38-78" stroke={metal.light} strokeWidth={8} />
			<path d="M85 6Q84 50 46 74Q22 88-6 86" stroke={metal.shade} strokeWidth={8} />
		</g>
	);
}

type Look = 'smile' | 'laugh' | 'asleep';

function Eyes({ look, ink }: { look: Look; ink: string }) {
	if (look === 'laugh') return <path d="M-41-14Q-27-38-12-15M11-17Q26-41 41-18" stroke={ink} strokeWidth={11} />;
	if (look === 'asleep') return <path d="M-41-17Q-27-1-13-17M12-20Q26-4 40-20" stroke={ink} strokeWidth={10} />;
	return (
		<>
			<ellipse cx={-25} cy={-18} rx={12.5} ry={19.5} fill={ink} />
			<ellipse cx={24} cy={-21} rx={13} ry={20.5} fill={ink} />
			<g fill="#fff">
				<circle cx={-20} cy={-26} r={4.6} />
				<circle cx={29} cy={-29} r={4.8} />
			</g>
		</>
	);
}

/** A coin with a face. `x` and `y` are the middle of it, and `size` is its radius. */
export function Character({ metal, look, x, y, size, turn }: { metal: Metal; look: Look; x: number; y: number; size: number; turn: number }) {
	return (
		<g className="character">
			<g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size / 100})`} fill="none" strokeLinecap="round">
				<Blank metal={metal} />
				<path d="M-62 10l-5 9M-51 12l-5 9M60 6l5 9M49 9l5 9" stroke={metal.cheek} strokeWidth={5.5} />
				<Eyes look={look} ink={metal.ink} />
				{look === 'asleep' ? (
					<ellipse cx={3} cy={30} rx={11} ry={13} fill={metal.ink} />
				) : (
					<>
						<path d="M-44 15Q2 31 47 11Q46 63 5 65Q-37 65-44 15Z" fill={metal.ink} />
						<path d="M-24 54Q2 34 32 51Q22 65 5 65Q-14 65-24 54Z" fill="#ff7d6b" />
					</>
				)}
			</g>
		</g>
	);
}

/** Where a coin is in a pose: its look, x, y, radius, and turn. */
type Spot = [Look, number, number, number, number];

const POSES = {
	together: { box: '58 58 292 212', gold: ['laugh', 162, 156, 88, -7], silver: ['smile', 292, 208, 46, 10] },
	cheer: { box: '24 36 356 238', gold: ['laugh', 160, 142, 84, -14], silver: ['laugh', 304, 126, 46, 14] },
	asleep: { box: '24 36 356 238', gold: ['asleep', 162, 156, 88, 5], silver: ['asleep', 284, 207, 46, -20] },
	rolling: { box: '24 36 356 238', gold: ['smile', 174, 156, 88, 18], silver: ['smile', 328, 208, 46, 20] },
} satisfies Record<string, { box: string; gold: Spot; silver: Spot }>;

const stand = (metal: Metal, [look, x, y, size, turn]: Spot) => <Character metal={metal} look={look} x={x} y={y} size={size} turn={turn} />;

/** Chored's two coin characters, a big gold one and a little silver one. They are only a picture, so the words near them have to say what it means. */
export function Buddies({ pose, size }: { pose: keyof typeof POSES; size: string }) {
	const { box, gold, silver } = POSES[pose];
	return (
		<svg className="buddies" viewBox={box} style={{ width: size }} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			{pose !== 'together' && (
				<g fill="#1c4f93" fillOpacity={0.16}>
					<ellipse cx={gold[1]} cy={264} rx={72} ry={8} />
					<ellipse cx={silver[1]} cy={264} rx={38} ry={8} />
				</g>
			)}
			{pose === 'asleep' && <path d="M326 146h14l-14 15.4h14M250 74h22l-22 24.2h22M286 42h30l-30 33h30" stroke="#4d9bff" strokeWidth={6} />}
			{pose === 'rolling' && <path d="M36 108h32M28 146h32M36 184h32" stroke="#9cc6ff" strokeWidth={8} />}
			{stand(GOLD, gold)}
			{stand(SILVER, silver)}
		</svg>
	);
}
