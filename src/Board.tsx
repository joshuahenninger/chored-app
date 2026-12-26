import { type ReactNode, useState } from 'react';
import type { Person, PersonView, Task } from '../shared/api.ts';
import { Buddy } from './Buddy.tsx';
import { Coins } from './Coins.tsx';
import { Face, Icon } from './Face.tsx';
import { Sheet, TroubleNote } from './forms.tsx';
import type { Change } from './GroupPage.tsx';
import type { Trouble } from './group.ts';
import { Symbol } from './Symbol.tsx';
import { NoteForm, SuggestForm, TaskForm } from './TaskForm.tsx';
import { en as text } from './text/en.ts';

/** How many repeating tasks the board lists before they show up. */
const SOON = 5;

type Open = { is: 'add' } | { is: 'edit'; task: Task } | { is: 'sendBack'; task: Task } | { is: 'assign'; task: Task };

export function Board({ view, change }: { view: PersonView; change: Change }) {
	const { you, people, tasks, tickets, lead } = view;
	const [open, setOpen] = useState<Open>();
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);
	const close = () => setOpen(undefined);

	async function act(route: string, input: object) {
		setIsBusy(true);
		setTrouble(await change(route, input));
		setIsBusy(false);
	}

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
	const button = (label: string, onClick: () => void, className = 'small') => (
		<button className={className} disabled={isBusy} onClick={onClick}>
			{label}
		</button>
	);
	const card = (task: Task, actions: ReactNode, status?: string) => (
		<TaskCard key={task.id} task={task} status={status} reservedFor={task.reserved && task.reserved !== you.id ? nameOf(task.reserved) : undefined}>
			{actions}
		</TaskCard>
	);

	const needsYou = tasks.filter(({ state }) => lead && (state.is === 'done' || state.is === 'suggested'));
	const asked = tickets.filter(({ isAsked }) => lead && isAsked);
	const suggested = tasks.filter(({ state }) => !lead && state.is === 'suggested');
	const mine = tasks.filter(({ state }) => (state.is === 'claimed' || (state.is === 'done' && !lead)) && state.by === you.id);
	const open_ = tasks.filter(({ state }) => state.is === 'open');
	const isQuiet = open_.length + mine.length + needsYou.length + asked.length === 0;
	const beingDone = tasks.filter(({ state }) => (state.is === 'claimed' || (state.is === 'done' && !lead)) && state.by !== you.id);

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
									{button(text.board.approve, () => void act('POST /tasks/approve', { task: task.id }), 'small go')}
									{button(text.board.sendBack, () => setOpen({ is: 'sendBack', task }))}
								</>,
								task.state.is === 'done' ? text.board.doneBy(nameOf(task.state.by)) : undefined,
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
					task.state.is === 'claimed'
						? card(
								task,
								<>
									{button(text.board.done, () => void act('POST /tasks/done', { task: task.id }), 'small go')}
									{button(text.board.giveBack, () => void act('POST /tasks/give-back', { task: task.id }))}
								</>,
								[
									task.state.sentBack === null ? '' : text.board.wasSentBack(task.state.sentBack),
									task.state.until ? text.board.runsOut(new Date(task.state.until)) : '',
								].join(' '),
							)
						: card(task, null, text.board.waiting),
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
				{beingDone.map((task) =>
					card(
						task,
						lead && button(text.board.change, () => setOpen({ is: 'assign', task })),
						'by' in task.state ? (task.state.is === 'done' ? text.board.doneBy(nameOf(task.state.by)) : text.board.doing(nameOf(task.state.by))) : undefined,
					),
				)}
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
						<button className="plain" onClick={() => void save('POST /tasks/remove', { task: open.task.id })}>
							{text.task.remove}
						</button>
					)}
				</Sheet>
			)}
			{open?.is === 'sendBack' && (
				<Sheet title={text.board.sendBack} onClose={close}>
					<NoteForm label={text.board.whatIsLeft} submit={text.board.sendBack} onSubmit={(note) => save('POST /tasks/send-back', { task: open.task.id, note })} />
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

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
	if (count === 0) return null;
	return (
		<section className="cards">
			<h2>{title}</h2>
			<ul className="list">{children}</ul>
		</section>
	);
}

function TaskCard({ task, status, reservedFor, children }: { task: Task; status: string | undefined; reservedFor: string | undefined; children: ReactNode }) {
	const due = task.due ? new Date(task.due) : undefined;
	const details = [
		reservedFor && text.board.reservedFor(reservedFor),
		due && (due < new Date() ? text.board.wasDue(due) : text.board.due(due)),
		task.state.is === 'open' && task.minutes && text.board.limit(text.duration(task.minutes)),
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
				{task.golden && <small className="note">{text.board.golden}</small>}
				{status?.trim() && <small>{status}</small>}
				{details.length > 0 && <small>{details.join(' · ')}</small>}
				{task.note && <small className="note">{task.note}</small>}
			</div>
			{task.state.is !== 'suggested' && <Coins amount={task.golden ? task.reward * 2 : task.reward} />}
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
