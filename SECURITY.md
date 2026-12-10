# Security policy

## Reporting a vulnerability

Report a vulnerability privately through GitHub: open the [Security tab](https://github.com/Emmyme/nerla/security/advisories/new) of this repository and choose **Report a vulnerability**.

**Please don't open a public issue or discussion for a security problem.**

## Supported versions

| Version            | Supported |
| ------------------ | --------- |
| The latest release | Yes       |
| Older releases     | No        |

## Verifying a release

Both release images, `nerla-server` and `nerla-web`, are signed with cosign. To check an image's signature, replace `<image>` with one of them and `<tag>` with the release, such as `v0.3.0`:

```bash
cosign verify ghcr.io/emmyme/<image>:<tag> \
  --certificate-identity-regexp '^https://github\.com/Emmyme/nerla/\.github/workflows/release\.yml@refs/tags/v[0-9]+\.[0-9]+\.[0-9]+$' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Each release's SBOM is attached to its image as an attestation. To read it:

```bash
docker buildx imagetools inspect ghcr.io/emmyme/<image>:<tag> --format '{{ json .SBOM }}'
```

## Security measures

- **Secret scanning** with TruffleHog on every push and pull request
- **Static analysis** with Semgrep and CodeQL
- **Dependency auditing** with `yarn npm audit` on every push and pull request, and Dependabot security updates
- **Container scanning** with Grype on every push and pull request, and weekly
- **Strong passwords** required on sign-up and password reset
- **Signed sessions** in an HttpOnly cookie
- **Input validation** with Zod schemas on every API endpoint
- **No SQL injection**, since every query is parameterized through Drizzle ORM

How a running install is protected, from HTTPS to rate limits, is in [SETUP.md](SETUP.md#optional-hardening).
