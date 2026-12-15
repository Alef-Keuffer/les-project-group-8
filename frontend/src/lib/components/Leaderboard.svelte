<script lang="ts">
	import type { LeaderboardEntry } from '#lib/types.ts';
	import FormerMemberTag from './FormerMemberTag.svelte';

	let { entries, currentUserId, recordHref = null }: {
		entries: LeaderboardEntry[];
		currentUserId: string | null;
		/** Where each participant's Record lives; no link without it. */
		recordHref?: ((userId: string) => string) | null;
	} = $props();
</script>

<section class="mt-8" aria-labelledby="leaderboard-heading">
	<h2 id="leaderboard-heading" class="text-xl font-bold tracking-tight text-[var(--text)]">Leaderboard</h2>
	{#if entries.length === 0}
		<p class="mt-4 text-sm text-[var(--text-muted)]">No picks in this pool yet.</p>
	{:else}
		<div class="mt-4 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
			<table class="w-full text-left text-sm">
				<thead class="border-b border-[var(--border)] bg-[var(--surface-2)] font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
					<tr>
						<th scope="col" class="px-4 py-3">Rank</th>
						<th scope="col" class="px-4 py-3">Participant</th>
						<th scope="col" class="px-4 py-3">Wins</th>
						<th scope="col" class="px-4 py-3">Losses</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-[var(--border)]">
					{#each entries as entry (entry.user.id)}
						<tr
							class={[
								entry.user.id === currentUserId
									? 'bg-[var(--accent-soft)] font-bold text-[var(--text)]'
									: 'text-[var(--text)]'
							]}
						>
							<td class="px-4 py-3 font-mono text-xs">{entry.rank}</td>
							<th scope="row" class="px-4 py-3" class:font-normal={entry.user.id !== currentUserId}>
								{#if recordHref}<a href={recordHref(entry.user.id)} class="underline decoration-[var(--border-strong)] underline-offset-2 hover:text-[var(--accent)]">{entry.user.name}</a>{:else}{entry.user.name}{/if}{entry.user.id === currentUserId ? ' (you)' : ''}{#if entry.former_member}<FormerMemberTag />{/if}
							</th>
							<td class="px-4 py-3 font-mono text-xs">{entry.wins}</td>
							<td class="px-4 py-3 font-mono text-xs">{entry.losses}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</section>
