/** The people who earned the same amount, and so share a place. */
export interface Place<Person> {
	/** What comes after a shared place skips ahead, so two who are first are followed by a third. */
	place: number;
	earned: number;
	people: Person[];
}

/** Groups people who are listed by what they earned, most first, into places. */
export function placesOf<Person extends { earned: number }>(ranked: Person[]): Place<Person>[] {
	const places: Place<Person>[] = [];
	for (const [index, person] of ranked.entries()) {
		const last = places.at(-1);
		if (last?.earned === person.earned) last.people.push(person);
		else places.push({ place: index + 1, earned: person.earned, people: [person] });
	}
	return places;
}
