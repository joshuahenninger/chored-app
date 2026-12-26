import type { ReactNode } from 'react';
import { Symbol } from './Symbol.tsx';

interface RowProps {
	picture: ReactNode;
	title: string;
	detail?: string;
	/** Shown at the end, such as an amount. */
	children?: ReactNode;
	/** Whether to start on this row, because someone just came back from it. */
	isLast?: boolean;
	onOpen: () => void;
}

/** A line in a list that opens something of its own. */
export function Row({ picture, title, detail, children, isLast = false, onOpen }: RowProps) {
	return (
		<button className="option" autoFocus={isLast} onClick={onOpen}>
			{picture}
			<span>
				{title}
				{detail && <small>{detail}</small>}
			</span>
			{children}
			<Symbol is="next" />
		</button>
	);
}
