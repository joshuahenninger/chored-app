import { useState } from 'react';
import { Icon } from './Face.tsx';
import { Sheet, TroubleNote } from './forms.tsx';
import { ask, type SavedGroup, type Trouble } from './group.ts';
import { install, isInstalled, waysToInstall } from './installed.ts';
import { inviteLink } from './invite.ts';
import { Symbol } from './Symbol.tsx';
import { en as text } from './text/en.ts';

/** Offers to put Chored on the home screen, in whatever way this browser can. */
export function HomeScreen({ group }: { group: SavedGroup }) {
	const [way, setWay] = useState<ReturnType<typeof waysToInstall>>();
	const [trouble, setTrouble] = useState<Trouble>();
	const [isCopied, setIsCopied] = useState(false);
	if (isInstalled()) return null;

	async function copyLink() {
		const answer = await ask<{ invite: string }>(group, 'POST /invites/mine');
		if ('problem' in answer) return setTrouble(answer.problem);
		await navigator.clipboard.writeText(inviteLink({ url: group.url, secret: answer.ok.invite }));
		setIsCopied(true);
	}

	function start() {
		const now = waysToInstall();
		if (now === 'offer') void install();
		else setWay(now);
	}

	return (
		<>
			<button className="option" onClick={start}>
				<Icon icon="📲" />
				{text.homeScreen.title}
				<Symbol is="next" />
			</button>
			{way && (
				<Sheet title={text.homeScreen.title} onClose={() => setWay(undefined)}>
					<TroubleNote trouble={trouble} />
					{way === 'menu' ? (
						<p>{text.homeScreen.menu}</p>
					) : (
						<>
							<ol>
								{text.homeScreen.apple.map((step) => (
									<li key={step}>{step}</li>
								))}
							</ol>
							<button onClick={() => void copyLink()}>{isCopied ? text.invite.copied : text.homeScreen.copy}</button>
							<p className="quiet">{text.homeScreen.appleWhy}</p>
						</>
					)}
				</Sheet>
			)}
		</>
	);
}
