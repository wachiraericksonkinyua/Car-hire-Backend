import { Check, Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { useAuth } from '../../hooks/AuthContext'
import logoUrl from '../../assets/logo.png'

function AuthPanel({ children, title }: { children: ReactNode; title: string }) {
  return (
    <main className="login-screen">
      <section aria-labelledby="customer-auth-headline" className="login-brand-panel customer-auth-brand">
        <div className="login-brand-panel__content">
          <Link aria-label="Gari Poa" className="brand brand--login" to="/">
            <img alt="Gari Poa" src={logoUrl} style={{ height: 52, width: 'auto' }} />
          </Link>
          <div className="login-brand-panel__copy">
            <p className="login-eyebrow">Gari Poa</p>
            <h1 id="customer-auth-headline">A reliable ride for every journey</h1>
            <ul>
              <li><span><Check aria-hidden="true" size={15} /></span>Transparent pricing</li>
              <li><span><Check aria-hidden="true" size={15} /></span>Verified vehicles and drivers</li>
              <li><span><Check aria-hidden="true" size={15} /></span>Simple M-Pesa checkout</li>
            </ul>
          </div>
        </div>
      </section>
      <section aria-labelledby="customer-auth-title" className="login-form-panel">
        <div className="login-form-wrap">
          <p className="login-form-kicker">Gari Poa account</p>
          <h2 id="customer-auth-title">{title}</h2>
          {children}
        </div>
      </section>
    </main>
  )
}

function PasswordField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>{label}</label>
      <span className="login-password-control">
        <input className="control" id={id} minLength={8} onChange={(event) => onChange(event.target.value)} required type={visible ? 'text' : 'password'} value={value} />
        <button aria-label={visible ? 'Hide password' : 'Show password'} className="password-toggle" onClick={() => setVisible(!visible)} type="button">
          {visible ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
        </button>
      </span>
    </div>
  )
}

export function CustomerLoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(identifier, password)
      const state = location.state as { from?: Location } | null
      const from = state?.from as { pathname?: string; search?: string; hash?: string } | undefined
      const destination = from?.pathname ? `${from.pathname}${from.search ?? ''}${from.hash ?? ''}` : '/'
      navigate(destination, { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to log in. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthPanel title="Welcome back">
      {error && <div className="login-alert login-alert--credentials" role="alert">{error}</div>}
      <form className="login-form" onSubmit={submit}>
        <div className="field">
          <label className="field__label" htmlFor="customer-login-identifier">Email or phone</label>
          <input autoComplete="username" className="control" id="customer-login-identifier" onChange={(event) => setIdentifier(event.target.value)} placeholder="you@example.com or 0712 345 678" required value={identifier} />
        </div>
        <PasswordField id="customer-login-password" label="Password" onChange={setPassword} value={password} />
        <div className="customer-auth-options">
          <label><input checked={remember} onChange={(event) => setRemember(event.target.checked)} type="checkbox" /> Remember me</label>
          <Link to="/forgot-password">Forgot password?</Link>
        </div>
        <button className="button button--primary login-submit" disabled={loading} type="submit">
          {loading && <LoaderCircle aria-hidden="true" className="spin" size={17} />} Log in
        </button>
      </form>
      <p className="login-invite-note">New to Gari Poa? <Link to="/register">Sign up</Link></p>
    </AuthPanel>
  )
}

