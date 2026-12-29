import { createAdminClient } from 'yappio-client'

export const client = createAdminClient(location.origin, { session: true })

class SafeError extends Error {}

export function reason(error: unknown) {
  return error instanceof SafeError ? error.message : 'Connection unavailable. Check the service and retry.'
}

export async function authenticate(form: FormData) {
  try {
    if (form.has('otp')) {
      const result = await client.rest().verifyOtp(String(form.get('otp')))
      if (result.success && result.token) return 'complete'
    } else {
      const result = await client.authenticate(String(form.get('login')), String(form.get('password')))
      if (result.success) return client.statusInfo().profile?.is2FA ? 'otp' : 'complete'
    }
  } catch {
    // Never render errors from credential-bearing requests.
  }
  throw new SafeError('Sign-in failed. Check your credentials.')
}

export async function post<T>(body: object): Promise<T> {
  try {
    // IRF returns its own payload directly. The SDK attaches and renews the access token.
    const result = await client.rest().post('/setup/api', body)
    return result as T
  } catch (error) {
    const { response } = error as { response?: { status: number; data?: { error?: string } } }
    if (response?.status === 401 || response?.status === 403) {
      await client.signOut()
      throw new SafeError('Sign in with a current administrator account.')
    }
    if (response?.status === 400) throw new SafeError(response.data?.error || 'Request failed. Please retry.')
    throw error
  }
}
