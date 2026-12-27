import { useCallback, useEffect, useState } from 'react';
import { ABILITY, type GroupView, type Person, type PersonView } from '../shared/api.ts';
import { sharesOf } from '../shared/team.ts';
import { Board } from './Board.tsx';
import { leaveToApprove } from './cloudflare.ts';
import { Coins, CurrencyContext } from './Coins.tsx';
import { Face, GroupContext, Icon } from './Face.tsx';
import { FaceForm, PersonForm, PinForm, Question, Sheet, TroubleNote } from './forms.tsx';
import { Frame } from './Frame.tsx';
import { Celebration, GoalCard, Leaderboard, SoundSwitch } from './Fun.tsx';
import { ask, type SavedGroup, type Trouble } from './group.ts';
import { HistoryPage } from './HistoryPage.tsx';
import { HomeScreen } from './HomeScreen.tsx';
import { aboutThisDevice } from './invite.ts';
import { follow } from './live.ts';
import { ManagePage } from './ManagePage.tsx';
import { NotifySwitch } from './NotifySwitch.tsx';
import { isNotified, keepNotified } from './notify.ts';
import { PinSheet } from './PinSheet.tsx';
import { StorePage } from './StorePage.tsx';
import { connect, lose, refreshFor, type Show } from './setup.ts';
import { Symbol } from './Symbol.tsx';
import { en as text } from './text/en.ts';

/** How long a shared device waits, with nobody touching it, before it goes back to the faces. */
const IDLE = 120_000;

/** Asks the group to change something, and shows what the group looks like after. */
export type Change = (route: string, input?: object) => Promise<Trouble | undefined>;

export function GroupPage({ group, view: first, show }: { group: SavedGroup; view: GroupView; show: Show }) {
	const [view, setView] = useState(first);
	// A change and the live connection can answer out of order, so an older view never replaces a newer one.
	const showLatest = useCallback((next: GroupView) => {
		if (!refreshFor(next.ability)) setView((now) => (next.version >= now.version ? next : now));
	}, []);

	const change = useCallback<Change>(
		async (route, input) => {
			const answer = await ask(group, route, input);
			if ('ok' in answer) {
				showLatest(answer.ok);
				return undefined;
			}
			if (['notAllowed', 'taken', 'changed', 'coins', 'soldOut', 'weekLimit'].includes(answer.problem.is)) {
				// Something changed since this view, such as a role or a task. The new view shows how things are now.
				const now = await ask(group, 'GET /group');
				if ('ok' in now) showLatest(now.ok);
			}
			if (answer.problem.is === 'key') lose(show);
			return answer.problem;
		},
		[group, show, showLatest],
	);

	const isConnected = view.is !== 'setup';
	useEffect(() => {
		if (!isConnected) return;
		return follow(group, (news) => ('ok' in news ? showLatest(news.ok) : lose(show)));
	}, [group, show, showLatest, isConnected]);

	return (
		<GroupContext value={group}>
			{view.is === 'setup' && (
				<Frame>
					<Claim group={group} leaders={view.leaders} show={show} />
				</Frame>
			)}
			{view.is === 'faces' && (
				<Frame>
					<Faces people={view.people} change={change} />
				</Frame>
			)}
			{view.is === 'person' && <Home view={view} version={view.version} canUpdate={view.ability < ABILITY} group={group} change={change} />}
		</GroupContext>
	);
}

