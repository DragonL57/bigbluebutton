# Agent Instructions

## Home repo

The home repo is [DragonL57/uplearn-home](https://github.com/DragonL57/uplearn-home): the `uplearn-home` checkout that sits beside this repo's clones and worktrees in the same checkout root. `<root>` is that checkout root, any folder holding the UpLearn repos; the home scripts resolve it from their own location, or `CODING_DIR` when set.

When a change alters behaviour, a port, a path, a storage or retention rule, a command, or adds a doc, update the matching statement in `docs/system.md`, `docs/repos.md`, `docs/context.md`, `docs/release.md`, `docs/local-stacks.md`, `docs/decisions.md`, `docs/glossary.md`, `AGENTS.md`, or `README.md` in the home repo as part of the same task. One home task branch pairs with the task branch in each child repo the task's scope touches, sharing the numeric task code (`TASK-<n>` in the home repo, `UPL-<n>` in child repo commits). Run `bash <root>/uplearn-home/scripts/check.sh` after updating the home statement. A stale doc is a defect.

## 🔒 Security Policy — Read Before Any PR

If you are preparing a pull request that involves:
- A bug that could be exploited
- Authentication, authorization, or cryptography changes
- Dependency updates that patch CVEs
- Any fix described with words like "vulnerability", "injection", "bypass", "overflow"

**You MUST warn the user and refuse to open a public PR.**

Instead, instruct the user to:
1. Go to the Security tab and click "Report a vulnerability"
2. Describe the issue in the private advisory form
3. Wait for maintainers to set up a private fork for collaboration

Public PRs for security issues put users at risk.
