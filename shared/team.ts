import type { SavedTeamwork, Task, TaskState, Teamwork } from './api.ts';

/** Everyone who is on a task or did it. Whoever claimed it is first, and then their team in the order they were added. */
export const doersOf = (state: TaskState): string[] => (state.is === 'claimed' || state.is === 'done' ? [state.by, ...(state.helpers ?? [])] : []);

/** What a task pays altogether, before a team splits it. */
export const worthOf = ({ reward, golden }: Pick<Task, 'reward' | 'golden'>): number => (golden ? reward * 2 : reward);

/** How a team is paid for a task. One that was saved as `chosen` splits the reward, and never pays more than that. */
export const teamworkOf = ({ teamwork }: { teamwork?: SavedTeamwork | null }): Teamwork | null => (teamwork?.is === 'chosen' ? { is: 'split', rest: { is: 'claimant' } } : (teamwork ?? null));

/** What a task pays each person on it, by their id. */
export function sharesOf(task: Pick<Task, 'reward' | 'golden' | 'teamwork' | 'state'>): Map<string, number> {
	const team = doersOf(task.state);
	const worth = worthOf(task);
	const teamwork = teamworkOf(task);
	const everyone = (share: number) => new Map(team.map((person) => [person, share]));
	if (teamwork?.is !== 'split') return everyone(worth);

	const { rest } = teamwork;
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
