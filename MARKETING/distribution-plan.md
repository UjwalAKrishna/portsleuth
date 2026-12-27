# Distribution plan

Nothing here has been done yet: the package is not published, the site is not deployed and the repository is
private.

## Repository metadata

Description (under 160 characters):

> Terminal UI that shows what owns each local port (command, git repo and branch, Docker container, uptime, memory) before you kill it.

```sh
gh repo edit UjwalAKrishna/portsleuth \
  --description "Terminal UI that shows what owns each local port (command, git repo and branch, Docker container, uptime, memory) before you kill it." \
  --homepage "https://portsleuth.pages.dev" \
  --add-topic cli,tui,terminal,port,ports,localhost,process,process-manager,kill-process,port-killer,developer-tools,devtools,nodejs,typescript,docker,git,lsof,cross-platform
```

## Order of work

1. Make the repository public. npm does not generate provenance for private repositories, so this comes before
   the first release. (GitHub: Settings > General > Danger Zone > Change visibility.)
2. Deploy the site, so the links in the package and README resolve.
3. Upload the social preview image.
4. Release `v1.0.0`.
5. Check the published package, then announce using `launch-pack.md`.

## Cloudflare Pages

- [ ] `npx wrangler login`
- [ ] `npx wrangler pages project create portsleuth --production-branch main --force`
- [ ] `npx wrangler pages deploy website --project-name portsleuth --branch main`
- [ ] Confirm the project received the name `portsleuth` and the URL `https://portsleuth.pages.dev`. If the URL
      differs, update the canonical URL, Open Graph tags, `robots.txt`, `sitemap.xml`, `package.json` and the README.
- [ ] Open the site, check the video, replay and copy buttons, and look for console errors.

## Social preview

- [ ] GitHub repository Settings > Social preview > upload `assets/og-preview.png`.

## npm

Facts checked against npm's documentation on 2026-12-27:

- Provenance is not generated for private repositories.
- Trusted publishing needs npm CLI 11.5.1 or later and Node 22.14.0 or later.
- With trusted publishing from GitHub Actions, provenance is automatic and `--provenance` is not required.
- A new trusted publisher configuration must complete its first successful publish within 2 days, or it expires.
- The trusted publisher is configured in the package's settings page on npmjs.com, with owner
  `UjwalAKrishna`, repository `portsleuth`, workflow `release.yml` and environment `npm`.

Because that settings page belongs to an existing package, the very first publish probably needs the
`NPM_TOKEN` fallback (verify on npmjs.com; the documentation does not state this outright).

- [ ] `npm view portsleuth` still returns "not found" (the name is free).
- [ ] Create the `npm` environment: repository Settings > Environments.
- [ ] First publish, if a token is needed:
  - [ ] Create a short-lived npm access token and save it as the `NPM_TOKEN` secret of the `npm` environment.
  - [ ] In a pull request to `develop`, edit `.github/workflows/release.yml` as its comment describes:
        `registry-url` on `setup-node` and `NODE_AUTH_TOKEN` on the publish step. This must be on `main`
        before the tag is created.
- [ ] Release (see below), then check `npx portsleuth@latest --version` and the provenance note on the
      package page.
- [ ] Configure the trusted publisher on npmjs.com shortly before the next release, so the first publish with it
      happens within 2 days. Then remove the token fallback from the workflow, delete the secret and revoke
      the token.

Search keywords are already in `package.json`: port, ports, lsof, kill-port, process, process-manager,
terminal, tui, cli, localhost, listening-ports, port-killer, developer-tools, dev-server.

## Release branch, tag and GitHub Release

- [ ] `git checkout develop && git pull && git checkout -b release/v1.0.0 && git push -u origin release/v1.0.0`
- [ ] `gh pr create --base main --title "chore(release): 1.0.0" --body "Release 1.0.0."`
- [ ] Wait for CI, then merge with a merge commit: `gh pr merge --merge`
- [ ] `git checkout main && git pull && git tag v1.0.0 && git push origin v1.0.0`
- [ ] `release.yml` checks that the tag is on `main` and matches `package.json`, publishes to npm and creates the
      GitHub Release with generated notes and the package tarball.
- [ ] Read the generated notes and edit them into a short changelog.
