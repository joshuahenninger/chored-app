const SHAPES = {
	board: 'M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4zM8.500 12.200l2.400 2.400 4.600-5',
	store: 'M5 9h14l-1 10a1.500 1.500 0 0 1-1.500 1.300h-9A1.500 1.500 0 0 1 6 19zM9 9V7.500a3 3 0 0 1 6 0V9',
	history: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 7.800V12l2.800 1.800',
	group: 'M5.800 9a3.200 3.200 0 1 0 6.400 0a3.200 3.200 0 1 0-6.400 0M3.500 19c.4-3.200 2.600-5 5.500-5s5.100 1.800 5.500 5M15.500 6.200a3 3 0 0 1 0 5.700M17.300 14.400c1.900.7 3 2.300 3.200 4.600',
	edit: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3',
	back: 'M15 5.500L8.500 12l6.500 6.500',
	next: 'M9 5.500l6.500 6.500L9 18.500',
	menu: 'M6 12h.01M12 12h.01M18 12h.01',
};

/** A line drawing for a control. It is only a picture, so the control needs a name of its own. */
export function Symbol({ is }: { is: keyof typeof SHAPES }) {
	return (
		<svg className="symbol" viewBox="0 0 24 24" aria-hidden="true">
			<path d={SHAPES[is]} />
		</svg>
	);
}
