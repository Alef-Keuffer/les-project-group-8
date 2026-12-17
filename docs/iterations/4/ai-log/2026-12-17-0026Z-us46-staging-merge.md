# US46 combined with Bet editing and Pool deletion

- **Who:** João Cerqueira.
- **Tools:** OpenAI Codex (GPT-6).
- **Outcome:** Resolved the staging conflicts in [PR #546](https://github.com/MESW-LES-2627/les-project-group-8/pull/546).
- **Delegated:** Codex kept the Pool lock and Bet answer guards in the Pick write and aligned the lock order with Pool deletion. It combined the lock, edit and delete controls and updated the contract to describe editing while Picks are locked.
- **What we decided ourselves, and why:** Keep statement and presentation editable while the Pool is Locked. Changing Outcomes and answer type remains blocked.
- **How we checked:** Backend pytest passed 541 checks and Import Linter kept all five contracts. The frontend type check and 403 Vitest checks passed. The 19 browser checks for US46, US50 and US52 passed against local Supabase.
