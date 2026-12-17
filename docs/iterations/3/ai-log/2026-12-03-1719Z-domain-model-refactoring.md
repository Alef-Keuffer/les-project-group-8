# Move the Pool's rules and the Leaderboard into the domain models

- **Who:** João Cerqueira.
- **Tools:** Claude Code desktop (Claude Opus 5.5), `gh stack`.
- **Outcome:** Implemented the [§6.1](../../../design/6-code-smells.md#61-comments--the-deadline-rule-on-list_all_picks) and [§6.2](../../../design/6-code-smells.md#62-data-class--pool-bet-and-leaderboardentry) refactorings as stacked PRs [#284](https://github.com/MESW-LES-2627/les-project-group-8/pull/284), [#286](https://github.com/MESW-LES-2627/les-project-group-8/pull/286), [#394](https://github.com/MESW-LES-2627/les-project-group-8/pull/394) and [#395](https://github.com/MESW-LES-2627/les-project-group-8/pull/395).
- **Delegated:** Moved the answer strategy onto the Bet, the creator, decider and deadline checks into `Pool.add_bet`, `Pool.answer` and `Pool.resolve`, the deadline rule for reading every User's Picks into `Pool.reveal`, and the counting and ranking into the scores models. Kept the order of the 400/403/409 checks, updated §5.1, §6 and `architecture.md`, and explained the State pattern, the lazy callables and the `pick_ids_to_judge` truncation check when João asked.
- **What we decided ourselves, and why:**
  - João asked whether the per-field refusals in each endpoint were needed and had them replaced, in the same PR, by one allow-list, `accept_only`, used by every endpoint that reads a body.
  - João noticed that the parsing was split: #286 first moved `parse_new_bet` into `pools/models.py` for `Pool.add_bet`, while `parse_new_pool` and its helpers stayed in `pools/service.py`. He had all parsing and its helpers moved into the models, so the pool service only loads, calls the Pool and saves.
  - `app.py` injected `bet_to_json` into the resolutions blueprint as `serialize_bet`, so that it would not import `pools/routes.py`, where the serializer had lived. Once the serializer had its own module, João had the injection replaced by a direct import, which adds no cycle.
  - He had `pools/presentation.py` renamed to `serializers.py`, since it clashed with the Bet's `presentation` field.
  - He kept `resolutions/` as its own module, because `PoolService` cannot call `PickService` without a cycle, and had its architecture paragraph rewritten.
  - He declined a deviation note in §6.2 for `Pool.add_bet` taking the raw payload instead of a parsed `NewBet`.
  - He kept State with the state derived from the deadline, as the professor approved, after checking it against the GoF roles.
- **Where it was wrong:**
  - Used a `Pool` as a dict key while counting Records, which fails because a `TextResolution` holds a dict. The tests caught it before the commit; [#394](https://github.com/MESW-LES-2627/les-project-group-8/pull/394) uses a list of pairs.
  - Left the module diagram in `architecture.md` showing `require_resolvable_bet()` and `validate_judgements()` after #286 removed them. Fixed in [#395](https://github.com/MESW-LES-2627/les-project-group-8/pull/395).
  - Tried to mark §6.2 as implemented in `design.md` before João asked. The edit was blocked and made only after he agreed.
- **How we checked:** `pytest` after every commit (222 passed, 2 skipped); the acceptance tests for US10–US20, US29, US31–US33 pin the check order, the shared ranks and the Records through the HTTP API. CI on each PR.
