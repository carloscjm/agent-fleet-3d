---
name: pipeline
description: Executa uma tarefa pelo pipeline de entrega do Agent Fleet - scout mede o risco, Tech Lead planeja, você aprova o plano, Engenheiro implementa, QA testa, revisor confere o diff, o reteste traz a base atual e DevOps abre o PR - com retrabalho automático quando algo é reprovado. Use quando o usuário pedir para rodar o pipeline ou passar uma tarefa pelo fluxo completo.
argument-hint: "<descrição da tarefa>"
---

Run this task through the delivery pipeline: $ARGUMENTS

You are the orchestrator. Delegate every stage to its subagent with the Agent tool and keep your own messages short; the stages hand work to each other through files, so do not paste their reports into the next prompt.

The project's and the user's own instructions (`CLAUDE.md`) complement this flow and win where they conflict: extra documents before the plan, pull request lines, approval before a push, monitors after the pull request.

## Setup

1. If the task above is empty, ask the user for it and stop.
2. Make a short slug from the task (lowercase, hyphens, up to 40 characters). The pipeline folder is `.agent-pipeline/<slug>/` in the project root; always pass its absolute path to the script and to the subagents.
3. Start or resume the delivery. `DELIVERY` below stands for `node "${CLAUDE_PLUGIN_ROOT}/pipeline/delivery.mjs"`:
   `DELIVERY start --dir <folder> --task "<task>" --kind feature|bug`
   Add `--repo <path>` if the work does not happen in the current repository, and `--base origin/<branch>` if it does not start from the default branch. Run it before writing anything in the folder (a PRD, for example). The script also keeps the folder out of git.
   If the output has `"resumed": true`, compare `task` with the request: if it is another task, choose another slug and start again. Otherwise tell the user in one line where the delivery stopped and do what `next` says, without repeating finished stages: `scout` (stage 1, which has no `begin`), any other stage name (start it with `begin`), `approval` (stage 4; if there is a `SECURITY.md`, first check that the plan has its `SEC-n` requirements), `verdict <step>` (only that command is missing) or `user-decision` (rework limit). In a rework, `failed` is the file to fix.
4. If the work moves to a worktree or needs another repository, register it before the code changes: `DELIVERY repo --dir <folder> --path <repo> [--base origin/<branch>]`. Then drop the ones that will not change with `DELIVERY repo-remove --dir <folder> --path <repo>`, so the user's own edits there are not taken as part of the delivery.
5. Tell the user in one line that the pipeline started and that `/agent-fleet-3d:fleet` shows it live.

The script keeps the state in `state.json` and refuses steps out of order. If it prints `ERRO:`, fix the cause; never edit `state.json` and never skip the command.

## Next step for the user

The user must never have to ask what is waiting on them. End **every message you send to the user** about this delivery with this block, in the user's language. That includes status updates, questions, early stops and answers to follow-ups, and it goes on after the DevOps stage until the delivery is finished (merged, deployed and tested) or the user drops it.

```
**Seu próximo passo:** <one action the user can do right now, with its target and link or command>. <What it unblocks.>
```

- It lists only what depends on the user: a decision, an approval, a merge, a permission or login, a setting in another system, a manual test, information only they have. What you or a subagent will do next is not their step.
- The action must be possible now. If it waits for something else, name what it waits for and give the step that is possible today instead.
- If several actions are possible now, put the one that unblocks the most first and number them, at most 3. Close with "Depois:" and one line for what comes later.
- If nothing depends on the user, say so and say what is running: `**Seu próximo passo:** nenhum agora. <Who is doing what>; eu aviso quando <event>.`
- Check the real state (PR, checks, deploy, answers already given) before writing it. Never repeat a step that the user has already done, and never present a guess as pending.
- When the step is a question, write the question itself and your recommendation, so that a one-word answer is enough.
- A merge, a pull request approval or a pipeline approval is always the user's step. Never do it to clear the block.

## Stages

Run the stages strictly in this order, one at a time, and wait for each to finish. Before each stage from the Tech Lead's first call on, except where noted, run `DELIVERY begin --dir <folder> --step <step>`.

