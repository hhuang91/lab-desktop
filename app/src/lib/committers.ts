import { gitAuthorNameIsValid } from '../ui/lib/identifier-rules'

/**
 * Shared-computer committer picker.
 *
 * Several people use one operating system account and one signed-in account
 * on a shared computer. Before committing, each person chooses who they are.
 * Desktop then gives that name and email to every Git command that writes
 * commits, through environment variables, and never changes Git configuration.
 * Pushing and pulling keep using the signed-in account.
 */

/** A person who can be chosen as the author and committer of commits. */
export interface ICommitter {
  /** Stable identifier, so editing a name or email keeps the selection. */
  readonly id: string
  readonly name: string
  readonly email: string
}

/** Persisted settings for the committer picker. */
export interface ICommitterSettings {
  /** Whether people must choose who is committing on this computer. */
  readonly enabled: boolean

  /** The people who can be chosen, in the order they're listed. */
  readonly committers: ReadonlyArray<ICommitter>

  /**
   * Forget the chosen person after this many minutes without keyboard or
   * mouse input anywhere on the computer. Zero means never.
   */
  readonly idleMinutes: number

  /** Forget the chosen person when the screen locks or the computer sleeps. */
  readonly forgetOnLock: boolean

  /** Forget the chosen person after each commit made from the commit form. */
  readonly forgetAfterCommit: boolean
}

export const defaultCommitterSettings: ICommitterSettings = {
  enabled: false,
  committers: [],
  idleMinutes: 15,
  forgetOnLock: true,
  forgetAfterCommit: false,
}

/** Who is committing right now, as far as Git commands are concerned. */
export type CommitterState =
  | { readonly kind: 'disabled' }
  | { readonly kind: 'nobody' }
  | { readonly kind: 'selected'; readonly committer: ICommitter }

/** Describe why a committer name is invalid, if it is. */
export function getCommitterNameError(name: string): string | undefined {
  if (name.trim().length === 0) {
    return 'Enter a name.'
  }
  if (/[\0\r\n<>]/.test(name)) {
    return 'Name can’t contain angle brackets or line breaks.'
  }
  if (!gitAuthorNameIsValid(name)) {
    return 'Name can’t consist only of punctuation.'
  }
  return undefined
}

/** Describe why a committer email is invalid, if it is. */
export function getCommitterEmailError(email: string): string | undefined {
  const trimmed = email.trim()
  if (trimmed.length === 0) {
    return 'Enter an email address.'
  }
  if (/[\0\r\n<>\s]/.test(trimmed)) {
    return 'Email can’t contain spaces, angle brackets or line breaks.'
  }
  if (!/^[^@]+@[^@]+$/.test(trimmed)) {
    return 'Enter an email address, like name@example.com.'
  }
  return undefined
}

/** Whether both fields of a committer can be given to Git. */
export function isValidCommitter(
  committer: Pick<ICommitter, 'name' | 'email'>
): boolean {
  return (
    getCommitterNameError(committer.name) === undefined &&
    getCommitterEmailError(committer.email) === undefined
  )
}

/**
 * Describe the first problem with a list of committers, if there is one:
 * an invalid entry or the same email listed twice.
 */
export function getCommitterListError(
  committers: ReadonlyArray<Pick<ICommitter, 'name' | 'email'>>
): string | undefined {
  const emails = new Set<string>()
  for (const committer of committers) {
    const error =
      getCommitterNameError(committer.name) ??
      getCommitterEmailError(committer.email)
    if (error !== undefined) {
      const who = committer.name.trim() || committer.email.trim() || 'a person'
      return `Check the details for ${who}: ${error}`
    }
    const email = committer.email.trim().toLowerCase()
    if (emails.has(email)) {
      return `${committer.email.trim()} is listed more than once.`
    }
    emails.add(email)
  }
  return undefined
}

function isCommitter(value: unknown): value is ICommitter {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'email' in value &&
    typeof value.email === 'string'
  )
}

