# Lab Desktop

Lab Desktop is a fork of [GitHub Desktop](https://github.com/desktop/desktop)
for computers that several people share under one Windows account, such as
a lab PC. Each person picks who they are before committing, so every commit
is credited to the right person on GitHub, while pushing and pulling keep
using the one account that's signed in.

It's based on GitHub Desktop 3.7.3-beta1 (`release-3.7.3-beta1`), whose
"managed commit identity" code gives Desktop one place to supply the name
and email for every Git command it runs.

## How the committer picker works

Turn it on in **File ▸ Options ▸ Git ▸ Author ▸ Shared computer** and add
the people who use the computer. Then, in the Changes tab:

- The avatar next to the commit summary shows who is committing. Click it to
  choose a person, or to add or edit people.
- A line above the commit button says **Committing as Alice**, or asks
  someone to choose. The commit button stays disabled until someone is
  chosen.

Desktop passes the chosen name and email to Git as the author and committer
of every operation that writes commits: commits, amends, merges,
cherry-picks, reverts, rebases, squashes and Copilot commits. It does this
with environment variables on each Git process, so it never changes the
global or repository Git configuration, and other apps on the computer are
unaffected.

While nobody is chosen, Git refuses to write commits, merge commits, tags or
any other object that carries a name, and Desktop explains how to choose.
Fetching, pushing, fast-forward pulls, switching and renaming branches and
undoing commits still work. Stashing also works, because stash entries never
leave the computer.

The chosen person is forgotten:

- when the app starts, so every session begins with nobody chosen
- after a period with no keyboard or mouse input on the computer (15 minutes
  by default; configurable, or never)
- when the screen locks or the computer sleeps (on by default)
- after each commit, if you turn that on

### Choosing email addresses

GitHub links a commit to an account only by its email address. Use an
address that's verified on the person's GitHub account, or their GitHub
no-reply address, `ID+username@users.noreply.github.com`, shown at
<https://github.com/settings/emails>.

### What it doesn't do

The picker records who should get credit; it doesn't prove who wrote a
commit. Anyone at the computer can choose anyone, as with plain Git. If you
need an audit trail, use per-person commit signing.

Pushing and pulling use the signed-in account, so GitHub's activity view
shows that account as the pusher. GitHub's Terms of Service say a login may
only be used by one person; consider whether a shared account suits your
organization, or have each person sign in and assign repositories to
accounts, which this version of Desktop also supports.

## Differences from GitHub Desktop

- **Committer picker**: `app/src/lib/committers.ts`,
  `app/src/lib/stores/committer-store.ts`, `app/src/ui/committers/` and
  `app/src/ui/preferences/committer-settings.tsx`, with small hooks in
  `managed-commit-identity.ts`, `git/core.ts`, `git/spawn.ts`,
  `ui/changes/commit-message.tsx`, `ui/preferences/`, `ui/index.tsx` and
  the main process (screen lock and idle time).
- **Name and icons**: the product is named Lab Desktop and installs as
  `LabDesktop`, so it can sit beside GitHub Desktop with its own settings.
  GitHub's logos are replaced by an original icon; see
  [script/icons/README.md](script/icons/README.md).
- **No automatic updates**: GitHub's update feed would replace this fork
  with GitHub Desktop, so builds don't check for updates. To use an update
  feed of your own, set `DESKTOP_UPDATES_URL` when building.
- **PKCE for signing in**: signing in to GitHub.com or GHE.com sends only a
  hash of a one-time verifier, and redeeming the authorization code needs
  the verifier itself, which never leaves the app (RFC 7636). An
  intercepted code is useless even though the development app's secret is
  public. Signing in to GitHub Enterprise Server works as before.
- **No usage data**: GitHub Desktop sends usage stats to GitHub's telemetry
  service. This fork sends them only if you set `DESKTOP_USAGE_STATS_ENDPOINT`
  when building, the same way upstream already handles error reports
  (`DESKTOP_ERROR_REPORTING_ENDPOINT`).

## Building on Windows

You need Node.js 22.12 or later, npm 11.17 or later, Python 3, and Visual
Studio Build Tools with the C++ workload. The native modules compile from
source during installation.

```shellsession
$ npx npm@11 ci
$ npx npm@11 run build:dev
$ npx npm@11 start
```

`npx npm@11` runs a current npm without changing the one installed with
Node. If Python isn't on your `PATH`, point node-gyp at it for the install,
for example `$env:npm_config_python = "C:\path\to\python.exe"` in PowerShell.

To make the Windows installer yourself, set `RELEASE_CHANNEL=production`,
then run `npx npm@11 run build:prod` and `npx npm@11 run package`. The
installer, `dist/LabDesktopSetup-x64.exe`, isn't code-signed, so Windows
warns before running it. Releases are built on GitHub instead; see
[Versions and releases](#versions-and-releases).

### Signing in

Builds sign in through GitHub Desktop's development OAuth app unless you set
`DESKTOP_OAUTH_CLIENT_ID` and `DESKTOP_OAUTH_CLIENT_SECRET` when building.
Organizations that restrict third-party OAuth apps don't allow that app, so
their private repositories look as if they don't exist: "The repository does
not seem to exist anymore." Don't ask for it to be approved, because its
secret is published in GitHub Desktop's source. Instead, use SSH remotes,
which don't depend on the app's sign-in, or register your own OAuth app and
have the organization approve it.

## Versions and releases

Lab Desktop's version is `X.Y.Z-labNNN`. `X.Y.Z` is the GitHub Desktop
release it's based on, and `NNN` numbers lab releases, starting at `001` for
each `X.Y.Z`. Keep all three digits: the Windows installer only upgrades to a
newer version, and it compares the part after the hyphen as text, so
`lab010` sorts after `lab009` but `lab10` would sort before `lab9`.

To publish a release:

1. Set the version in `app/package.json` and in the two `"version"` fields
   at the top of `app/package-lock.json`, then commit.
2. Tag that commit with `v` and the version, and push the tag:

   ```shellsession
   $ git tag v3.7.3-lab002
   $ git push origin v3.7.3-lab002
   ```

The **Lab Desktop release** workflow then runs the fork's tests, builds the
Windows installers on a GitHub runner and publishes them as a GitHub
release. It stops if the tag and version don't match. To try a build without
publishing, run the workflow from the Actions tab without a tag; the
installers are attached to the run.

The other workflows come from GitHub Desktop and are disabled in this fork,
except CI, which checks pull requests. Merges from GitHub Desktop can add
new workflows, so check the Actions tab after each one.

## Updating from GitHub Desktop

The `upstream` remote points at desktop/desktop. To move to a newer release:

```shellsession
$ git fetch upstream --tags
$ git merge release-<version>
```

The version in `app/package.json` and `app/package-lock.json` will conflict;
resolve it to the new `X.Y.Z` with `-lab001`. The fork's other changes are
kept small and in separate files where possible so that merges stay easy.
Check the files listed above after each merge, and run
`npm test -- app/test/unit/committers-test.ts app/test/unit/git/committers-test.ts app/test/unit/oauth-pkce-test.ts`.

## Known gaps

- About 125 messages in the app still say "GitHub Desktop".
- Creating a repository while nobody is chosen creates it without its
  initial commit; choose who's committing, then commit the files.
- macOS builds need `Assets.car` regenerated with Xcode; see
  [script/icons/README.md](script/icons/README.md).
- The app still registers GitHub Desktop's `x-github-client` protocol, so
  with both apps installed, "Open with GitHub Desktop" links on GitHub.com may
  open either one. Builds with your own OAuth app also share GitHub Desktop's
  sign-in protocol.

## License

GitHub Desktop is released under the [MIT license](LICENSE), and so is this
fork; keep the original copyright notice. The MIT grant doesn't cover
GitHub's trademarks or logos, which is why this fork has its own name and
icon. Git and the Git logo are trademarks of Software Freedom Conservancy;
the Git trademark policy doesn't allow using the Git logo as another
product's icon, so it isn't used here either.
