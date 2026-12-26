import { type ReactNode, useEffect, useState } from 'react';
import type { Person, PersonView, Task } from '../shared/api.ts';
import { doersOf, sharesOf, worthOf } from '../shared/team.ts';
import { Buddy } from './Buddy.tsx';
import { Coins } from './Coins.tsx';
import { Face, Icon } from './Face.tsx';
import { AskFirst, Sheet, TroubleNote } from './forms.tsx';
import type { Change } from './GroupPage.tsx';
import type { Trouble } from './group.ts';
import { Symbol } from './Symbol.tsx';
import { NoteForm, SuggestForm, TaskForm } from './TaskForm.tsx';
import { DivideForm, TeamForm } from './Teamwork.tsx';
import { en as text } from './text/en.ts';

/** How many repeating tasks the board lists before they show up. */
const SOON = 5;
/** The longest wait before looking at the clock again. A browser's timer can't count much further than three weeks. */
const DAY = 86_400_000;

type Open = { is: 'add' } | { is: 'edit' | 'sendBack' | 'assign' | 'team' | 'divide'; task: Task };

export function Board({ view, change }: { view: PersonView; change: Change }) {
	const { you, people, tasks, tickets, lead, hasEqualTeams } = view;
	const [open, setOpen] = useState<Open>();
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);
	const close = () => setOpen(undefined);
	useDueTimes(tasks);

	async function act(route: string, input: object) {
		setIsBusy(true);
		setTrouble(await change(route, input));
		setIsBusy(false);
	}

	/** A task as it is by now, for a sheet that was opened a while ago. */
	const now = (task: Task) => tasks.find(({ id }) => id === task.id) ?? task;

	/** Closes the open sheet when the change worked. */
	async function save(route: string, input: object) {
		const problem = await change(route, input);
		if (!problem) {
			setTrouble(undefined);
			close();
		}
		return problem;
	}

	const nameOf = (id: string) => people.find((person) => person.id === id)?.name ?? '';
	const doerNames = ({ state }: Task) => doersOf(state).map(nameOf);
	const isYours = ({ state }: Task) => doersOf(state).includes(you.id);
	const isClaimant = ({ state }: Task) => doersOf(state)[0] === you.id;
	/** Whether whoever claimed it says who gets what. */
	const isDivided = ({ teamwork, state }: Task) => teamwork?.is === 'chosen' && doersOf(state).length > 1;
	const button = (label: string, onClick: () => void, className = 'small') => (
		<button className={className} disabled={isBusy} onClick={onClick}>
			{label}
		</button>
	);
	/** Says how a team is paid for a task. */
	function howItPays({ teamwork, state, reserved }: Task): string | undefined {
		if (teamwork?.is !== 'chosen') return teamwork ? text.team.card[teamwork.is] : undefined;
		const divider = doersOf(state)[0];
		if (divider === you.id) return text.team.youDivide;
		if (divider || (reserved && reserved !== you.id)) return text.team.divides(nameOf(divider ?? reserved ?? ''));
		return text.team.claimToDivide;
	}
	/** Whether this person can say that a task they are on is done. Finishing one that has to be divided is up to whoever claimed it. */
	const canFinish = (task: Task) => isClaimant(task) || (hasEqualTeams && !isDivided(task));
	/** What to ask this person about a team, and who stays on it whatever they pick. A helper can only add people. */
	function askAboutTeam(task: Task) {
		if (task.state.is === 'claimed' && isClaimant(task)) return { question: text.team.whoHelps, staying: [you.id] };
		return lead ? { question: text.team.who, staying: [] } : { question: text.team.whoElse, staying: doersOf(task.state) };
	}
	/** Lets someone change the team they are on, when there is anyone to choose. */
	function changeTeam(task: Task) {
		if (!isClaimant(task) && (lead || !hasEqualTeams)) return changeWho(task);
		const { staying } = askAboutTeam(task);
		if (!task.teamwork || staying.length === people.length) return undefined;
		return button(staying.length === doersOf(task.state).length ? text.board.addPeople : text.board.changeTeam, () => setOpen({ is: 'team', task }));
	}
	/** Lets a leader change who has a task. */
	const changeWho = (task: Task) => lead && button(text.board.change, () => setOpen({ is: task.teamwork ? 'team' : 'assign', task }));
	const card = (task: Task, actions: ReactNode, status?: string) => (
		<TaskCard
			key={task.id}
			task={task}
			pays={sharesOf(task)?.get(you.id) ?? worthOf(task)}
			status={status}
			teamwork={howItPays(task)}
			reservedFor={task.reserved && task.reserved !== you.id ? nameOf(task.reserved) : undefined}
		>
			{actions}
		</TaskCard>
	);

	const needsYou = tasks.filter(({ state }) => lead && (state.is === 'done' || state.is === 'suggested'));
	const asked = tickets.filter(({ isAsked }) => lead && isAsked);
	const suggested = tasks.filter(({ state }) => !lead && state.is === 'suggested');
	const inHand = tasks.filter(({ state }) => state.is === 'claimed' || (state.is === 'done' && !lead));
	const mine = inHand.filter(isYours);
	const open_ = tasks.filter(({ state }) => state.is === 'open');
	const isQuiet = open_.length + mine.length + needsYou.length + asked.length === 0;
	const beingDone = inHand.filter((task) => !isYours(task));

	/** Says who else is on a task, what a leader said about it, and when it runs out. */
	function howMineGoes(task: Task): string {
		const { state } = task;
		const [claimant = '', ...helpers] = doerNames(task);
		return [
			isClaimant(task) ? (helpers.length > 0 ? text.board.together(helpers) : '') : text.board.helping(claimant, doersOf(state).slice(1).filter((id) => id !== you.id).map(nameOf)),
			state.is === 'done' ? text.board.waiting : '',
			state.is === 'claimed' && state.sentBack !== null ? text.board.wasSentBack(state.sentBack) : '',
			state.is === 'claimed' && state.until ? text.board.runsOut(new Date(state.until)) : '',
		].join(' ');
	}

	return (
		<>
			<TroubleNote trouble={trouble} />

			<Section title={text.board.needsYou} count={needsYou.length + asked.length}>
				{needsYou.map((task) =>
					task.state.is === 'suggested'
						? card(
								task,
								<>
									{button(text.board.addIt, () => setOpen({ is: 'edit', task }), 'small go')}
									{button(text.board.noThanks, () => void act('POST /tasks/remove', { task: task.id }))}
								</>,
								text.board.suggestedBy(nameOf(task.state.by)),
							)
						: card(
								task,
								<>
									{isDivided(task)
										? button(text.board.checkAmounts, () => setOpen({ is: 'divide', task }), 'small go')
										: button(text.board.approve, () => void act('POST /tasks/approve', { task: task.id }), 'small go')}
									{button(text.board.sendBack, () => setOpen({ is: 'sendBack', task }))}
									{task.teamwork && changeWho(task)}
								</>,
								text.board.doneBy(doerNames(task)),
							),
				)}
				{asked.map(({ id, person, title, icon, note }) => (
					<li key={id}>
						<Icon icon={icon} />
						<div>
							<strong>{title}</strong>
							<small>{text.store.wants(nameOf(person))}</small>
							{note && <small className="note">{note}</small>}
						</div>
						<div className="actions">
							{button(text.store.give, () => void act('POST /tickets/give', { ticket: id }), 'small go')}
							{button(text.store.decline, () => void act('POST /tickets/decline', { ticket: id }))}
							{button(text.store.refund, () => void act('POST /tickets/refund', { ticket: id }))}
						</div>
					</li>
				))}
			</Section>

			<Section title={text.board.mine} count={mine.length}>
				{mine.map((task) =>
					card(
						task,
						task.state.is === 'claimed' && (
							<>
								{canFinish(task) && button(text.board.done, () => (isDivided(task) ? setOpen({ is: 'divide', task }) : void act('POST /tasks/done', { task: task.id })), 'small go')}
								{changeTeam(task)}
								{button(doersOf(task.state).length === 1 || (isClaimant(task) && !hasEqualTeams) ? text.board.giveBack : text.board.leave, () => void act('POST /tasks/give-back', { task: task.id }))}
							</>
						),
						howMineGoes(task),
					),
				)}
			</Section>

			<section className="cards">
				<div className="row">
					<h2>{text.board.open}</h2>
					<button className="small" onClick={() => setOpen({ is: 'add' })}>
						{lead ? text.task.add : text.task.suggest}
					</button>
				</div>
				{open_.length === 0 && !isQuiet && <p className="quiet">{text.board.nothingOpen}</p>}
				{isQuiet && (
					<div className="nothing">
						<Buddy mood="asleep" size="9rem" hasBody />
						<h3>{lead ? text.board.allClear : text.board.allDone}</h3>
						<p>{lead ? text.board.addSome : text.board.goPlay}</p>
					</div>
				)}
				<ul className="list">
					{open_.map((task) =>
						card(
							task,
							<>
								{(!task.reserved || task.reserved === you.id) && button(text.board.claim, () => void act('POST /tasks/claim', { task: task.id }), 'small go')}
								{lead && (
									<button className="tool" aria-label={text.board.edit} onClick={() => setOpen({ is: 'edit', task })}>
										<Symbol is="edit" />
									</button>
								)}
							</>,
						),
					)}
				</ul>
			</section>

			<Section title={text.board.suggested} count={suggested.length}>
				{suggested.map((task) => card(task, null, text.board.waiting))}
			</Section>

			<Section title={text.board.beingDone} count={beingDone.length}>
				{beingDone.map((task) => card(task, changeWho(task), (task.state.is === 'done' ? text.board.doneBy : text.board.doing)(doerNames(task))))}
			</Section>

			{lead && (
				<Section title={text.board.comingUp} count={lead.templates.length}>
					{lead.templates.slice(0, SOON).map(({ id, title, icon, next }) => (
						<li key={id}>
							<Icon icon={icon} />
							<div>
								<strong>{title}</strong>
								<small>{text.board.showsUp(new Date(next))}</small>
							</div>
						</li>
					))}
				</Section>
			)}

			{open?.is === 'add' && (
				<Sheet title={lead ? text.task.add : text.task.suggest} onClose={close}>
					{lead ? (
						<TaskForm lead={lead} people={people} submit={text.add} onSubmit={(task) => save('schedule' in task ? 'POST /templates' : 'POST /tasks', task)} />
					) : (
						<SuggestForm onSubmit={(suggestion) => save('POST /tasks/suggest', suggestion)} />
					)}
				</Sheet>
			)}
			{open?.is === 'edit' && lead && (
				<Sheet title={open.task.state.is === 'suggested' ? text.task.add : text.task.edit} onClose={close}>
					<TaskForm
						start={{ task: open.task }}
						lead={lead}
						people={people}
						submit={open.task.state.is === 'suggested' ? text.add : text.save}
						onSubmit={(task) => save('POST /tasks/edit', { ...task, task: open.task.id })}
					/>
					{open.task.state.is === 'open' && (
						<AskFirst label={text.task.remove} title={text.task.removeTitle(open.task.title)} onYes={() => save('POST /tasks/remove', { task: open.task.id })}>
							<p>{text.task.removeMeans}</p>
						</AskFirst>
					)}
				</Sheet>
			)}
			{open?.is === 'sendBack' && (
				<Sheet title={text.board.sendBack} onClose={close}>
					<NoteForm label={text.board.whatIsLeft} submit={text.board.sendBack} onSubmit={(note) => save('POST /tasks/send-back', { task: open.task.id, note })} />
				</Sheet>
			)}
			{open?.is === 'team' && (
				<Sheet title={open.task.title} onClose={close}>
					<TeamForm
						task={now(open.task)}
						people={people}
						{...askAboutTeam(now(open.task))}
						onSave={(team) => save('POST /tasks/team', { task: open.task.id, people: team })}
					/>
					{lead && open.task.state.is === 'claimed' && !isClaimant(open.task) && (
						<button className="plain" onClick={() => void save('POST /tasks/assign', { task: open.task.id, person: null })}>
							{text.board.backToBoard}
						</button>
					)}
				</Sheet>
			)}
			{open?.is === 'divide' && (
				<Sheet title={open.task.title} onClose={close}>
					<DivideForm
						key={doersOf(now(open.task).state).join()}
						task={now(open.task)}
						people={people}
						note={open.task.state.is === 'done' && open.task.state.shares ? text.team.chose : undefined}
						submit={open.task.state.is === 'done' ? text.board.approve : text.board.done}
						onSubmit={(shares) => save(open.task.state.is === 'done' ? 'POST /tasks/approve' : 'POST /tasks/done', { task: open.task.id, shares })}
					/>
				</Sheet>
			)}
			{open?.is === 'assign' && (
				<Sheet title={open.task.title} onClose={close}>
					<Assign people={people} onPick={(person) => save('POST /tasks/assign', { task: open.task.id, person })} />
				</Sheet>
			)}
		</>
	);
}

