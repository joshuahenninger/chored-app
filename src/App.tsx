import { useState } from 'react';
import type { Person } from '../shared/api.ts';
import { leaveToApprove } from './cloudflare.ts';
import { Buddies } from './Buddies.tsx';
import { Face, GroupContext } from './Face.tsx';
import { Frame } from './Frame.tsx';
import { GroupPage } from './GroupPage.tsx';
import { savedGroup } from './group.ts';
import { isInstalled } from './installed.ts';
import { type Invite, readInvite } from './invite.ts';
import { dropInvite, join, openInvite, type Problem, type Screen, type Show } from './setup.ts';
import { en as text } from './text/en.ts';

export function App({ screen, show }: { screen: Screen; show: Show }) {
	if (screen.is === 'group') return <GroupPage group={screen.group} view={screen.view} show={show} />;
	return (
		<Frame {...(screen.is === 'explain' ? { tagline: text.tagline } : {})} isPrivacy={screen.is === 'privacy'}>
			<Body screen={screen} show={show} />
		</Frame>
	);
}

function Body({ screen, show }: { screen: Exclude<Screen, { is: 'group' }>; show: Show }) {
	switch (screen.is) {
		case 'explain':
			return <Explain problem={screen.problem} isUpdate={screen.isUpdate ?? false} show={show} />;
		case 'privacy':
			return <Privacy />;
		case 'working':
			return (
				<section role="status" className="working">
					<Buddies pose="rolling" size="12rem" />
					<p>{text.working[screen.on]}</p>
				</section>
			);
		case 'unreachable':
			return (
				<section>
					<h2>{text.unreachable.title}</h2>
					<p>{text.unreachable.what}</p>
					<button onClick={() => location.reload()}>{text.unreachable.again}</button>
					<p className="quiet">{text.unreachable.leader}</p>
					<button className="plain" onClick={() => show({ is: 'explain' })}>
						{text.unreachable.setUp}
					</button>
				</section>
			);
		case 'outdated':
			return (
				<section>
					<h2>{text.outdated.title}</h2>
					<p>{text.outdated.what}</p>
					<button onClick={() => void leaveToApprove(true)}>{text.outdated.update}</button>
				</section>
			);
		case 'disconnected':
			return (
				<section>
					<h2>{text.disconnected.title}</h2>
					<p>{text.disconnected.member}</p>
					<p>{text.disconnected.leader}</p>
					<button className="plain" onClick={() => show({ is: 'explain' })}>
						{text.disconnected.setUp}
					</button>
				</section>
			);
		case 'badInvite':
			return (
				<section>
					<h2>{text.badInvite.title}</h2>
					<p>{text.badInvite.what}</p>
					<button onClick={() => void dropInvite(show)}>{text.badInvite.ok}</button>
				</section>
			);
		case 'join':
			return <Join invite={screen.invite} person={screen.person} show={show} />;
	}
}

function Join({ invite, person, show }: { invite: Invite; person: Person | null; show: Show }) {
	return (
		<section className="join">
			<GroupContext value={invite}>{person && <Face face={person.face} size={120} />}</GroupContext>
			<h2>{person ? text.join.title(person.name) : text.join.sharedTitle}</h2>
			<p>{person ? text.join.what(person.name) : text.join.sharedWhat}</p>
			{savedGroup() && <p className="problem">{text.join.replaces}</p>}
			<button onClick={() => void join(invite, show)}>{person ? text.join.yes(person.name) : text.join.sharedYes}</button>
			<button className="plain" onClick={() => void dropInvite(show)}>
				{text.join.no}
			</button>
		</section>
	);
}

function Privacy() {
	const { privacy } = text;
	return (
		<section>
			<h2>{privacy.title}</h2>
			{privacy.parts.map(({ title, says }) => (
				<div key={title}>
					<h3>{title}</h3>
					{says.map((sentence) => (
						<p key={sentence}>{sentence}</p>
					))}
				</div>
			))}
			<p>
				<a href="/">{privacy.back}</a>
			</p>
		</section>
	);
}

/** Joins with a link that someone pastes, for a home screen icon that can't be opened with one. */
function PasteInvite({ show }: { show: Show }) {
	const [link, setLink] = useState('');
	const [isWrong, setIsWrong] = useState(false);
	return (
		<section>
			<h2>{text.paste.title}</h2>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					const invite = readInvite(link);
					if (invite) void openInvite(invite, show);
					else setIsWrong(true);
				}}
			>
				{isWrong && (
					<p role="alert" className="problem">
						{text.paste.wrong}
					</p>
				)}
				<label>
					{text.paste.link}
					<input value={link} onChange={(event) => setLink(event.target.value)} required autoComplete="off" autoCapitalize="off" spellCheck={false} />
				</label>
				<button>{text.paste.join}</button>
			</form>
		</section>
	);
}

function Explain({ problem, isUpdate, show }: { problem: Problem | undefined; isUpdate: boolean; show: Show }) {
	const { explain } = text;
	const paste = <PasteInvite show={show} />;
	return (
		<>
			{isInstalled() && paste}
			<SetUp problem={problem} isUpdate={isUpdate} />
			{!isInstalled() && paste}
			{savedGroup() && (
				<button className="plain" onClick={() => location.assign('/')}>
					{explain.back}
				</button>
			)}
		</>
	);
}

function SetUp({ problem, isUpdate }: { problem: Problem | undefined; isUpdate: boolean }) {
	const { explain } = text;
	return (
		<section>
			{problem && (
				<p role="alert" className="problem">
					{describe(problem)}
				</p>
			)}
			<h2>{explain.title}</h2>
			<p>{explain.intro}</p>
			<h3>{explain.whatTitle}</h3>
			<p>{explain.what}</p>
			<h3>{explain.stepsTitle}</h3>
			<ol>
				{explain.steps.map((step) => (
					<li key={step}>{step}</li>
				))}
			</ol>
			<p>{explain.cancel}</p>
			<button onClick={() => void leaveToApprove(isUpdate)}>{explain.start}</button>
			<p className="quiet">{explain.already}</p>
			<p className="quiet">{explain.again}</p>
		</section>
	);
}

function describe(problem: Problem): string {
	switch (problem.is) {
		case 'accounts':
			return text.problem.accounts(problem.found);
		case 'refused':
		case 'signIn':
			return text.problem[problem.is](problem.message);
		default:
			return text.problem[problem.is];
	}
}
