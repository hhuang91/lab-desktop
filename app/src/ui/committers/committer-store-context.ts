import * as React from 'react'
import { CommitterStore } from '../../lib/stores/committer-store'

/**
 * The shared-computer committer picker's store. Components rendered without
 * a provider, such as in isolated tests, get null and behave as if the
 * picker were off.
 */
export const CommitterStoreContext = React.createContext<CommitterStore | null>(
  null
)
