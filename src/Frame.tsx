import type { ReactNode } from 'react';
import { Buddy } from './Buddy.tsx';
import { en as text } from './text/en.ts';

/** The page around every screen that isn't somebody's own. */
export function Frame({ tagline, isPrivacy = false, children }: { tagline?: string; isPrivacy?: boolean; children: ReactNode }) {
	return (
		<>
			<header className="band">
				<h1 className="name">
					<span className="spoken">Chored</span>
					<span aria-hidden="true">Ch</span>
					<Buddy mood="wink" size="0.86em" />
					<span aria-hidden="true">red</span>
				</h1>
				{tagline && <p>{tagline}</p>}
			</header>
			<main>
				{children}
				{!isPrivacy && (
					<footer>
						<a href="#privacy">{text.privacy.title}</a>
					</footer>
				)}
			</main>
		</>
	);
}
