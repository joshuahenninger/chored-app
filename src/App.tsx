import { leaveToApprove } from './cloudflare.ts';
import type { Problem, Screen } from './setup.ts';
import { en as text } from './text/en.ts';

export function App({ screen }: { screen: Screen }) {
	return (
		<main>
			<header>
				<h1>Chored</h1>
				<p>{text.tagline}</p>
			</header>
			<Body screen={screen} />
		</main>
	);
}

function Body({ screen }: { screen: Screen }) {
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
				</section>
			);
		case 'group':
			return (
				<section>
					<h2>{text.group.title}</h2>
					<p>{text.group.what}</p>
					<p className="quiet">{text.group.since(new Date(screen.info.created))}</p>
				</section>
			);
	}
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
