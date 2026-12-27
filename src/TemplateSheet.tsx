import type { LeaderView, Person, Template } from '../shared/api.ts';
import { AskFirst, Sheet } from './forms.tsx';
import type { Trouble } from './group.ts';
import { TaskForm } from './TaskForm.tsx';
import { en as text } from './text/en.ts';

interface TemplateSheetProps {
	template: Template;
	lead: LeaderView;
	people: Person[];
	/** Makes a change, and closes the sheet when it worked. */
	save: (route: string, input: object) => Promise<Trouble | undefined>;
	onClose: () => void;
}

/** Lets a leader change a repeating task, or stop it. */
export function TemplateSheet({ template, lead, people, save, onClose }: TemplateSheetProps) {
	return (
		<Sheet title={text.templates.edit} onClose={onClose}>
			<p className="quiet">{text.templates.editMeans}</p>
			<TaskForm start={{ template }} lead={lead} people={people} submit={text.save} onSubmit={(details) => save('POST /templates/edit', { ...details, template: template.id })} />
			<AskFirst label={text.templates.remove} title={text.templates.removeTitle(template.title)} onYes={() => save('POST /templates/remove', { template: template.id })}>
				<p>{text.templates.removeMeans}</p>
			</AskFirst>
		</Sheet>
	);
}
