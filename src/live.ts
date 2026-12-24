import type { GroupView } from '../shared/api.ts';
import { type Answer, ask, type SavedGroup } from './group.ts';

const HEARTBEAT = 30_000;
const LONGEST_WAIT = 30_000;

/** Keeps a live connection to a group, and passes on what it hears. Returns a function that stops. */
export function follow(group: SavedGroup, hear: (news: Answer<GroupView>) => void): () => void {
	let socket: WebSocket | undefined;
	let retry = 0;
	let wait = 1000;
	let isAnswered = true;

	function connect() {
		clearTimeout(retry);
		isAnswered = true;
		const current = new WebSocket(`${group.url.replace(/^http/, 'ws')}/live`, ['chored', group.secret]);
		socket = current;
		current.onmessage = ({ data }) => {
			wait = 1000;
			isAnswered = true;
			if (data === 'pong') return;
			const news = JSON.parse(data);
			hear('problem' in news ? news : { ok: news });
		};
		current.onclose = () => {
			if (current === socket) retry = window.setTimeout(check, wait);
		};
	}

	/** A page can't see why a live connection was refused, so this asks the usual way before it tries again. */
	async function check() {
		wait = Math.min(wait * 2, LONGEST_WAIT);
		const answer = await ask(group, 'GET /group');
		if (!socket) return;
		if ('ok' in answer || answer.problem.is === 'key') hear(answer);
		const isLost = 'problem' in answer && answer.problem.is === 'key';
		if (!isLost && socket.readyState > WebSocket.OPEN) connect();
	}

	// A phone that slept or changed networks can hold a dead connection that never reports it.
	const heartbeat = setInterval(() => {
		if (socket?.readyState !== WebSocket.OPEN) return;
		if (!isAnswered) {
			socket.close();
			return connect();
		}
		isAnswered = false;
		socket.send('ping');
	}, HEARTBEAT);

	const wake = () => document.visibilityState === 'visible' && void check();
	document.addEventListener('visibilitychange', wake);
	connect();

	return () => {
		const last = socket;
		socket = undefined;
		clearTimeout(retry);
		clearInterval(heartbeat);
		document.removeEventListener('visibilitychange', wake);
		last?.close();
	};
}
