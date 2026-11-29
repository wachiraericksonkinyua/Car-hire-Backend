import { apiClient, apiUrl, setAccessToken } from './client'
import type { User } from './types'

interface BackendUser {
  id: string
  email: string
  full_name: string
  phone?: string | null
  role: User['role']
  is_active: boolean
  avatar_url?: string | null
}

function mapUser(user: BackendUser): User {
  return {
    id: user.id,
    name: user.full_name,
    email: user.email,
    phone: user.phone ?? '',
    role: user.role,
    active: user.is_active,
    avatarUrl: user.avatar_url ? apiUrl(user.avatar_url) : undefined,
  }
}

export async function login(email: string, password: string): Promise<User> {
  const session = await apiClient.post<{ access_token: string; user: BackendUser }>('/auth/login', { email, password })
  setAccessToken(session.access_token)
  return mapUser(session.user)
}

export async function logout(): Promise<void> {
  try {
    await apiClient.post<{ message?: string }>('/auth/logout')
  } finally {
    setAccessToken(null)
  }
}

export async function getCurrentUser() {
  return mapUser(await apiClient.get<BackendUser>('/auth/me'))
}

export async function registerCustomer(input: {
  fullName: string
  phone: string
  email: string
  password: string
}) {
  const session = await apiClient.post<{ access_token: string; user: BackendUser }>('/auth/register', {
    full_name: input.fullName,
    phone: input.phone,
    email: input.email,
    password: input.password,
  })
  setAccessToken(session.access_token)
  return mapUser(session.user)
}

export async function forgotPassword(email: string) {
  return apiClient.post<{ message: string }>('/auth/forgot-password', { email })
}

export async function resetPassword(token: string, password: string) {
  return apiClient.post<{ message: string }>('/auth/reset-password', { token, password })
}
