# One file per story holds its acceptance criteria

From iteration 4, each user story lives in its own file under `docs/stories/`.
That file holds the story sentence, its acceptance criteria (ACs), its MVP
outcome, its epic and any amendments to other stories' ACs. It is a living file,
not copied per iteration. The story's GitHub issue keeps only the story
sentence and a link to the file. Status, estimate and assignee are not in the
file: they come from the issue and the board. The iteration 0–3 documents stay
frozen on their tags.

We chose this because every fact should have one home that everything else
links to. In iteration 3 the AC tables were copied from
`i03.d003-user-stories.md` into the issue bodies. In iteration 4 they lived only
in the issues. A file is versioned on the tag the staff grade, changes through a
reviewed pull request, and can be read by agents and by the CI job that
generates the AC-to-test map.

## Considered options

- **One `iNN.d003-user-stories.md` per iteration** (iterations 0–3): a
  700-line document copied every iteration, with each story's status typed
  into its heading. Agents had to load all of it to edit one story.
- **The issue body as the home** (iteration 4): an issue body is not on the
  tag, has no review, and CI cannot read it without the API.

## Consequences

- Changing an AC needs a pull request.
- A test names the AC ids it checks, so the AC-to-test map is generated rather
  than written by hand.