function Claim({ group, leaders, show }: { group: SavedGroup; leaders: Person[]; show: Show }) {
	const [isNew, setIsNew] = useState(leaders.length === 0);
	const [trouble, setTrouble] = useState<Trouble>();

	async function claim(who: object): Promise<Trouble | undefined> {
		const answer = await ask<{ secret: string }>(group, 'POST /claim', { ...who, about: aboutThisDevice(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
		if ('ok' in answer) {
			await connect(group.url, answer.ok.secret, show);
			return undefined;
		}
		if (answer.problem.is === 'key') lose(show);
		return answer.problem;
	}

	if (isNew) {
		return (
			<section>
				<h2>{text.claim.newTitle}</h2>
				<p>{text.claim.newWhat}</p>
				<PersonForm submit={text.claim.start} onSubmit={({ name, face }) => claim({ name, face })} />
			</section>
		);
	}
	return (
		<section>
			<h2>{text.claim.backTitle}</h2>
			<p>{text.claim.backPin}</p>
			<TroubleNote trouble={trouble} />
			<FaceButtons people={leaders} onTap={async ({ id }) => setTrouble(await claim({ person: id }))} />
			<button className="plain" onClick={() => setIsNew(true)}>
				{text.claim.someoneNew}
			</button>
		</section>
	);
}

function FaceButtons({ people, onTap }: { people: Person[]; onTap: (person: Person) => void }) {
	return (
		<div className="tapFaces">
			{people.map((person) => (
				<button key={person.id} onClick={() => onTap(person)}>
					<Face face={person.face} size={96} />
					{person.name}
				</button>
			))}
		</div>
	);
}

function Faces({ people, change }: { people: Person[]; change: Change }) {
	const [asking, setAsking] = useState<Person>();
	const [trouble, setTrouble] = useState<Trouble>();

	async function tap(person: Person) {
		setTrouble(undefined);
		if (person.hasPin) setAsking(person);
		else setTrouble(await change('POST /tap', { person: person.id }));
	}

	return (
		<section>
			<h2>{text.faces.title}</h2>
			<TroubleNote trouble={trouble} />
			<FaceButtons people={people} onTap={tap} />
			{asking && (
				<Sheet title={text.faces.hello(asking.name)} onClose={() => setAsking(undefined)}>
					<PinForm label={text.pin.enter} onPin={(pin) => change('POST /tap', { person: asking.id, pin })} />
				</Sheet>
			)}
		</section>
	);
}

function Home({ view, version, canUpdate, group, change }: { view: PersonView; version: number; canUpdate: boolean; group: SavedGroup; change: Change }) {
	const { you, isShared, push, tasks, coins, fun, lead } = view;
	const tabs = lead ? (['board', 'store', 'history', 'group'] as const) : (['board', 'store'] as const);
	const [chosen, setTab] = useState<(typeof tabs)[number]>('board');
	// Someone who is no longer a leader loses the tab they may be on.
	const tab = tabs.find((name) => name === chosen) ?? 'board';
	/** Goes up each time someone selects a tab, so that the Group tab goes back to its list. */
	const [visit, setVisit] = useState(0);
	const [isShowingYou, setIsShowingYou] = useState(false);

	useEffect(() => {
		if (!isShared) return;
		let timer = 0;
		const wait = () => {
			clearTimeout(timer);
			timer = window.setTimeout(() => void change('POST /leave'), IDLE);
		};
		wait();
		document.addEventListener('pointerdown', wait);
		document.addEventListener('keydown', wait);
		return () => {
			clearTimeout(timer);
			document.removeEventListener('pointerdown', wait);
			document.removeEventListener('keydown', wait);
		};
	}, [isShared, change]);

	useEffect(() => {
		if (typeof push === 'string') void keepNotified(group, push, change);
	}, [push, group, change]);

	const onTheWay = tasks.reduce((sum, task) => (task.state.is === 'done' ? sum + (sharesOf(task).get(you.id) ?? 0) : sum), 0);

	return (
		<CurrencyContext value={fun.currency}>
			{fun.celebrates && <Celebration key={you.id} person={you.id} coins={coins} goal={fun.goal} />}
			<header className="band">
				<div className="you">
					<button className="me" aria-label={text.home.you} onClick={() => setIsShowingYou(true)}>
						<Face face={you.face} size={52} />
						<Symbol is="menu" />
					</button>
					<div>
						<h1>{text.home.hello(you.name)}</h1>
						{fun.streak !== null && fun.streak > 1 && (
							<p className="streak">
								<span aria-hidden="true">🔥 {fun.streak}</span>
								<span className="spoken">{text.home.streak(fun.streak)}</span>
							</p>
						)}
						{onTheWay > 0 && <p>{text.home.onTheWay(onTheWay)}</p>}
					</div>
					<div className="purse">
						<Coins amount={coins} />
					</div>
				</div>
				{isShared && (
					<button className="small" onClick={() => void change('POST /leave')}>
						{text.signOut.yes}
					</button>
				)}
			</header>

			{tab === 'store' && <div aria-hidden="true" className="awning" />}
			<main className="home">
				{lead && canUpdate && (
					<section>
						<h2>{text.update.title}</h2>
						<p>{text.update.what}</p>
						<button onClick={() => void leaveToApprove(true)}>{text.outdated.update}</button>
					</section>
				)}
				{tab === 'store' && <StorePage view={view} change={change} />}
				{tab === 'history' && <HistoryPage key={you.id} group={group} version={version} />}
				{tab === 'group' && lead && <ManagePage key={visit} view={view} lead={lead} group={group} change={change} />}
				{tab === 'board' && (
					<>
						{fun.goal && <GoalCard goal={fun.goal} />}
						<Board view={view} change={change} />
						{fun.leaderboard && <Leaderboard leaderboard={fun.leaderboard} people={view.people} />}
					</>
				)}
			</main>

			<nav>
				{tabs.map((name) => (
					<button
						key={name}
						aria-current={tab === name}
						onClick={() => {
							setTab(name);
							setVisit(visit + 1);
							scrollTo(0, 0);
						}}
					>
						<Symbol is={name} />
						{text.home[name]}
					</button>
				))}
			</nav>

			{isShowingYou && <You view={view} group={group} change={change} onClose={() => setIsShowingYou(false)} />}
		</CurrencyContext>
	);
}

/** What a person can change about themselves and the device they are holding. */
function You({ view, group, change, onClose }: { view: PersonView; group: SavedGroup; change: Change; onClose: () => void }) {
	const { you, isShared, canSignOut, picksFace, push, fun } = view;
	const [isPickingFace, setIsPickingFace] = useState(false);
	const [isSettingPin, setIsSettingPin] = useState(false);
	const [isSigningOut, setIsSigningOut] = useState(false);
	const [trouble, setTrouble] = useState<Trouble>();

	if (isSigningOut && !you.hasPin) {
		return (
			<Sheet key="firstPin" title={text.signOut.pinFirst} onClose={onClose}>
				<p>{text.signOut.pinWhy}</p>
				<PinForm label={text.pin.new} onPin={(pin) => change('POST /pin', { pin })} />
			</Sheet>
		);
	}
	if (isSigningOut) {
		return (
			<Question key="signOut" title={text.signOut.title} yes={text.signOut.yes} onYes={() => change('POST /sign-out')} onClose={onClose}>
				<p>{text.signOut.means}</p>
				{isNotified(push ?? null) && <p>{text.signOut.notified}</p>}
			</Question>
		);
	}

	if (isPickingFace) {
		async function saveFace(face: string) {
			const trouble = await change('POST /face', { face });
			if (!trouble) onClose();
			return trouble;
		}
		return (
			<Sheet key="face" title={text.picture.yours} onClose={onClose}>
				<FaceForm person={you} onSubmit={saveFace} />
			</Sheet>
		);
	}
	if (isSettingPin) return <PinSheet person={you} view={view} change={change} onClose={onClose} />;
	return (
		<Sheet key="you" title={you.name} onClose={onClose}>
			<TroubleNote trouble={trouble} />
			{picksFace && (
				<button className="option" onClick={() => setIsPickingFace(true)}>
					<Icon icon="🎨" />
					{text.picture.pick}
					<Symbol is="next" />
				</button>
			)}
			{!isShared && (
				<button className="option" onClick={() => setIsSettingPin(true)}>
					<Icon icon="🔒" />
					{you.hasPin ? text.pin.change : text.pin.set}
					<Symbol is="next" />
				</button>
			)}
			{!isShared && push !== undefined && <NotifySwitch address={push} group={group} change={change} />}
			{fun.celebrates && <SoundSwitch />}
			{!isShared && <HomeScreen group={group} />}
			{(isShared || canSignOut) && (
				<button className="option" onClick={async () => (isShared ? setTrouble(await change('POST /leave')) : setIsSigningOut(true))}>
					<Icon icon="👋" />
					<span>
						{text.signOut.yes}
						<small>{text.signOut.what}</small>
					</span>
					<Symbol is="next" />
				</button>
			)}
			<a className="option" href="#privacy">
				<Icon icon="🛡️" />
				{text.privacy.title}
				<Symbol is="next" />
			</a>
		</Sheet>
	);
}
