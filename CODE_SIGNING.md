# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

This page is the project’s code signing policy. The maintainers sign only binaries built from this public repository by the project’s CI workflow, and approve each release manually.

## Team roles

> The GitHub username below is a placeholder until the repository owner fills it in before publishing.

- **Author / maintainer**: [@LiuDi-wq](https://github.com/LiuDi-wq) — trusted to modify the source code and build configuration.
- **Reviewer**: @LiuDi-wq — every change proposed by someone who is not a committer must be reviewed by a maintainer before it is merged.
- **Approver**: @LiuDi-wq — approves every signing request for a release after reviewing the diff and the build artifacts.
- All team members use multi-factor authentication on GitHub and on SignPath.

## What may be signed

- Windows release executables and the installer built from this repository’s source by the project’s CI workflow.
- Only maintainers of this project may request signing; each release request is manually approved.
- Changes to code, build scripts and CI configuration require the same review as code changes; build artifacts must come from this repository and be reproducible from source.

## Privacy policy

See [PRIVACY.md](PRIVACY.md).

## Distribution

Release binaries are published on this repository’s GitHub Releases page with their SHA-256 checksums. The source code is available in this repository under the MIT License.
