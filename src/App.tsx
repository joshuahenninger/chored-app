import type { Person } from '../shared/api.ts';
import { leaveToApprove } from './cloudflare.ts';
import { Face, GroupContext } from './Face.tsx';
import { GroupPage } from './GroupPage.tsx';
import { savedGroup } from './group.ts';
import type { Invite } from './invite.ts';
import { dropInvite, join, type Problem, type Screen, type Show } from './setup.ts';
import { en as text } from './text/en.ts';

export function App({ screen, show }: { screen: Screen; show: Show }) {
	return (
		<main>
			<header>
				<h1>Chored</h1>
				{screen.is === 'explain' && <p>{text.tagline}</p>}
			</header>
			<Body screen={screen} show={show} />
		</main>
	);
}

function Body({ screen, show }: { screen: Screen; show: Show }) {
	switch (screen.is) {
		case 'explain':
			return <Explain problem={screen.problem} />;
		case 'working':
			return (
				<section role="status">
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
					<button onClick={() => show({ is: 'explain' })}>{text.outdated.update}</button>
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
		case 'group':
			return <GroupPage group={screen.group} view={screen.view} show={show} />;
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

function Explain({ problem }: { problem: Problem | undefined }) {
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
			<button onClick={() => void leaveToApprove()}>{explain.start}</button>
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
