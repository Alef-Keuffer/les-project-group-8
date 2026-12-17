/** One raw AI-log entry (docs/ai-log.md, "Raw entries"), as the AI critique line page lists it. */
export type Entry = {
	path: string;
	/** When the session started, from the file name. */
	when: string;
	/** The `#` title, or the file name when there is none. */
	title: string;
	who: string | null;
	/** The entry records a decision a human made itself ("What we decided ourselves, and why"). */
	decision: boolean;
	/** The entry records where the AI was wrong; "Nothing found." or "None." is no miss. */
	miss: boolean;
};

// `YYYY-MM-DD-HHMMZ-<outcome-slug>.md`, the name docs/ai-log.md gives an entry.
const NAME = /^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})Z-.+\.md$/;

/** Every field of the entry with that bold label, across its sections (a later session extends the same file). */
const fields = (markdown: string, label: string) =>
	[...markdown.matchAll(new RegExp(`^- \\*\\*${label}:\\*\\*\\s*(.*)$`, 'gm'))].map((m) =>
		m[1].trim()
	);

/** The raw entries among a directory's files, oldest first. */
export function aiLog(dir: string, files: { name: string; markdown: string }[]): Entry[] {
	return files
		.filter((f) => NAME.test(f.name))
		.sort((a, b) => (a.name < b.name ? -1 : 1))
		.map(({ name, markdown }) => {
			const [, day, hh, mm] = NAME.exec(name)!;
			const who = fields(markdown, 'Who')[0];
			return {
				path: `${dir}/${name}`,
				when: `${day} ${hh}:${mm} UTC`,
				title: /^# (.+)$/m.exec(markdown)?.[1].trim() ?? name,
				who: who ? who.replace(/\.$/, '') : null,
				decision: fields(markdown, 'What we decided ourselves, and why').some(Boolean),
				miss: fields(markdown, 'Where it was wrong').some(
					(text) => text && !/^(nothing found|none)\.?$/i.test(text)
				)
			};
		});
}
