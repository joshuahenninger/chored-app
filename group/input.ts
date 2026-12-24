import type { Role } from '../shared/api.ts';
import { Refusal } from './refusal.ts';

// Reads what a request sent. Anything that isn't right is refused here, so the rules never see it.

export type Input = Record<string, unknown>;

function read(input: Input, field: string, isRight: RegExp): string {
	const value = input[field];
	if (typeof value !== 'string' || !isRight.test(value.trim())) throw new Refusal({ is: 'input' });
	return value.trim();
}

export const readName = (input: Input) => read(input, 'name', /^.{1,30}$/u);
export const readFace = (input: Input) => read(input, 'face', /^\d{4}$/);
export const readRole = (input: Input) => read(input, 'role', /^(leader|member)$/) as Role;
export const readPin = (input: Input) => read(input, 'pin', /^\d{4}$/);
export const readAbout = (input: Input) => read(input, 'about', /^.{1,60}$/u);
export const readId = (input: Input, field: string) => read(input, field, /^[\w-]{1,64}$/);
