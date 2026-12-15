/** A text field from a submitted form; '' when missing or a file. */
export function readField(form: FormData, key: string): string {
	const value = form.get(key);
	return typeof value === 'string' ? value : '';
}

export const inputBaseClass =
	'w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-subtle)] outline-none transition focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]';
export const inputClass = `mt-1.5 ${inputBaseClass}`;
export const labelClass =
	'block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]';
export const errorClass = 'mt-1.5 text-xs font-medium text-[var(--danger)]';
export const submitClass =
	'cursor-pointer rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50';
export const secondaryButtonClass =
	'cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-50';
/**
 * A checkbox or radio. `@tailwindcss/forms` fills a checked one with its text colour, but a `bg-*` utility
 * outranks that, so the checked fill is set here too.
 */
export const choiceInputClass =
	'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--accent)] checked:border-[var(--accent)] checked:bg-[var(--accent)] focus:ring-[var(--accent)]';
