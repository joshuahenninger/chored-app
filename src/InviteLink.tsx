import { useEffect, useState } from 'react';
import { encode } from 'uqr';
import type { Person } from '../shared/api.ts';
import { TroubleNote } from './forms.tsx';
import { ask, type SavedGroup, type Trouble } from './group.ts';
import { inviteLink } from './invite.ts';
import { en as text } from './text/en.ts';

/** Makes an invite for a person, or for a shared device when there is no person. */
export function InviteLink({ group, person }: { group: SavedGroup; person: Person | null }) {
	const [link, setLink] = useState<string>();
	const [trouble, setTrouble] = useState<Trouble>();
	const [isCopied, setIsCopied] = useState(false);
	// Every invite brings a new view with a new `person` in it, so only the id says whether this needs another one.
	const id = person?.id ?? null;

	useEffect(() => {
		void ask<{ invite: string }>(group, 'POST /invites', { person: id }).then((answer) => {
			if ('ok' in answer) setLink(inviteLink({ url: group.url, secret: answer.ok.invite }));
			else setTrouble(answer.problem);
		});
	}, [group, id]);

	if (!link) return <TroubleNote trouble={trouble} />;
	return (
		<>
			<p>{person ? text.invite.what(person.name) : text.invite.sharedWhat}</p>
			<QrCode value={link} />
			<button
				type="button"
				onClick={async () => {
					await navigator.clipboard.writeText(link);
					setIsCopied(true);
				}}
			>
				{isCopied ? text.invite.copied : text.invite.copy}
			</button>
			{'share' in navigator && (
				<button type="button" className="plain" onClick={() => void navigator.share({ url: link }).catch(() => {})}>
					{text.invite.share}
				</button>
			)}
			<p className="quiet">{text.invite.limits}</p>
		</>
	);
}

function QrCode({ value }: { value: string }) {
	const { data, size } = encode(value, { border: 3 });
	const squares = data.flatMap((row, y) => row.flatMap((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : [])));
	return (
		<svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={text.invite.code} className="code" shapeRendering="crispEdges">
			<path d={`M0 0h${size}v${size}H0z`} fill="#fff" />
			<path d={squares.join('')} fill="#000" />
		</svg>
	);
}
