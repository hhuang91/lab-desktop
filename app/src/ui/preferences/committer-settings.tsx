import * as React from 'react'
import classNames from 'classnames'
import {
  getCommitterEmailError,
  getCommitterNameError,
  ICommitter,
  ICommitterSettings,
} from '../../lib/committers'
import { Button } from '../lib/button'
import { Checkbox, CheckboxValue } from '../lib/checkbox'
import { Select } from '../lib/select'
import { TextBox } from '../lib/text-box'
import { InputError } from '../lib/input-description/input-error'
import { Octicon } from '../octicons'
import * as octicons from '../octicons/octicons.generated'

const idleMinuteChoices: ReadonlyArray<number> = [0, 5, 15, 30, 60]

function describeIdleMinutes(minutes: number) {
  if (minutes === 0) {
    return 'Never'
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60
    return `After ${hours} ${hours === 1 ? 'hour' : 'hours'} without input`
  }
  return `After ${minutes} ${
    minutes === 1 ? 'minute' : 'minutes'
  } without input`
}

interface ICommitterSettingsProps {
  readonly settings: ICommitterSettings
  readonly onSettingsChanged: (settings: ICommitterSettings) => void
}

interface ICommitterSettingsState {
  /** The person whose details are open for editing, if any. */
  readonly expandedId: string | null
}

/**
 * Settings for the shared-computer committer picker, shown at the top of the
 * Git author settings.
 */
export class CommitterSettings extends React.Component<
  ICommitterSettingsProps,
  ICommitterSettingsState
> {
  public constructor(props: ICommitterSettingsProps) {
    super(props)
    this.state = { expandedId: null }
  }

  public render() {
    const { settings } = this.props
    return (
      <div className="committer-settings">
        <h2 id="committer-settings-header">Shared computer</h2>
        <Checkbox
          label="Ask who’s committing"
          value={settings.enabled ? CheckboxValue.On : CheckboxValue.Off}
          onChange={this.onEnabledChanged}
          ariaDescribedBy="committer-settings-description"
        />
        <p id="committer-settings-description" className="settings-description">
          For a computer that several people use with one Windows account.
          Before committing, each person picks their name, and their commits,
          merges and other changes are credited to them. Pushing and pulling
          still use the signed-in account.
        </p>
        {settings.enabled && this.renderPeople()}
        {settings.enabled && this.renderForgetSettings()}
        {settings.enabled && (
          <p className="settings-description committer-settings-note">
            The commit name and email settings below are used only when “Ask
            who’s committing” is off.
          </p>
        )}
      </div>
    )
  }

  private renderPeople() {
    const { committers } = this.props.settings
    return (
      <>
        <h3 id="committer-settings-people">People</h3>
        {committers.length === 0 ? (
          <p className="committer-settings-empty">
            Add the people who use this computer. Nobody can commit until
            someone is listed.
          </p>
        ) : (
          <ul
            className="managed-identity-list committer-settings-list"
            aria-labelledby="committer-settings-people"
          >
            {committers.map((committer, index) => (
              <CommitterRow
                key={committer.id}
                id={`committer-${index}`}
                committer={committer}
                isDuplicate={this.isDuplicateEmail(committer)}
                expanded={this.state.expandedId === committer.id}
                onToggleExpanded={this.onToggleExpanded}
                onChanged={this.onCommitterChanged}
                onRemoved={this.onCommitterRemoved}
              />
            ))}
          </ul>
        )}
        <Button
          className="committer-settings-add"
          onClick={this.onAddCommitter}
        >
          <Octicon symbol={octicons.plus} />
          Add person
        </Button>
        <p className="settings-description">
          Use an email address that’s verified on the person’s GitHub account,
          or their GitHub no-reply address
          (ID+username@users.noreply.github.com), so GitHub links their commits
          to their profile.
        </p>
      </>
    )
  }

  private renderForgetSettings() {
    const { idleMinutes, forgetOnLock, forgetAfterCommit } = this.props.settings
    const choices = idleMinuteChoices.includes(idleMinutes)
      ? idleMinuteChoices
      : [...idleMinuteChoices, idleMinutes].sort((a, b) => a - b)

    return (
      <>
        <h3>Forget the chosen person</h3>
        <Select
          label="Forget automatically"
          value={idleMinutes.toString()}
          onChange={this.onIdleMinutesChanged}
        >
          {choices.map(minutes => (
            <option key={minutes} value={minutes.toString()}>
              {describeIdleMinutes(minutes)}
            </option>
          ))}
        </Select>
        <Checkbox
          label="When the screen locks or the computer sleeps"
          value={forgetOnLock ? CheckboxValue.On : CheckboxValue.Off}
          onChange={this.onForgetOnLockChanged}
        />
        <Checkbox
          label="After each commit"
          value={forgetAfterCommit ? CheckboxValue.On : CheckboxValue.Off}
          onChange={this.onForgetAfterCommitChanged}
        />
      </>
    )
  }

  private isDuplicateEmail(committer: ICommitter) {
    const email = committer.email.trim().toLowerCase()
    return (
      email.length > 0 &&
      this.props.settings.committers.some(
        c => c.id !== committer.id && c.email.trim().toLowerCase() === email
      )
    )
  }

  private update(changes: Partial<ICommitterSettings>) {
    this.props.onSettingsChanged({ ...this.props.settings, ...changes })
  }

  private onEnabledChanged = (event: React.FormEvent<HTMLInputElement>) => {
    this.update({ enabled: event.currentTarget.checked })
  }

  private onIdleMinutesChanged = (
    event: React.FormEvent<HTMLSelectElement>
  ) => {
    this.update({ idleMinutes: parseInt(event.currentTarget.value, 10) })
  }

  private onForgetOnLockChanged = (
    event: React.FormEvent<HTMLInputElement>
  ) => {
    this.update({ forgetOnLock: event.currentTarget.checked })
  }

  private onForgetAfterCommitChanged = (
    event: React.FormEvent<HTMLInputElement>
  ) => {
    this.update({ forgetAfterCommit: event.currentTarget.checked })
  }

  private onToggleExpanded = (committer: ICommitter) => {
    this.setState(state => ({
      expandedId: state.expandedId === committer.id ? null : committer.id,
    }))
  }

  private onAddCommitter = () => {
    const committer: ICommitter = {
      id: crypto.randomUUID(),
      name: '',
      email: '',
    }
    this.update({ committers: [...this.props.settings.committers, committer] })
    this.setState({ expandedId: committer.id })
  }

  private onCommitterChanged = (committer: ICommitter) => {
    this.update({
      committers: this.props.settings.committers.map(c =>
        c.id === committer.id ? committer : c
      ),
    })
  }

  private onCommitterRemoved = (committer: ICommitter) => {
    this.update({
      committers: this.props.settings.committers.filter(
        c => c.id !== committer.id
      ),
    })
  }
}

