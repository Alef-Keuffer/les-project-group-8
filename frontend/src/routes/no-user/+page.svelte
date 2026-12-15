<script lang="ts">
	import { pageTitle } from '#lib/site.ts';
</script>

<svelte:head>
	<title>{pageTitle('No User for this account')}</title>
</svelte:head>

<!-- Where Flask's 403 sends people: the token is valid, but its Account has no User. -->
<div class="mx-auto max-w-xl rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
	<h1 class="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
		Your account has no User
	</h1>
	<p class="mt-4 text-sm leading-relaxed text-[var(--text-muted)]">
		You are logged in, but the app has no User for your account, so you can't create pools or make
		picks. This should not happen: every account gets a User when it signs up.
	</p>
	<p class="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
		Log out and sign up again with another email, or ask the team to restore your User.
	</p>

	<div class="mt-7 flex items-center gap-4 border-t border-[var(--border)] pt-5">
		<form method="POST" action="/logout">
			<button
				type="submit"
				class="cursor-pointer rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)]"
			>
				Log out
			</button>
		</form>
		<a href="/" class="text-sm text-[var(--text-muted)] transition hover:text-[var(--text)]">Home</a>
	</div>
</div>