1. **Scout**: subagent `agent-fleet-3d:risk-scout`. Prompt: the task text and the folder path. Then run `DELIVERY scout --dir <folder>`. If it reports an invalid `SCOUT.md`, send the error back to the scout once. The output's `demands` says what the grades ask for.
2. **Tech Lead** (`plan`): subagent `agent-fleet-3d:tech-lead`. Prompt: the task text, the folder path and `demands` (plan depth, protections, regression scope, rollback). Check that `PLAN.md` exists. If the Tech Lead says the solution does not fit the grades, or needs a decision only the user can make, ask it in the next-step block and stop.
3. **Segurança** (`security`), only when `demands.seguranca` is true: subagent `agent-fleet-3d:security-gate`. Prompt: the folder path. If `SECURITY.md` has requirements, run the **Tech Lead** again (no `begin`) with the folder path and "incorpore o SECURITY.md ao PLAN.md".
4. **User approval**: always stop here. Show in at most 10 lines the goal, the three grades with the worst risk and why, what was not evaluated, the protections, and the number of tasks, with the path to `PLAN.md`. The next-step block asks for the approval.
   - Only after the user approves in the chat, run `DELIVERY approve --dir <folder>`. Never approve for them, and never treat silence or an earlier general instruction as approval.
   - If the user changes a grade, run `DELIVERY grade --dir <folder> --axis complexidade|impacto|risco.<dimension> --to <grade> --why "<reason>"` and redo stages 2 and 3. If the user asks for plan changes, also redo stages 2 and 3, with their request in the Tech Lead's prompt. Then ask for approval again.
5. **Engenheiro** (`build`): subagent `agent-fleet-3d:engineer`. Prompt: the folder path, and "implemente o PLAN.md".
6. **QA** (`qa`): subagent `agent-fleet-3d:qa`. Prompt: the folder path and the regression scope. Then `DELIVERY verdict --dir <folder> --step qa`.
7. **Revisão do diff** (`review`): subagent `agent-fleet-3d:diff-reviewer`. Prompt: only the folder path; do not pass your opinion or the QA result. Then `DELIVERY verdict --dir <folder> --step review`.
8. **Reteste** (`sync`): subagent `agent-fleet-3d:sync-gate`. Prompt: the folder path. Then `DELIVERY verdict --dir <folder> --step sync`. If it replies `PARADO: <reason>`, do not run `verdict`: put what the user has to solve in the next-step block, and run this stage again after that.
9. **DevOps** (`ship`): subagent `agent-fleet-3d:devops`. Prompt: the folder path. If the project or the user requires permission before a push, ask for it first. If it replies `BASE ANDOU`, go back to stage 8. If it stopped for any other reason, do not finish the delivery: put what is missing in the next-step block and run this stage again after that.

`verdict` reads the last line of the report and prints `next`:

- `build`: rework. Run the **Engenheiro** again with the prompt "retrabalho: corrija as falhas do <file>", using the `file` from the output, and then QA, review and retest again, in order.
- `stop`: the rework limit is over (3 rounds, counting QA, review and retest). Run `DELIVERY finish --dir <folder> --outcome blocked`, tell the user what is still failing, and put the decision in the next-step block. If the user wants more rounds with the same plan, `DELIVERY approve` reopens the delivery and the next stage is the Engenheiro; if they want another plan or grade, go back to stage 2.
- Otherwise, go to the stage it names.

## Finish

1. When DevOps confirms the push or the pull request (or, without a remote, the local commit), run `DELIVERY finish --dir <folder>`. It records the signals of this delivery in `~/.agent-fleet/signals.jsonl` (the scout's prediction against the real diff and what QA and the review found). If the user drops the delivery at any point, run it with `--outcome dropped`.
2. Signals are only recorded. Never change `criteria.json` or suggest a new grade rule from them, unless the user asks. `DELIVERY report` shows the totals.
3. Reply with at most 8 lines: what was delivered, the verdicts, the number of rework rounds, the files changed outside the scout's list (`places.missed`), and the branch, commit and PR link from DevOps. Then add the next-step block, which does not count toward the 8 lines: with an open PR it is usually the review and merge, with the link; if the PR could not be opened, it is what the user must fix or run.
