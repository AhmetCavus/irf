import type { IncomingMessage, ServerResponse } from 'node:http'
import type { webhook } from '../services/webhook.ts'

export function webhookController(receive: ReturnType<typeof webhook>) {
  return async (request: IncomingMessage & { rawBody?: Buffer }, response: ServerResponse) => {
    const header = (name: string) => {
      const value = request.headers[name]
      return typeof value === 'string' ? value : ''
    }
    try {
      response.statusCode =
        request.rawBody && !header('content-encoding')
          ? await receive(
              request.rawBody,
              header('x-hub-signature-256'),
              header('x-github-event'),
              header('x-github-delivery'),
            )
          : 400
    } catch {
      console.error('IRF webhook unavailable')
      response.statusCode = 503
    }
    response.end()
  }
}
