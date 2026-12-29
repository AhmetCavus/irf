import { createCollection, Provider } from 'yappio'
import type { Activity } from '../services/activity.ts'

export default createCollection<Activity & { key: string; expires: Date }>('IrfActivity')
  .withSchema({
    key: Provider.String,
    installation: Provider.Number,
    repository: Provider.Number,
    pr: Provider.Number,
    at: Provider.Number,
    kind: Provider.String,
    outcome: Provider.String,
    stage: Provider.String,
    issue: Provider.String,
    httpStatus: Provider.Number,
    expires: Provider.Date,
  })
  .withIndexes([
    { field: 'key', unique: true },
    { field: 'installation' },
    { field: 'repository' },
    { field: 'expires', expireAfterSeconds: 0 },
  ])
