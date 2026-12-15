export const PRODUCT_NAME = 'Pooling With Friends';

export function pageTitle(...parts: (string | null | undefined)[]): string {
	return [...parts.filter(Boolean), PRODUCT_NAME].join(' · ');
}
