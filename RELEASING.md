# Releasing

Pushing a version tag publishes the package to [npm](https://www.npmjs.com/package/xinfra-js)
(`.github/workflows/release.yml`). The tag must match the version in `package.json`.

1. Update `CHANGELOG.md`
2. Bump the version, commit and tag: `pnpm version 1.0.0`
3. Push: `git push origin main --follow-tags`

First time only: the package does not exist on npm yet, so either

- publish the first version by hand: `pnpm check && npm publish --access public`, or
- add an npm access token as the `NPM_TOKEN` secret of the repository.

Then set up trusted publishing on npmjs.com (package settings → Trusted publisher → GitHub
Actions, workflow `release.yml`), and the token is not needed any more.
