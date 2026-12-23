---
name: pipeline
description: Executa uma tarefa pelo pipeline de entrega do Agent Fleet - Tech Lead planeja, Engenheiro implementa, QA testa e DevOps sobe para o git - com retrabalho automático quando o QA reprova. Use quando o usuário pedir para rodar o pipeline ou passar uma tarefa pelo fluxo completo.
argument-hint: "<descrição da tarefa>"
---

Run this task through the four-stage delivery pipeline: $ARGUMENTS

You are the orchestrator. Delegate every stage to its subagent with the Agent tool and keep your own messages short; the stages hand work to each other through files, so do not paste their reports into the next prompt.

## Setup

1. If the task above is empty, ask the user for it and stop.
2. Make a short slug from the task (lowercase, hyphens, up to 40 characters).
3. Create the folder `.agent-pipeline/<slug>/` in the project root. Keep it out of git without changing tracked files: append `.agent-pipeline/` to `.git/info/exclude` if it is not there yet.
4. Tell the user in one line that the pipeline started and that `/agent-fleet-3d:fleet` shows it live.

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

Run the stages strictly in this order, one at a time, and wait for each to finish.

1. **Tech Lead**: subagent `agent-fleet-3d:tech-lead`. Prompt: the task text and the folder path. When it finishes, check that `PLAN.md` exists. If the Tech Lead reports a decision only the user can make, ask it in the next-step block and stop.
2. **Engenheiro**: subagent `agent-fleet-3d:engineer`. Prompt: the folder path, and "implemente o PLAN.md".
3. **QA**: subagent `agent-fleet-3d:qa`. Prompt: the folder path. Read the last line of `QA.md`.
   - `VEREDITO: APROVADO`: go to DevOps.
   - `VEREDITO: REPROVADO`: run the **Engenheiro** again with the prompt "retrabalho: corrija as falhas do QA.md", then **QA** again. Allow at most 2 rework rounds. If QA still fails after the second round, stop, tell the user what is still failing (from `QA.md`), put the decision they have to make in the next-step block, and do not run DevOps.
4. **DevOps**: subagent `agent-fleet-3d:devops`. Prompt: the folder path. Only after an approved QA.

## Finish

Reply with at most 6 lines: what was delivered, the QA verdict, the number of rework rounds, and the branch, commit and PR link from DevOps. Then add the next-step block, which does not count toward the 6 lines: with an open PR it is usually the review and merge, with the link; if DevOps could not push or open the PR, it is what the user must fix or run.
