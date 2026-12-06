import { BaseStore } from './base-store'
import {
  CommitterState,
  getCommitterListError,
  ICommitter,
  ICommitterSettings,
  isValidCommitter,
  parseCommitterSettings,
} from '../committers'

const settingsKey = 'committer-settings'

/** How often to compare the computer's idle time with the setting. */
const idleCheckIntervalMs = 30 * 1000

/** Why the chosen person was forgotten, for logging. */
export type ForgetReason =
  | 'user'
  | 'idle'
  | 'locked'
  | 'committed'
  | 'removed'
  | 'disabled'

/**
 * Keeps the shared-computer committer picker's settings and who is
 * committing right now.
 *
 * The chosen person is held in memory only, so every launch starts with
 * nobody chosen.
 */
export class CommitterStore extends BaseStore {
  private settings: ICommitterSettings
  private selectedId: string | null = null
  private idleTimer: ReturnType<typeof setInterval> | null = null
  private isCheckingIdle = false

  /**
   * @param storage              Where settings persist (localStorage in the app).
   * @param getSystemIdleSeconds Seconds since the last keyboard or mouse input
   *                             anywhere on the computer.
   */
  public constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly getSystemIdleSeconds: () => Promise<number>
  ) {
    super()
    this.settings = parseCommitterSettings(storage.getItem(settingsKey))
    this.updateIdleTimer()
  }

  public getSettings(): ICommitterSettings {
    return this.settings
  }

  /** Who is committing right now. */
  public getState(): CommitterState {
    if (!this.settings.enabled) {
      return { kind: 'disabled' }
    }
    const committer = this.getSelected()
    return committer === null
      ? { kind: 'nobody' }
      : { kind: 'selected', committer }
  }

  /** The chosen person, if the picker is on and someone is chosen. */
  public getSelected(): ICommitter | null {
    if (!this.settings.enabled || this.selectedId === null) {
      return null
    }
    return (
      this.getChoosableCommitters().find(c => c.id === this.selectedId) ?? null
    )
  }

  /** The people who can be chosen: listed with a valid name and email. */
  public getChoosableCommitters(): ReadonlyArray<ICommitter> {
    return this.settings.committers.filter(isValidCommitter)
  }

  /** Choose who is committing. */
  public select(id: string) {
    if (!this.getChoosableCommitters().some(c => c.id === id)) {
      throw new Error('That person is no longer in the list.')
    }
    if (this.selectedId !== id) {
      this.selectedId = id
      log.info('[Committers] A person was chosen as the committer')
      this.emitUpdate()
    }
  }

  /** Forget who is committing, so the next commit waits for a choice. */
  public forget(reason: ForgetReason) {
    if (this.selectedId !== null) {
      this.selectedId = null
      log.info(`[Committers] Forgot the chosen committer (${reason})`)
      this.emitUpdate()
    }
  }

  /**
   * Replace the settings.
   *
   * @throws If the picker is on and a person's details are invalid or an
   *         email is listed twice.
   */
  public updateSettings(settings: ICommitterSettings) {
    const committers = settings.committers.map(c => ({
      id: c.id,
      name: c.name.trim(),
      email: c.email.trim(),
    }))
    const error = settings.enabled
      ? getCommitterListError(committers)
      : undefined
    if (error !== undefined) {
      throw new Error(error)
    }
    const idleMinutes = Math.max(0, Math.round(settings.idleMinutes))
    this.settings = { ...settings, committers, idleMinutes }
    this.storage.setItem(settingsKey, JSON.stringify(this.settings))

    if (!this.settings.enabled) {
      this.forget('disabled')
    } else if (!committers.some(c => c.id === this.selectedId)) {
      this.forget('removed')
    }
    this.updateIdleTimer()
    this.emitUpdate()
  }

  /** The screen locked or the computer went to sleep. */
  public onWorkstationLocked() {
    if (this.settings.forgetOnLock) {
      this.forget('locked')
    }
  }

  /** A commit was made from the commit form. */
  public onCommitCreated() {
    if (this.settings.forgetAfterCommit) {
      this.forget('committed')
    }
  }

  /** Compare the computer's idle time with the setting now. */
  public async checkIdle(): Promise<void> {
    const { idleMinutes } = this.settings
    if (this.selectedId === null || idleMinutes <= 0 || this.isCheckingIdle) {
      return
    }
    this.isCheckingIdle = true
    try {
      const idleSeconds = await this.getSystemIdleSeconds()
      if (this.selectedId !== null && idleSeconds >= idleMinutes * 60) {
        this.forget('idle')
      }
    } catch (e) {
      log.warn('[Committers] Unable to read the computer’s idle time', e)
    } finally {
      this.isCheckingIdle = false
    }
  }

  /** Stop the idle timer. */
  public dispose() {
    if (this.idleTimer !== null) {
      clearInterval(this.idleTimer)
      this.idleTimer = null
    }
  }

  private updateIdleTimer() {
    const shouldCheck = this.settings.enabled && this.settings.idleMinutes > 0
    if (shouldCheck && this.idleTimer === null) {
      this.idleTimer = setInterval(() => this.checkIdle(), idleCheckIntervalMs)
    } else if (!shouldCheck) {
      this.dispose()
    }
  }
}
