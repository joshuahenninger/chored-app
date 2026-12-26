import { type FormEvent, useState } from 'react';
import type { LeaderView, Person, RememberedTask, Schedule, Task, Template } from '../shared/api.ts';
import { Icon } from './Face.tsx';
import { type Act, TroubleNote } from './forms.tsx';
import type { Trouble } from './group.ts';
import { IconField } from './Picker.tsx';
import { TeamworkFields, withPresent } from './Teamwork.tsx';
import { suggestEmoji } from './text/emoji.ts';
import { en as text } from './text/en.ts';

/** How many earlier tasks to offer under the name. */
const MOST_AGAIN = 4;
const LIMITS = [15, 30, 60, 120, 240, 1440, 4320];
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

export type TaskInput = Omit<Task, 'id' | 'state'>;
export type TemplateInput = Omit<Template, 'id' | 'next'>;

/** What a date field shows for a moment, in this device's time zone. */
function toField(iso: string | null | undefined): string {
	if (!iso) return '';
	const date = new Date(iso);
	return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const today = () => toField(new Date().toISOString()).slice(0, 10);

type Repeat = 'never' | 'day' | 'week' | 'month';

interface RepeatFields {
	repeat: Repeat;
	days: number[];
	every: number;
	from: string;
	day: number;
	at: string;
	due: string;
	missed: Template['missed'];
}

function startRepeat(template: Template | undefined): RepeatFields {
	const now = new Date();
	const fresh: RepeatFields = { repeat: 'never', days: [now.getDay()], every: 1, from: today(), day: now.getDate(), at: '07:00', due: '', missed: 'replace' };
	if (!template) return fresh;
	const { schedule, missed } = template;
	const common = { ...fresh, missed, at: schedule.at, due: schedule.due ?? '' };
	if (schedule.is === 'month') return { ...common, repeat: 'month', day: schedule.day };
	const isDaily = schedule.days.length === 7 && schedule.every === 1;
	return { ...common, repeat: isDaily ? 'day' : 'week', days: schedule.days, every: schedule.every, from: schedule.from };
}

function toSchedule({ repeat, days, every, from, day, at, due }: RepeatFields): Schedule {
	const times = { at, due: due || null };
	if (repeat === 'month') return { is: 'month', day, ...times };
	return repeat === 'day' ? { is: 'week', days: EVERY_DAY, every: 1, from, ...times } : { is: 'week', days, every, from, ...times };
}

const isDueTooEarly = ({ at, due }: RepeatFields) => due !== '' && due <= at;

interface TaskFormProps {
	/** What to change. With nothing, it is a new task, which may repeat. */
	start?: { task: Task } | { template: Template };
	lead: LeaderView;
	people: Person[];
	submit: string;
	onSubmit: Act<TaskInput | TemplateInput>;
}

export function TaskForm({ start = undefined, lead, people, submit, onSubmit }: TaskFormProps) {
	const template = start && 'template' in start ? start.template : undefined;
	const task = start && 'task' in start ? start.task : undefined;
	const given = template ?? task;
	const [title, setTitle] = useState(given?.title ?? '');
	const [icon, setIcon] = useState(() => given?.icon ?? (task?.state.is === 'suggested' ? suggestEmoji(task.title) : null));
	const [isIconChosen, setIsIconChosen] = useState(given !== undefined);
	const [reward, setReward] = useState(String(given?.reward ?? lead.settings.reward));
	const [note, setNote] = useState(given?.note ?? '');
	const [due, setDue] = useState(toField(task?.due));
	const [minutes, setMinutes] = useState(given?.minutes ?? 0);
	const [reserved, setReserved] = useState(given?.reserved ?? '');
	const [checked, setChecked] = useState(given?.checked ?? lead.settings.checked);
	const [teamwork, setTeamwork] = useState(() => withPresent(given?.teamwork, people));
	const [golden, setGolden] = useState(task?.golden ?? false);
	const [repeat, setRepeat] = useState(() => startRepeat(template));
	/** Once someone sets anything but the name, choosing a name no longer fills in the rest. */
	const [isTouched, setIsTouched] = useState(given !== undefined);
	const [isMoreOpen, setIsMoreOpen] = useState(Boolean(given && (given.note || task?.due || task?.golden || given.minutes || given.reserved || given.teamwork)));
	const [trouble, setTrouble] = useState<Trouble>();
	const [isBusy, setIsBusy] = useState(false);
	const repeats = repeat.repeat !== 'never';
	const picksNobody = teamwork?.is === 'split' && teamwork.rest.is === 'people' && teamwork.rest.people.length === 0;
	const isImpossible = (repeat.repeat === 'week' && repeat.days.length === 0) || (repeats && isDueTooEarly(repeat)) || picksNobody;

	function touch<Value>(set: (value: Value) => void) {
		return (value: Value) => {
			setIsTouched(true);
			set(value);
		};
	}

	function typeTitle(typed: string) {
		setTitle(typed);
		const used = lead.remembered.find((known) => known.title.toLowerCase() === typed.trim().toLowerCase());
		if (!isIconChosen) setIcon(used ? used.icon : suggestEmoji(typed));
		if (isTouched) return;
		const fresh: RememberedTask = { title: '', icon: null, note: null, ...lead.settings, minutes: null, reserved: null, teamwork: null };
		const before = used ?? fresh;
		setNote(before.note ?? '');
		setReward(String(before.reward));
		setChecked(before.checked);
		setMinutes(before.minutes ?? 0);
		setReserved(before.reserved ?? '');
		setTeamwork(withPresent(before.teamwork, people));
		if (before.note || before.minutes || before.reserved || before.teamwork) setIsMoreOpen(true);
	}

	const typed = title.trim().toLowerCase();
	const again = given ? [] : lead.remembered.filter((known) => known.title.toLowerCase().includes(typed) && known.title.toLowerCase() !== typed).slice(0, MOST_AGAIN);

	async function save(event: FormEvent) {
		event.preventDefault();
		setIsBusy(true);
		const details = { title: title.trim(), icon, note: note.trim() || null, reward: Number(reward), checked, minutes: minutes || null, reserved: reserved || null, teamwork };
		setTrouble(
			await onSubmit(repeats ? { ...details, schedule: toSchedule(repeat), missed: repeat.missed } : { ...details, golden, due: due ? new Date(due).toISOString() : null }),
		);
		setIsBusy(false);
	}

	return (
		<form onSubmit={save}>
			<TroubleNote trouble={trouble} />
			<label>
				{text.task.name}
				<input value={title} onChange={(event) => typeTitle(event.target.value)} maxLength={80} required pattern=".*\S.*" autoComplete="off" autoFocus />
			</label>
			{again.length > 0 && (
				<ul className="again" aria-label={text.task.again}>
					{again.map((known) => (
						<li key={known.title}>
							<button type="button" className="small" onClick={() => typeTitle(known.title)}>
								<Icon icon={known.icon} />
								{known.title}
							</button>
						</li>
					))}
				</ul>
			)}
			<IconField
				icon={icon}
				onPick={(picked) => {
					setIsIconChosen(true);
					setIcon(picked);
				}}
			/>
			<label>
				{text.task.reward}
				<input type="number" inputMode="numeric" min={0} max={100_000} step={1} required value={reward} onChange={(event) => touch(setReward)(event.target.value)} />
			</label>
			{!task && <RepeatPicker fields={repeat} mustRepeat={template !== undefined} onChange={setRepeat} />}
			<details open={isMoreOpen} onToggle={(event) => setIsMoreOpen(event.currentTarget.open)}>
				<summary>{text.task.more}</summary>
				<label>
					{text.task.note}
					<textarea value={note} onChange={(event) => touch(setNote)(event.target.value)} maxLength={500} rows={2} />
				</label>
				{!repeats && (
					<label>
						{text.task.due}
						<input type="datetime-local" value={due} onChange={(event) => setDue(event.target.value)} />
					</label>
				)}
				<label>
					{text.task.limit}
					<select value={minutes} onChange={(event) => touch(setMinutes)(Number(event.target.value))}>
						<option value={0}>{text.task.noLimit}</option>
						{LIMITS.map((limit) => (
							<option key={limit} value={limit}>
								{text.duration(limit)}
							</option>
						))}
					</select>
				</label>
				<label>
					{text.task.who}
					<select value={reserved} onChange={(event) => touch(setReserved)(event.target.value)}>
						<option value="">{text.task.anyone}</option>
						{people.map(({ id, name }) => (
							<option key={id} value={id}>
								{name}
							</option>
						))}
					</select>
				</label>
				{lead.hasTeamwork && <TeamworkFields teamwork={teamwork} people={people} onChange={touch(setTeamwork)} />}
				<label className="check">
					<input type="checkbox" checked={checked} onChange={(event) => touch(setChecked)(event.target.checked)} />
					<span>{text.task.checked}</span>
				</label>
				{!repeats && (
					<label className="check">
						<input type="checkbox" checked={golden} onChange={(event) => setGolden(event.target.checked)} />
						<span>{text.task.golden}</span>
					</label>
				)}
			</details>
			<button disabled={isBusy || isImpossible}>{submit}</button>
		</form>
	);
}

function RepeatPicker({ fields, mustRepeat, onChange }: { fields: RepeatFields; mustRepeat: boolean; onChange: (fields: RepeatFields) => void }) {
	const { repeat, days, every, day, at, due, missed } = fields;
	const set = (change: Partial<RepeatFields>) => onChange({ ...fields, ...change });
	const choices: Repeat[] = mustRepeat ? ['day', 'week', 'month'] : ['never', 'day', 'week', 'month'];
	return (
		<>
			<label>
				{text.repeat.title}
				<select value={repeat} onChange={(event) => set({ repeat: event.target.value as Repeat })}>
					{choices.map((choice) => (
						<option key={choice} value={choice}>
							{text.repeat[choice]}
						</option>
					))}
				</select>
			</label>
			{repeat !== 'never' && (
				<div className="inside">
					{repeat === 'week' && (
						<>
							<fieldset className="chips">
								<legend>{text.repeat.days}</legend>
								{EVERY_DAY.map((weekday) => (
									<label key={weekday}>
										<input
											type="checkbox"
											checked={days.includes(weekday)}
											onChange={(event) => set({ days: event.target.checked ? [...days, weekday] : days.filter((other) => other !== weekday) })}
										/>
										<span>{text.weekday(weekday)}</span>
									</label>
								))}
							</fieldset>
							<label>
								{text.repeat.howOften}
								<select value={every} onChange={(event) => set({ every: Number(event.target.value), from: today() })}>
									{[1, 2, 3, 4].map((weeks) => (
										<option key={weeks} value={weeks}>
											{text.repeat.everyWeeks(weeks)}
										</option>
									))}
								</select>
							</label>
						</>
					)}
					{repeat === 'month' && (
						<label>
							{text.repeat.dayOfMonth}
							<input type="number" inputMode="numeric" min={1} max={31} required value={day || ''} onChange={(event) => set({ day: Number(event.target.value) })} />
						</label>
					)}
					<div className="pair">
						<label>
							{text.repeat.at}
							<input type="time" required value={at} onChange={(event) => set({ at: event.target.value })} />
						</label>
						<label>
							{text.repeat.due}
							<input type="time" value={due} onChange={(event) => set({ due: event.target.value })} />
						</label>
					</div>
					{isDueTooEarly(fields) && <p className="problem">{text.repeat.dueTooEarly}</p>}
					<label>
						{text.repeat.missed}
						<select value={missed} onChange={(event) => set({ missed: event.target.value as Template['missed'] })}>
							<option value="replace">{text.repeat.replace}</option>
							<option value="add">{text.repeat.addUp}</option>
						</select>
					</label>
				</div>
			)}
		</>
	);
}

export function SuggestForm({ onSubmit }: { onSubmit: Act<{ title: string; note: null }> }) {
	const [title, setTitle] = useState('');
	const [trouble, setTrouble] = useState<Trouble>();
	return (
		<form
			onSubmit={async (event) => {
				event.preventDefault();
				setTrouble(await onSubmit({ title: title.trim(), note: null }));
			}}
		>
			<TroubleNote trouble={trouble} />
			<p>{text.task.suggestWhat}</p>
			<label>
				{text.task.name}
				<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} required pattern=".*\S.*" autoComplete="off" autoFocus />
			</label>
			<button>{text.task.suggest}</button>
		</form>
	);
}

export function NoteForm({ label, submit, onSubmit }: { label: string; submit: string; onSubmit: Act<string | null> }) {
	const [note, setNote] = useState('');
	const [trouble, setTrouble] = useState<Trouble>();
	return (
		<form
			onSubmit={async (event) => {
				event.preventDefault();
				setTrouble(await onSubmit(note.trim() || null));
			}}
		>
			<TroubleNote trouble={trouble} />
			<label>
				{label}
				<textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3} autoFocus />
			</label>
			<button>{submit}</button>
		</form>
	);
}
