import * as React from 'react'
import classNames from 'classnames'
import { Account } from '../../models/account'
import { IAvatarUser } from '../../models/avatar'
import { getDotComAPIEndpoint } from '../../lib/api'
import { ICommitter } from '../../lib/committers'
import { CommitterStore } from '../../lib/stores/committer-store'
import { Avatar } from '../lib/avatar'
import { Button } from '../lib/button'
import { LinkButton } from '../lib/link-button'
import { TooltippedContent } from '../lib/tooltipped-content'
import {
  Popover,
  PopoverAnchorPosition,
  PopoverDecoration,
} from '../lib/popover'
import { Octicon } from '../octicons'
import * as octicons from '../octicons/octicons.generated'

/**
 * The avatar for a person. GitHub finds the profile picture from a verified
 * or no-reply email address.
 */
export function getCommitterAvatarUser(
  committer: Pick<ICommitter, 'name' | 'email'>,
  endpoint: string | null
): IAvatarUser {
  return {
    name: committer.name,
    email: committer.email,
    avatarURL: undefined,
    endpoint: endpoint ?? getDotComAPIEndpoint(),
  }
}

interface ICommitterOptionProps {
  readonly committer: ICommitter
  readonly isSelected: boolean
  readonly accounts: ReadonlyArray<Account>
  readonly endpoint: string | null
  readonly onSelect: (committer: ICommitter) => void
}

/** One person in the picker's list. */
class CommitterOption extends React.Component<ICommitterOptionProps> {
  public render() {
    const { committer, isSelected } = this.props
    return (
      <li>
        <button
          type="button"
          className={classNames('committer-option', { selected: isSelected })}
          aria-pressed={isSelected}
          onClick={this.onClick}
        >
          <Avatar
            accounts={this.props.accounts}
            user={getCommitterAvatarUser(committer, this.props.endpoint)}
            title={null}
          />
          <span className="committer-details">
            <span className="committer-name">{committer.name}</span>
            <span className="committer-email">{committer.email}</span>
          </span>
          {isSelected && (
            <Octicon className="selected-check" symbol={octicons.check} />
          )}
        </button>
      </li>
    )
  }

  private onClick = () => {
    this.props.onSelect(this.props.committer)
  }
}

interface ICommitterPickerProps {
  readonly store: CommitterStore
  readonly accounts: ReadonlyArray<Account>

  /** The API endpoint of the repository, used to look up avatars. */
  readonly endpoint: string | null

  /** Whether the manual commit form is in use. */
  readonly isActive?: boolean

  /** Open the settings where people are added, edited and removed. */
  readonly onManageCommitters: () => void
}

interface ICommitterPickerState {
  readonly isPopoverOpen: boolean
}

/**
 * The avatar next to the commit summary when the committer picker is on.
 * It shows who is committing; clicking it lists the people to choose from.
 */
export class CommitterPicker extends React.Component<
  ICommitterPickerProps,
  ICommitterPickerState
> {
  private avatarButton: HTMLButtonElement | null = null

  public constructor(props: ICommitterPickerProps) {
    super(props)
    this.state = { isPopoverOpen: false }
  }

  /** Show the list of people. */
  public open() {
    if (this.props.isActive !== false) {
      this.setState({ isPopoverOpen: true })
    }
  }

  public render() {
    const selected = this.props.store.getSelected()
    const label =
      selected === null
        ? 'Choose who’s committing'
        : `Committing as ${selected.name}. Choose someone else.`

    return (
      <div
        className={classNames('committer-picker-component', {
          'nobody-chosen': selected === null,
        })}
      >
        <Button
          className="avatar-button"
          ariaLabel={label}
          tooltip={label}
          ariaHaspopup="dialog"
          ariaExpanded={this.state.isPopoverOpen}
          onButtonRef={this.onAvatarButtonRef}
          onClick={this.onAvatarClick}
        >
          {selected === null ? (
            <span className="no-committer-avatar">
              <Octicon symbol={octicons.person} />
            </span>
          ) : (
            <Avatar
              accounts={this.props.accounts}
              user={getCommitterAvatarUser(selected, this.props.endpoint)}
              title={null}
            />
          )}
        </Button>
        {this.state.isPopoverOpen && this.renderPopover(selected)}
      </div>
    )
  }

  private renderPopover(selected: ICommitter | null) {
    const committers = this.props.store.getChoosableCommitters()

    return (
      <Popover
        className="committer-picker-popover"
        anchor={this.avatarButton}
        anchorPosition={PopoverAnchorPosition.RightBottom}
        decoration={PopoverDecoration.Balloon}
        onClickOutside={this.close}
        onMousedownOutside={this.close}
        ariaLabelledby="committer-picker-header"
      >
        <h3 id="committer-picker-header">Who’s committing?</h3>
        {committers.length === 0 ? (
          <p className="secondary-text">
            Nobody is listed yet. Add the people who use this computer.
          </p>
        ) : (
          <ul
            className="committer-list"
            aria-labelledby="committer-picker-header"
          >
            {committers.map(committer => (
              <CommitterOption
                key={committer.id}
                committer={committer}
                isSelected={committer.id === selected?.id}
                accounts={this.props.accounts}
                endpoint={this.props.endpoint}
                onSelect={this.onSelect}
              />
            ))}
          </ul>
        )}
        <div className="committer-picker-footer">
          <LinkButton onClick={this.onManage}>Add or edit people…</LinkButton>
          {selected !== null && (
            <LinkButton onClick={this.onForget}>
              Forget {selected.name}
            </LinkButton>
          )}
        </div>
      </Popover>
    )
  }

  private onAvatarButtonRef = (button: HTMLButtonElement | null) => {
    this.avatarButton = button
  }

  private onAvatarClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    if (this.state.isPopoverOpen) {
      this.close()
    } else {
      this.open()
    }
  }

  private close = () => {
    this.setState({ isPopoverOpen: false })
  }

  private onSelect = (committer: ICommitter) => {
    this.close()
    this.props.store.select(committer.id)
    this.avatarButton?.focus()
  }

  private onForget = () => {
    this.close()
    this.props.store.forget('user')
  }

  private onManage = () => {
    this.close()
    this.props.onManageCommitters()
  }
}

interface ICommitterNoticeProps {
  readonly selected: ICommitter | null
  readonly isDisabled?: boolean
  readonly onChoose: () => void
}

/**
 * A line above the commit button saying who the commit will be credited to,
 * or asking someone to choose.
 */
export class CommitterNotice extends React.Component<ICommitterNoticeProps> {
  public render() {
    const { selected, isDisabled } = this.props
    if (selected === null) {
      return (
        <div className="committer-notice nobody-chosen" role="status">
          <Octicon className="notice-icon" symbol={octicons.alert} />
          <span className="notice-text">Who’s committing?</span>
          <LinkButton onClick={this.props.onChoose} disabled={isDisabled}>
            Choose…
          </LinkButton>
        </div>
      )
    }

    return (
      <div className="committer-notice" role="status">
        <Octicon className="notice-icon" symbol={octicons.person} />
        <TooltippedContent
          tagName="span"
          className="notice-text"
          tooltip={`Committing as ${selected.name} <${selected.email}>`}
          onlyWhenOverflowed={true}
        >
          Committing as <strong>{selected.name}</strong>
        </TooltippedContent>
        <LinkButton onClick={this.props.onChoose} disabled={isDisabled}>
          Not you?
        </LinkButton>
      </div>
    )
  }
}
