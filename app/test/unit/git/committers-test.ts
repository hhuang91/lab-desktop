import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { git } from '../../../src/lib/git/core'
import { createCommit } from '../../../src/lib/git/commit'
import { getAuthorIdentity } from '../../../src/lib/git/var'
import {
  noCommitterErrorMessage,
  setCommitterStateProvider,
} from '../../../src/lib/committers'
import { setCommitIdentityProvider } from '../../../src/lib/managed-commit-identity'
import { rawGit, seed } from '../../helpers/assisted-commit'

const alice = { id: 'alice', name: 'Alice Lab', email: 'alice@example.com' }

describe('Shared-computer committer picker', () => {
  afterEach(() => {
    setCommitterStateProvider(() => ({ kind: 'disabled' }))
    setCommitIdentityProvider(() => undefined)
  })

  it('credits the chosen person as author and committer without touching config', async t => {
    const repository = await seed(t, { initial: 'initial\n' })
    const configPath = join(repository.path, '.git', 'config')
    const config = await readFile(configPath)
    setCommitterStateProvider(() => ({ kind: 'selected', committer: alice }))

    const author = await getAuthorIdentity(repository)
    assert.equal(author?.name, alice.name)
    assert.equal(author?.email, alice.email)

    await createCommit(repository, 'Picked commit', [], { allowEmpty: true })
    assert.equal(
      await rawGit(repository, [
        'show',
        '-s',
        '--format=%an <%ae>|%cn <%ce>',
        'HEAD',
      ]),
      'Alice Lab <alice@example.com>|Alice Lab <alice@example.com>'
    )
    assert.deepEqual(await readFile(configPath), config)
  })

  it('takes precedence over the managed account identity', async t => {
    const repository = await seed(t, { initial: 'initial\n' })
    setCommitIdentityProvider(() => ({
      name: 'Managed author',
      email: 'managed@example.com',
    }))
    setCommitterStateProvider(() => ({ kind: 'selected', committer: alice }))
    await createCommit(repository, 'Picked commit', [], { allowEmpty: true })
    assert.equal(
      await rawGit(repository, ['show', '-s', '--format=%ae|%ce', 'HEAD']),
      `${alice.email}|${alice.email}`
    )
  })

  it('refuses to commit or merge until someone is chosen, with a clear message', async t => {
    const repository = await seed(t, { initial: 'initial\n' })
    const head = await rawGit(repository, ['rev-parse', 'HEAD'])
    await rawGit(repository, ['checkout', '-b', 'side'])
    await writeFile(join(repository.path, 'side'), 'side\n')
    await rawGit(repository, ['add', '--', 'side'])
    await rawGit(repository, ['commit', '-m', 'Side'])
    await rawGit(repository, ['checkout', '-'])
    setCommitterStateProvider(() => ({ kind: 'nobody' }))

    await assert.rejects(
      createCommit(repository, 'Nobody chosen', [], { allowEmpty: true }),
      (error: Error) => {
        assert.equal(error.message, noCommitterErrorMessage)
        return true
      }
    )
    await assert.rejects(
      git(
        ['merge', '--no-ff', '--no-edit', 'side'],
        repository.path,
        'mergeWithoutCommitter'
      ),
      (error: Error) => error.message === noCommitterErrorMessage
    )
    assert.equal(await rawGit(repository, ['rev-parse', 'HEAD']), head)
  })

  it('keeps reads, branch changes and stashing working when nobody is chosen', async t => {
    const repository = await seed(t, { initial: 'initial\n' })
    setCommitterStateProvider(() => ({ kind: 'nobody' }))

    const status = await git(
      ['status', '--porcelain'],
      repository.path,
      'statusWithoutCommitter'
    )
    assert.equal(status.exitCode, 0)
    await git(['checkout', '-b', 'feature'], repository.path, 'branch')

    await writeFile(join(repository.path, 'initial'), 'changed\n')
    await git(['stash', 'push', '-m', 'wip'], repository.path, 'stash')
    assert.match(await rawGit(repository, ['stash', 'list']), /wip/)
  })
})