interface ICommitterRowProps {
  readonly id: string
  readonly committer: ICommitter
  readonly isDuplicate: boolean
  readonly expanded: boolean
  readonly onToggleExpanded: (committer: ICommitter) => void
  readonly onChanged: (committer: ICommitter) => void
  readonly onRemoved: (committer: ICommitter) => void
}

function CommitterRow({
  id,
  committer,
  isDuplicate,
  expanded,
  onToggleExpanded,
  onChanged,
  onRemoved,
}: ICommitterRowProps) {
  const nameError = getCommitterNameError(committer.name)
  const emailError =
    getCommitterEmailError(committer.email) ??
    (isDuplicate ? 'This email is listed more than once.' : undefined)
  const invalid = nameError !== undefined || emailError !== undefined
  const editorId = `${id}-editor`
  const displayName = committer.name.trim() || 'New person'

  const onToggle = React.useCallback(
    () => onToggleExpanded(committer),
    [committer, onToggleExpanded]
  )
  const onRemove = React.useCallback(
    () => onRemoved(committer),
    [committer, onRemoved]
  )
  const onNameChanged = React.useCallback(
    (name: string) => onChanged({ ...committer, name }),
    [committer, onChanged]
  )
  const onEmailChanged = React.useCallback(
    (email: string) => onChanged({ ...committer, email }),
    [committer, onChanged]
  )

  return (
    <li
      className={classNames('managed-identity', 'committer-settings-row', {
        expanded,
        invalid: invalid && !expanded,
      })}
    >
      <div className="managed-identity-summary">
        <div className="managed-identity-details">
          <div className="managed-identity-primary">
            <span
              className={classNames('managed-identity-name', {
                missing: committer.name.trim().length === 0,
              })}
            >
              {displayName}
            </span>
            <span
              className={classNames('managed-identity-email', {
                missing: committer.email.trim().length === 0,
              })}
            >
              {committer.email.trim() || 'No email'}
            </span>
          </div>
          {invalid && !expanded && (
            <div className="managed-identity-attention">
              <Octicon symbol={octicons.stop} />
              {emailError === 'This email is listed more than once.'
                ? emailError
                : 'Needs a valid name and email'}
            </div>
          )}
        </div>
        <div className="committer-settings-row-actions">
          <Button
            size="small"
            onClick={onToggle}
            ariaExpanded={expanded}
            ariaControls={expanded ? editorId : undefined}
            ariaLabel={`${expanded ? 'Done editing' : 'Edit'} ${displayName}`}
          >
            {expanded ? 'Done' : 'Edit'}
          </Button>
          <Button
            size="small"
            onClick={onRemove}
            ariaLabel={`Remove ${displayName}`}
          >
            Remove
          </Button>
        </div>
      </div>
      {expanded && (
        <div
          id={editorId}
          className="managed-identity-editor"
          role="group"
          aria-label={`Details for ${displayName}`}
        >
          <CommitterField
            id={`${id}-name`}
            label="Name"
            value={committer.name}
            error={nameError}
            autoFocus={true}
            onValueChanged={onNameChanged}
          />
          <CommitterField
            id={`${id}-email`}
            label="Email"
            value={committer.email}
            error={emailError}
            autoFocus={false}
            onValueChanged={onEmailChanged}
          />
        </div>
      )}
    </li>
  )
}

interface ICommitterFieldProps {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly error: string | undefined
  readonly autoFocus: boolean
  readonly onValueChanged: (value: string) => void
}

function CommitterField({
  id,
  label,
  value,
  error,
  autoFocus,
  onValueChanged,
}: ICommitterFieldProps) {
  const descriptionId = `${id}-description`
  return (
    <div className="managed-identity-field">
      <TextBox
        label={label}
        value={value}
        required={true}
        autoFocus={autoFocus}
        ariaDescribedBy={error !== undefined ? descriptionId : undefined}
        onValueChanged={onValueChanged}
      />
      {error !== undefined && (
        <InputError
          id={descriptionId}
          trackedUserInput={value}
          ariaLiveMessage={error}
        >
          {error}
        </InputError>
      )}
    </div>
  )
}
