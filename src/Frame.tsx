import type { ReactNode } from 'react';
import { Buddies } from './Buddies.tsx';
import { en as text } from './text/en.ts';

/** The page around every screen that isn't somebody's own. */
export function Frame({ tagline, isPrivacy = false, children }: { tagline?: string; isPrivacy?: boolean; children: ReactNode }) {
	return (
		<>
			<header className="band">
				<h1 className="name">
					<Buddies pose="together" size="1.36em" />
					Chored
				</h1>
				{tagline && <p>{tagline}</p>}
			</header>
			<main>
				{children}
				{!isPrivacy && <Footer />}
			</main>
		</>
	);
}

export function Footer() {
	return (
		<footer>
			<a href="#privacy">{text.privacy.title}</a>
		</footer>
	);
}
