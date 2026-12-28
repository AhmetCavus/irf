import { createCollection, Provider } from 'yappio'
import type { History } from '../services/history.ts'

export default createCollection<{ key: string; facts: History; expires: Date }>('IrfHistory')
  .withSchema({
    key: Provider.String,
    facts: Provider.Mixed,
    expires: Provider.Date,
  })
  .withIndexes([
    { field: 'key', unique: true },
    { field: 'expires', expireAfterSeconds: 0 },
  ])
