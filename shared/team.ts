import type { Task, TaskState } from './api.ts';

/** Everyone who is on a task or did it. Whoever claimed it is first, and then their team in the order they were added. */
export const doersOf = (state: TaskState): string[] => (state.is === 'claimed' || state.is === 'done' ? [state.by, ...(state.helpers ?? [])] : []);

/** What a task pays altogether, before a team splits it. */
export const worthOf = ({ reward, golden }: Pick<Task, 'reward' | 'golden'>): number => (golden ? reward * 2 : reward);

/** What a task pays each person on it, by their id. Nothing, when whoever claimed it still has to say. */
export function sharesOf(task: Pick<Task, 'reward' | 'golden' | 'teamwork' | 'state'>): Map<string, number> | undefined {
	const team = doersOf(task.state);
	const worth = worthOf(task);
	const everyone = (share: number) => new Map(team.map((person) => [person, share]));
	if (task.teamwork?.is === 'chosen' && team.length > 1) {
		const said = task.state.is === 'done' && task.state.shares;
		// A leader can still add someone after the amounts were chosen, and they start with nothing.
		return said ? new Map(team.map((person) => [person, said[person] ?? 0])) : undefined;
	}
	if (task.teamwork?.is !== 'split') return everyone(worth);

	const { rest } = task.teamwork;
	const share = Math.floor(worth / team.length);
	const left = worth % team.length;
	switch (rest.is) {
		case 'nobody':
			return everyone(share);
		case 'up':
			return everyone(Math.ceil(worth / team.length));
		case 'everyone':
			return everyone(share + left);
		case 'claimant':
		case 'people': {
			const picked = rest.is === 'people' ? team.filter((person) => rest.people.includes(person)) : [];
			const takers = picked.length > 0 ? picked : team.slice(0, 1);
			// They take turns, one coin at a time, until nothing is left.
			return new Map(team.map((person) => [person, share + (takers.includes(person) ? Math.ceil((left - takers.indexOf(person)) / takers.length) : 0)]));
		}
	}
}
