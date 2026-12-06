import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  defaultCommitterSettings,
  getCommitterEmailError,
  getCommitterEnvironment,
  getCommitterListError,
  getCommitterNameError,
  ICommitterSettings,
  isNoCommitterError,
  noCommitterEmail,
  parseCommitterSettings,
  setCommitterStateProvider,
} from '../../src/lib/committers'
import { CommitterStore } from '../../src/lib/stores/committer-store'

const alice = { id: 'alice', name: 'Alice Lab', email: 'alice@example.com' }
const bob = { id: 'bob', name: 'Bob Lab', email: 'bob@example.com' }

const enabledSettings: ICommitterSettings = {
  ...defaultCommitterSettings,
  enabled: true,
  committers: [alice, bob],
}

function createStorage(initial?: ICommitterSettings) {
  const items = new Map<string, string>()
  if (initial !== undefined) {
    items.set('committer-settings', JSON.stringify(initial))
  }
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value)
    },
  }
}

function createStore(
  initial?: ICommitterSettings,
  idleSeconds: () => Promise<number> = async () => 0
) {
  const storage = createStorage(initial)
  const store = new CommitterStore(storage, idleSeconds)
  return { store, storage }
}

describe('committers', () => {
  afterEach(() => setCommitterStateProvider(() => ({ kind: 'disabled' })))

  describe('validation', () => {
    it('accepts ordinary names and emails', () => {
      assert.equal(getCommitterNameError('Alice Lab'), undefined)
      assert.equal(getCommitterEmailError('alice@example.com'), undefined)
      assert.equal(
        getCommitterEmailError('1234+alice@users.noreply.github.com'),
        undefined
      )
    })

    it('rejects names Git would refuse or mangle', () => {
      assert.ok(getCommitterNameError('   '))
      assert.ok(getCommitterNameError('...'))
      assert.ok(getCommitterNameError('Alice <alice@example.com>'))
      assert.ok(getCommitterNameError('Alice\nLab'))
    })

    it('rejects things that are not email addresses', () => {
      assert.ok(getCommitterEmailError(''))
      assert.ok(getCommitterEmailError('alice'))
      assert.ok(getCommitterEmailError('alice@@example.com'))
      assert.ok(getCommitterEmailError('alice @example.com'))
      assert.ok(getCommitterEmailError('<alice@example.com>'))
    })

    it('reports an email listed twice, ignoring case', () => {
      assert.equal(getCommitterListError([alice, bob]), undefined)
      assert.match(
        getCommitterListError([
          alice,
          { ...bob, email: 'ALICE@example.com' },
        ]) ?? '',
        /more than once/
      )
    })
  })

  describe('parseCommitterSettings', () => {
    it('defaults to off when nothing is stored', () => {
      assert.deepEqual(parseCommitterSettings(null), defaultCommitterSettings)
    })

    it('reads stored settings', () => {
      assert.deepEqual(
        parseCommitterSettings(JSON.stringify(enabledSettings)),
        enabledSettings
      )
    })

    it('fails closed when stored settings are unreadable', () => {
      for (const json of ['{', '[]', '{"enabled":"yes"}']) {
        const settings = parseCommitterSettings(json)
        assert.equal(settings.enabled, true)
        assert.deepEqual(settings.committers, [])
      }
    })
  })

  describe('getCommitterEnvironment', () => {
    it('leaves identity alone while the picker is off', () => {
      assert.equal(getCommitterEnvironment(['commit']), undefined)
    })

    it('uses the chosen person as author and committer', () => {
      setCommitterStateProvider(() => ({
        kind: 'selected',
        committer: { ...alice, name: ' Alice Lab ' },
      }))
      assert.deepEqual(getCommitterEnvironment(['commit']), {
        GIT_AUTHOR_NAME: 'Alice Lab',
        GIT_AUTHOR_EMAIL: alice.email,
        GIT_COMMITTER_NAME: 'Alice Lab',
        GIT_COMMITTER_EMAIL: alice.email,
      })
    })

    it('makes Git refuse to write commits when nobody is chosen', () => {
      setCommitterStateProvider(() => ({ kind: 'nobody' }))
      for (const args of [
        ['commit', '-m', 'x'],
        ['merge', '--no-ff', 'side'],
        ['-c', 'core.hooksPath=x', 'cherry-pick', 'abc'],
        undefined,
      ]) {
        assert.deepEqual(getCommitterEnvironment(args), {
          GIT_AUTHOR_NAME: '',
          GIT_AUTHOR_EMAIL: noCommitterEmail,
          GIT_COMMITTER_NAME: '',
          GIT_COMMITTER_EMAIL: noCommitterEmail,
        })
      }
    })

    it('lets stash fall back to other settings when nobody is chosen', () => {
      setCommitterStateProvider(() => ({ kind: 'nobody' }))
      assert.equal(getCommitterEnvironment(['stash', 'push']), undefined)
      assert.equal(
        getCommitterEnvironment(['-c', 'a=b', 'stash', 'push']),
        undefined
      )
    })
  })

  it('recognizes the error Git prints when nobody is chosen', () => {
    assert.ok(
      isNoCommitterError(
        `fatal: empty ident name (for <${noCommitterEmail}>) not allowed\n`
      )
    )
    assert.ok(!isNoCommitterError('fatal: empty ident name (for <a@b>)'))
  })

  describe('CommitterStore', () => {
    it('starts with nobody chosen and is off by default', () => {
      const { store } = createStore()
      assert.deepEqual(store.getState(), { kind: 'disabled' })
      store.dispose()
    })

    it('chooses and forgets a person', () => {
      const { store } = createStore(enabledSettings)
      let updates = 0
      store.onDidUpdate(() => updates++)

      assert.deepEqual(store.getState(), { kind: 'nobody' })
      store.select(bob.id)
      assert.deepEqual(store.getState(), { kind: 'selected', committer: bob })
      store.forget('user')
      assert.deepEqual(store.getState(), { kind: 'nobody' })
      assert.equal(updates, 2)
      assert.throws(() => store.select('carol'), /no longer in the list/)
      store.dispose()
    })

    it('forgets on lock and after a commit only when asked to', () => {
      const { store } = createStore({ ...enabledSettings, forgetOnLock: false })
      store.select(alice.id)
      store.onWorkstationLocked()
      store.onCommitCreated()
      assert.equal(store.getSelected()?.id, alice.id)

      store.updateSettings({
        ...enabledSettings,
        forgetOnLock: true,
        forgetAfterCommit: true,
      })
      store.onCommitCreated()
      assert.equal(store.getSelected(), null)

      store.select(alice.id)
      store.onWorkstationLocked()
      assert.equal(store.getSelected(), null)
      store.dispose()
    })

    it('forgets after the computer has been idle long enough', async () => {
      let idleSeconds = 60
      const { store } = createStore(
        { ...enabledSettings, idleMinutes: 5 },
        async () => idleSeconds
      )
      store.select(alice.id)
      await store.checkIdle()
      assert.equal(store.getSelected()?.id, alice.id)

      idleSeconds = 5 * 60
      await store.checkIdle()
      assert.equal(store.getSelected(), null)
      store.dispose()
    })

    it('never forgets for idleness when the timeout is zero', async () => {
      const { store } = createStore(
        { ...enabledSettings, idleMinutes: 0 },
        async () => 24 * 60 * 60
      )
      store.select(alice.id)
      await store.checkIdle()
      assert.equal(store.getSelected()?.id, alice.id)
      store.dispose()
    })

    it('persists trimmed settings and survives a restart without a choice', () => {
      const { store, storage } = createStore()
      store.updateSettings({
        ...enabledSettings,
        committers: [
          { ...alice, name: '  Alice Lab ', email: ' alice@example.com ' },
        ],
      })
      store.select(alice.id)
      store.dispose()

      const reloaded = new CommitterStore(storage, async () => 0)
      assert.deepEqual(reloaded.getSettings().committers, [alice])
      assert.deepEqual(reloaded.getState(), { kind: 'nobody' })
      reloaded.dispose()
    })

    it('rejects invalid people while the picker is on', () => {
      const { store, storage } = createStore()
      assert.throws(
        () =>
          store.updateSettings({
            ...enabledSettings,
            committers: [{ id: 'x', name: 'X', email: 'not-an-email' }],
          }),
        /Check the details for X/
      )
      assert.equal(storage.items.size, 0)
      store.dispose()
    })

    it('forgets a person who is removed or when the picker is turned off', () => {
      const { store } = createStore(enabledSettings)
      store.select(bob.id)
      store.updateSettings({ ...enabledSettings, committers: [alice] })
      assert.equal(store.getSelected(), null)

      store.select(alice.id)
      store.updateSettings({ ...enabledSettings, enabled: false })
      assert.deepEqual(store.getState(), { kind: 'disabled' })
      store.updateSettings(enabledSettings)
      assert.deepEqual(store.getState(), { kind: 'nobody' })
      store.dispose()
    })

    it('never offers a stored person whose details are invalid', () => {
      const { store } = createStore({
        ...enabledSettings,
        committers: [alice, { id: 'broken', name: '', email: 'x' }],
      })
      assert.deepEqual(store.getChoosableCommitters(), [alice])
      assert.throws(() => store.select('broken'))
      store.dispose()
    })
  })
})