const isPast = (due: string) => new Date(due) <= new Date();

/** Draws the board again whenever a task becomes overdue, because the group sends nothing at that moment. */
function useDueTimes(tasks: Task[]): void {
	const [, setLooked] = useState(0);
	const ahead = tasks.flatMap(({ due }) => (due && !isPast(due) ? [new Date(due).getTime()] : []));
	const next = ahead.length > 0 ? Math.min(...ahead) : undefined;
	useEffect(() => {
		if (!next) return;
		let timer = 0;
		const wait = () => {
			timer = window.setTimeout(() => (Date.now() < next ? wait() : setLooked(next)), Math.min(DAY, next - Date.now()));
		};
		wait();
		return () => clearTimeout(timer);
	}, [next]);
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
	if (count === 0) return null;
	return (
		<section className="cards">
			<h2>{title}</h2>
			<ul className="list">{children}</ul>
		</section>
	);
}

interface TaskCardProps {
	task: Task;
	/** What it pays this person, or altogether when they aren't on it. */
	pays: number;
	status: string | undefined;
	teamwork: string | undefined;
	reservedFor: string | undefined;
	children: ReactNode;
}

function TaskCard({ task, pays, status, teamwork, reservedFor, children }: TaskCardProps) {
	const { due, state } = task;
	const isLate = due !== null && isPast(due);
	const details = [
		reservedFor && text.board.reservedFor(reservedFor),
		due && (isLate ? text.board.wasDue : text.board.due)(new Date(due)),
		state.is === 'open' && task.minutes && text.board.limit(text.duration(task.minutes)),
		teamwork,
	].filter(Boolean);
	return (
		<li className={task.golden ? 'golden' : undefined}>
			{task.golden && (
				<span aria-hidden="true" className="sticker">
					x2
				</span>
			)}
			<Icon icon={task.icon} />
			<div>
				<strong>{task.title}</strong>
				{/* Once it is done, being late is over. */}
				{isLate && (state.is === 'open' || state.is === 'claimed') && <span className="late">{text.board.late}</span>}
				{task.golden && <small className="note">{text.board.golden}</small>}
				{status?.trim() && <small>{status}</small>}
				{details.length > 0 && <small>{details.join(' · ')}</small>}
				{task.note && <small className="note">{task.note}</small>}
			</div>
			{state.is !== 'suggested' && <Coins amount={pays} />}
			<div className="actions">{children}</div>
		</li>
	);
}

function Assign({ people, onPick }: { people: Person[]; onPick: (person: string | null) => Promise<Trouble | undefined> }) {
	const [trouble, setTrouble] = useState<Trouble>();
	return (
		<>
			<TroubleNote trouble={trouble} />
			<p>{text.board.whoInstead}</p>
			<div className="tapFaces">
				{people.map(({ id, name, face }) => (
					<button key={id} onClick={async () => setTrouble(await onPick(id))}>
						<Face face={face} />
						{name}
					</button>
				))}
			</div>
			<button className="plain" onClick={async () => setTrouble(await onPick(null))}>
				{text.board.backToBoard}
			</button>
		</>
	);
}
