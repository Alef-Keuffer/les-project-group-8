const DEADLINE_OPTIONS: Intl.DateTimeFormatOptions = {
	year: 'numeric',
	month: 'short',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
};

const SHORT_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
	month: 'short',
	day: 'numeric',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
};

const deadlineFormatter = new Intl.DateTimeFormat('en-GB', DEADLINE_OPTIONS);
const shortDateFormatter = new Intl.DateTimeFormat('en-US', SHORT_DATE_OPTIONS);

/** Formats an ISO timestamp in the viewer's local time zone (or an explicit `timeZone`). */
export function formatDeadline(iso: string, timeZone?: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	const formatter = timeZone
		? new Intl.DateTimeFormat('en-GB', { ...DEADLINE_OPTIONS, timeZone })
		: deadlineFormatter;
	return formatter.format(date);
}

/** Short local date and time for compact card labels, e.g. "Dec 6, 21:35". */
export function formatShortDate(iso: string, timeZone?: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	const formatter = timeZone
		? new Intl.DateTimeFormat('en-US', { ...SHORT_DATE_OPTIONS, timeZone })
		: shortDateFormatter;
	return formatter.format(date);
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Remaining time until `iso` (e.g. "02d 14h 22m left"), or null if already passed. */
export function formatTimeLeft(iso: string, nowMs: number = Date.now()): string | null {
	const target = new Date(iso).getTime();
	if (Number.isNaN(target)) return null;
	const diff = target - nowMs;
	if (diff <= 0) return null;

	const days = Math.floor(diff / DAY);
	const hours = Math.floor((diff % DAY) / HOUR);
	const minutes = Math.floor((diff % HOUR) / MINUTE);
	const pad = (value: number) => String(value).padStart(2, '0');

	if (days > 0) {
		return `${pad(days)}d ${pad(hours)}h ${pad(minutes)}m left`;
	}
	if (hours > 0) {
		return `${pad(hours)}h ${pad(minutes)}m left`;
	}
	return `${Math.max(1, minutes)}m left`;
}

/** True when the deadline is still ahead and within 24 hours. */
export function isClosingSoon(iso: string, nowMs: number = Date.now()): boolean {
	const target = new Date(iso).getTime();
	if (Number.isNaN(target)) return false;
	const diff = target - nowMs;
	return diff > 0 && diff <= DAY;
}

/** 1–2 uppercase initials from a display name, for compact avatar badges. */
export function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return '?';
	if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
	return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Converts an ISO timestamp to the local-time string expected by <input type="datetime-local">. */
export function toLocalInput(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
		date.getHours()
	)}:${pad(date.getMinutes())}`;
}

/** Converts a datetime-local value (local time) to UTC ISO, or null if invalid. */
export function localInputToIso(value: string): string | null {
	if (!value) return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
