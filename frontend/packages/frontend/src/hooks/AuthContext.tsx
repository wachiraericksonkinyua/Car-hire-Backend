import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react'
import { forgotPassword as forgotPasswordRequest, getCurrentUser, login as loginRequest, logout as logoutRequest, registerCustomer as registerRequest, resetPassword as resetPasswordRequest } from '../api/auth'
import type { User, UserRole } from '../api/types'

type AuthContextValue = {
  user: User | null
  role: UserRole | null
  isLoading: boolean
  login: (email: string, password: string) => Promise<User>
  register: (input: { fullName: string; phone: string; email: string; password: string }) => Promise<User>
  forgotPassword: (email: string) => Promise<{ message: string }>
  resetPassword: (token: string, password: string) => Promise<{ message: string }>
  logout: () => Promise<void>
  updateUser: (user: User) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const authGeneration = useRef(0)

  useEffect(() => {
    const generation = authGeneration.current
    let active = true

    void getCurrentUser()
      .then((currentUser) => {
        if (active && generation === authGeneration.current) setUser(currentUser)
      })
      .catch(() => {
        if (active && generation === authGeneration.current) setUser(null)
      })
      .finally(() => {
        if (active && generation === authGeneration.current) setIsLoading(false)
      })

    function handleUnauthorized() {
      authGeneration.current += 1
      setUser(null)
      setIsLoading(false)
    }

    window.addEventListener('autohire:unauthorized', handleUnauthorized)
    return () => {
      active = false
      window.removeEventListener('autohire:unauthorized', handleUnauthorized)
    }
  }, [])

  async function login(email: string, password: string) {
    const signedInUser = await loginRequest(email, password)
    authGeneration.current += 1
    setUser(signedInUser)
    setIsLoading(false)
    return signedInUser
  }

  async function register(input: { fullName: string; phone: string; email: string; password: string }) {
    const signedInUser = await registerRequest(input)
    authGeneration.current += 1
    setUser(signedInUser)
    setIsLoading(false)
    return signedInUser
  }

  async function forgotPassword(email: string) {
    return forgotPasswordRequest(email)
  }

  async function resetPassword(token: string, password: string) {
    return resetPasswordRequest(token, password)
  }

  async function logout() {
    authGeneration.current += 1
    try {
      await logoutRequest()
    } finally {
      setUser(null)
      setIsLoading(false)
    }
  }

  function updateUser(nextUser: User) {
    setUser(nextUser)
  }

  return (
    <AuthContext.Provider value={{ user, role: user?.role ?? null, isLoading, login, register, forgotPassword, resetPassword, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}