/** Validate the shape of stored settings. */
export function isCommitterSettings(
  value: unknown
): value is ICommitterSettings {
  return (
    typeof value === 'object' &&
    value !== null &&
    'enabled' in value &&
    typeof value.enabled === 'boolean' &&
    'committers' in value &&
    Array.isArray(value.committers) &&
    value.committers.every(isCommitter) &&
    'idleMinutes' in value &&
    typeof value.idleMinutes === 'number' &&
    Number.isFinite(value.idleMinutes) &&
    value.idleMinutes >= 0 &&
    'forgetOnLock' in value &&
    typeof value.forgetOnLock === 'boolean' &&
    'forgetAfterCommit' in value &&
    typeof value.forgetAfterCommit === 'boolean'
  )
}

/**
 * Read stored settings. Unreadable settings turn the picker on with nobody
 * listed: commits then wait until someone fixes the list, instead of being
 * credited to whoever set up the computer.
 */
export function parseCommitterSettings(
  json: string | null
): ICommitterSettings {
  if (json === null) {
    return defaultCommitterSettings
  }
  try {
    const value: unknown = JSON.parse(json)
    if (isCommitterSettings(value)) {
      return value
    }
  } catch {
    // Fall through to the closed default below.
  }
  return { ...defaultCommitterSettings, enabled: true }
}

/**
 * The email Git is given when nobody has been chosen. It isn't an address.
 * Together with an empty name, Git refuses to write any commit, tag or stash
 * and prints this text in its error, so the message explains what to do even
 * where Desktop shows Git's raw output.
 */
export const noCommitterEmail = 'choose-who-is-committing'

/** Shown instead of Git's error when a command needed a committer. */
export const noCommitterErrorMessage =
  'Choose who’s committing first: click the avatar next to the commit summary and pick your name, then try again.'

/** Whether Git output says a command failed because nobody was chosen. */
export function isNoCommitterError(output: string): boolean {
  return output.includes(`<${noCommitterEmail}>`)
}

let committerStateProvider: () => CommitterState = () => ({ kind: 'disabled' })

/** Install the renderer's lookup of who is committing right now. */
export function setCommitterStateProvider(provider: () => CommitterState) {
  committerStateProvider = provider
}

function getIdentityEnvironment(name: string, email: string) {
  return {
    GIT_AUTHOR_NAME: name,
    GIT_AUTHOR_EMAIL: email,
    GIT_COMMITTER_NAME: name,
    GIT_COMMITTER_EMAIL: email,
  }
}

/**
 * The Git subcommand, skipping global options such as `-c key=value`. Mirrors
 * `gitCommandIndex` in git/repository-operation.ts, which isn't imported here
 * because that module depends on git/core, which depends on this one.
 */
function getGitSubcommand(args: ReadonlyArray<string>): string | undefined {
  let index = 0
  while (args[index]?.startsWith('-')) {
    const option = args[index++]
    if (
      option === '-c' ||
      option === '-C' ||
      option === '--git-dir' ||
      option === '--work-tree'
    ) {
      index++
    }
  }
  return args[index]
}

function isStashCommand(args: ReadonlyArray<string>) {
  return getGitSubcommand(args) === 'stash'
}

/**
 * Identity variables for a Git command while the committer picker is on, or
 * undefined when the picker is off and other settings decide.
 *
 * @param args The Git arguments, when known. Stash entries stay on this
 *             computer, so stashing doesn't wait for someone to be chosen.
 */
export function getCommitterEnvironment(
  args?: ReadonlyArray<string>
): Record<string, string> | undefined {
  const state = committerStateProvider()
  switch (state.kind) {
    case 'disabled':
      return undefined
    case 'selected':
      return getIdentityEnvironment(
        state.committer.name.trim(),
        state.committer.email.trim()
      )
    case 'nobody':
      return args !== undefined && isStashCommand(args)
        ? undefined
        : getIdentityEnvironment('', noCommitterEmail)
  }
}
