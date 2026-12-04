# Road to 1.0

Started 2026-12-03 from 0.1.0-beta.8. The goal: work through
[todo.md](../todo.md), [BUGLIST.md](../BUGLIST.md) and [bugslist.md](../bugslist.md)
and ship 1.0.

## Backups

Each phase starts with a git tag pushed to GitHub. To undo a phase and
everything after it, reset to the tag:

```powershell
git reset --hard v1.0-phase1-start
```

To undo only one phase, revert its commits (`git log v1.0-phaseN-start..v1.0-phaseN+1-start`).

| Tag | Before |
|---|---|
| v1.0-phase0-start | anything for 1.0 (the token ring, 2a33131e, is the last commit) |

## Decisions taken without the GM

Some items in todo.md waited on the GM's answer. To keep going, the proposal
written in todo.md was taken. Each can be changed later.

## Phases

