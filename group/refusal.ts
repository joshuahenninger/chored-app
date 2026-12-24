import type { GroupProblem } from '../shared/api.ts';

/** A request the group turns down. */
export class Refusal extends Error {
	readonly problem: GroupProblem;
	constructor(problem: GroupProblem) {
		super(problem.is);
		this.problem = problem;
	}
}
