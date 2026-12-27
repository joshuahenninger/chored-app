import type { Task, Template } from '../shared/api.ts';

/** The repeating tasks that aren't on the board now, soonest first. */
export function comingUp(templates: Template[], tasks: Task[]): Template[] {
	// The group names each task after its template and its turn.
	return templates.filter(({ id }) => !tasks.some((task) => task.id.startsWith(`${id}_`)));
}
