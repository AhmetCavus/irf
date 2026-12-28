import { createCollection, Provider } from 'yappio'
import type { Job } from '../services/jobs.ts'

export default createCollection<{ key: string; version: string; job: Job; expires: Date }>('IrfReview')
  .withSchema({
    key: Provider.String,
    version: Provider.String,
    job: Provider.Mixed,
    expires: Provider.Date,
  })
  .withIndexes([
    { field: 'key', unique: true },
    { field: 'expires', expireAfterSeconds: 0 },
  ])
