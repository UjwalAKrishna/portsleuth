# Contributing to portsleuth

Thanks for your interest in portsleuth. This document covers local setup, the checks every change must pass,
and the branch and commit conventions.

## Setup

Requirements: Node.js 22 or later and npm.

```sh
git clone https://github.com/UjwalAKrishna/portsleuth.git
cd portsleuth
npm ci
```

## Checks

Run all of these before opening a pull request. Each must pass.

```sh
npm run lint        # Biome lint and format check
npm run typecheck   # tsc --noEmit
npm run build       # compile to dist/
npm test            # node:test suite
```

## Branches

Branch from `develop`. Name branches with one of these prefixes, followed by a short kebab-case description:

- `feat/` for a new feature
- `fix/` for a bug fix
- `core/` for foundational project work
- `docs/` for documentation only
- `chore/` for tooling and maintenance
- `refactor/` for code changes that do not alter behaviour

Example: `fix/windows-docker-ports`.

```sh
git checkout develop && git pull
git checkout -b fix/windows-docker-ports
```

## Commits

Commits follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short imperative summary>
```

- Use the same types as the branch prefixes: `feat`, `fix`, `core`, `docs`, `chore`, `refactor`.
- Keep the summary lower case, imperative, and without a trailing full stop.
- Make one small change per commit. Add a body only when the reason is not obvious from the subject.

## Pull requests

- Open pull requests against `develop`, not `main`.
- Use a Conventional Commits style title.
- Describe the change in a short summary, list the changes, and state the commands you ran and their results.
- Keep pull requests focused. Unrelated changes belong in separate pull requests.

## Scope

portsleuth does what [SPEC.md](SPEC.md) describes. Changes that add features outside the specification should
start as an issue so the scope can be discussed first.

## Reporting bugs and security issues

Use the bug report template for ordinary bugs. For security issues, follow [SECURITY.md](SECURITY.md).

## Code of conduct

Participation in this project is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).
