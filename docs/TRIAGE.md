# Triage: how issues and PRs are handled

Goal: nobody who opens an issue or a PR goes without an answer. Someone who gets a quick reply comes back; someone who waits two weeks does not.

## Response times

| What | First response | Review |
|---|---|---|
| New issue | 48 h | — |
| PR from a first-time contributor | 48 h | 5 days |
| PR from a returning contributor | 72 h | 7 days |
| Security bug or leaked key | Same day | Same day |

A "first response" can be just: thanks, I'll look at it on Thursday.

## Labels

| Label | What for |
|---|---|
| `triage` | Just arrived, not looked at yet (the templates add it). Remove it when you reply. |
| `bug` | Something does not work the way the documentation says. |
| `idea` | Feature proposal. |
| `good first issue` | Under 1 hour, one or two files, with written steps. |
| `help wanted` | Bigger, but well defined. |
| `galeria` | Caption styles, effects, scenes, sounds and music genres. |
| `i18n` | Panel translations. |
| `necesita-info` | Missing `npm run doctor` output, steps or OS. Close after 14 days without a reply, with a kind message. |
| `duplicado`, `no-se-hara` | Close with a link to the other issue, or explain why in one sentence. |

## Steps for each new issue

1. Is it a bug? Try to reproduce it. If information is missing, ask for the `npm run doctor` output and the steps, and add `necesita-info`.
2. Does it include keys, personal paths or someone else's videos? Edit it to remove them and let the author know.
3. Is it an idea? Say whether it fits (free, local, simple for people who don't code). If it fits and it is small, turn it into a `good first issue` using the format in [ISSUES_INICIALES.md](ISSUES_INICIALES.md): context, files, steps and "done when".
4. Remove `triage`.

## Assigning work

- Whoever comments "I'll take it" gets it: assign it to them and thank them.
- If there is no PR or comment after 10 days, ask kindly. After 14 days it is released.
- One `good first issue` at a time per new contributor.
- Always keep at least 5 open, unassigned `good first issue`s. When there are fewer than 5, pull more from the idea list.

## Reviewing a PR

1. CI must pass (`node --test`, `revisar-publicacion` and an up-to-date gallery). If it fails, explain what fails in one sentence and how to fix it.
2. Try it locally with the PR's screenshot or GIF next to it.
3. For styles, effects and scenes: does it look good on a phone? Does it have `autor`? Is it deterministic (no `Math.random`, `Date` or `setTimeout`)?
4. For sounds: is it synthesized and not copied from a file? Does it sound soft under a voice?
5. Licenses: no third-party fonts, music, images or sound effects without a license that allows redistribution.
6. For small changes (a typo, a name), make them yourself with "suggested changes", or directly on the branch if allowed, instead of asking for another round.
7. When merging: squash with a clear message and thank them, mentioning what it adds. If it is their first PR, say so.

## After merging

- Run `npm run galeria` if the contributor did not.
- If it is their first contribution, add them to the thank-you section of the next release notes.
- Every month: a short post with what is new in the gallery and the names of who made it.

## What is not accepted

- Changes that upload videos or audio to a server without the user turning it on.
- Reading Claude credentials or tokens, or using the Claude subscription outside Claude Code.
- Big new dependencies without discussing them first in an issue.
- Mass-generated or untested PRs.