export function CustomerRegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [terms, setTerms] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (password !== confirm) return setError('Passwords do not match.')
    if (password.length < 8) return setError('Password must be at least 8 characters.')
    if (!terms) return setError('Accept the terms to continue.')
    setLoading(true)
    try {
      await register({ fullName, phone, email, password })
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create account.')
    } finally {
      setLoading(false)
    }
  }

  const strength = password.length >= 12 ? 'Strong' : password.length >= 8 ? 'Good' : password ? 'Weak' : ''

  return (
    <AuthPanel title="Create an account">
      {error && <div className="login-alert login-alert--credentials" role="alert">{error}</div>}
      <form className="login-form" onSubmit={submit}>
        <div className="field"><label className="field__label" htmlFor="register-name">Full name</label><input className="control" id="register-name" onChange={(event) => setFullName(event.target.value)} required value={fullName} /></div>
        <div className="field"><label className="field__label" htmlFor="register-phone">Phone</label><input className="control" id="register-phone" onChange={(event) => setPhone(event.target.value)} placeholder="0712 345 678" required value={phone} /></div>
        <div className="field"><label className="field__label" htmlFor="register-email">Email</label><input className="control" id="register-email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></div>
        <PasswordField id="register-password" label="Password" onChange={setPassword} value={password} />
        {strength && <p className="password-strength">Password strength: <strong>{strength}</strong></p>}
        <PasswordField id="register-confirm" label="Confirm password" onChange={setConfirm} value={confirm} />
        <label className="customer-auth-options customer-auth-options--terms"><input checked={terms} onChange={(event) => setTerms(event.target.checked)} type="checkbox" /> I agree to the terms and privacy policy</label>
        <button className="button button--primary login-submit" disabled={loading} type="submit">
          {loading && <LoaderCircle aria-hidden="true" className="spin" size={17} />} Sign up
        </button>
      </form>
      <p className="login-invite-note">Already have an account? <Link to="/login">Log in</Link></p>
    </AuthPanel>
  )
}

export function ForgotPasswordPage() {
  const { forgotPassword } = useAuth()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setLoading(true)
    await forgotPassword(email)
    setSent(true)
    setLoading(false)
  }

  return (
    <AuthPanel title="Forgot password">
      {sent ? <p className="login-form-description" role="status">If an account exists for that email, a reset link has been sent.</p> : (
        <form className="login-form" onSubmit={submit}>
          <p className="login-form-description">Enter your email address.</p>
          <div className="field"><label className="field__label" htmlFor="forgot-email">Email</label><input className="control" id="forgot-email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></div>
          <button className="button button--primary login-submit" disabled={loading} type="submit">{loading && <LoaderCircle aria-hidden="true" className="spin" size={17} />} Send reset link</button>
        </form>
      )}
      <p className="login-invite-note"><Link to="/login">Back to login</Link></p>
    </AuthPanel>
  )
}

export function ResetPasswordPage() {
  const { token = '' } = useParams()
  const { resetPassword } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (password !== confirm) return setError('Passwords do not match.')
    setLoading(true)
    try {
      await resetPassword(token, password)
      navigate('/login', { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthPanel title="Reset password">
      {error && <div className="login-alert login-alert--credentials" role="alert">{error}</div>}
      <form className="login-form" onSubmit={submit}>
        <PasswordField id="reset-password" label="New password" onChange={setPassword} value={password} />
        <PasswordField id="reset-confirm" label="Confirm new password" onChange={setConfirm} value={confirm} />
        <button className="button button--primary login-submit" disabled={loading} type="submit">{loading && <LoaderCircle aria-hidden="true" className="spin" size={17} />} Reset password</button>
      </form>
    </AuthPanel>
  )
}

export function CustomerProfilePage() {
  const { user } = useAuth()
  return (
    <section className="page status-page">
      <div className="card booking-status-card">
        <h1>Profile</h1>
        {user ? (
          <dl className="checkout-review__dates">
            <div><dt>Name</dt><dd>{user.name}</dd></div>
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div><dt>Phone</dt><dd>{user.phone || 'Not set'}</dd></div>
          </dl>
        ) : <p>Log in to view your profile.</p>}
      </div>
    </section>
  )
}

export function CustomerBookingsPage() {
  return (
    <section className="page status-page">
      <div className="card booking-status-card">
        <h1>My bookings</h1>
        <p>Use your booking reference and phone number to view a reservation.</p>
        <Link className="button button--primary" to="/booking/">Look up a booking</Link>
      </div>
    </section>
  )
}
