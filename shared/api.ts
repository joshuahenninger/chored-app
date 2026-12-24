/** What the page sends the installer. The group's leader key itself never leaves the page. */
export interface InstallRequest {
	leaderKeyHash: string;
}

export type InstallProblem =
	/** The leader approved no account, or more than one. */
	| { is: 'accounts'; found: number }
	/** Cloudflare refused a step, in its own words. */
	| { is: 'refused'; message: string };

export type InstallAnswer = { url: string } | { problem: InstallProblem };

/** What a group's Worker tells a leader about the group. */
export interface GroupInfo {
	created: string;
}
