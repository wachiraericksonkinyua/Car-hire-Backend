import { useEffect, useState } from 'react'
import { AtSign, Camera, ChevronDown, LogOut, Mail, MapPin, Menu, Phone, Smartphone, User, X } from 'lucide-react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { t } from '../../i18n'
import { APP_PROMO } from '../../features/home/homeConfig'
import logoUrl from '../../assets/logo.png'
import skylineTileUrl from '../../assets/nairobi-skyline-tile.svg'
import { useAuth } from '../../hooks/AuthContext'

const publicLinks = [
  { to: '/', label: 'nav.home', end: true },
  { to: '/vehicles', label: 'nav.vehicles' },
  { to: '/about', label: 'nav.about' },
  { to: '/contact', label: 'nav.contact' },
]

export function PublicLayout() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const { user, logout } = useAuth()

  useEffect(() => {
    if (!menuOpen) return undefined
    return () => setMenuOpen(false)
  }, [menuOpen])

  return (
    <div className="public-layout">
      <header className="public-header">
        <div className="public-header__inner">
          <Link aria-label={t('admin.brand')} className="brand" to="/">
            <span className="brand__mark"><img alt="AutoHire KE" src={logoUrl} /></span>
          </Link>
          <nav aria-label={t('nav.primary')} className={menuOpen ? 'public-nav is-open' : 'public-nav'}>
            {publicLinks.map(({ to, label, end }) => (
              <NavLink end={end} key={to} onClick={() => setMenuOpen(false)} to={to}>
                {t(label)}
              </NavLink>
            ))}
            <div className="public-nav-auth">
              {user ? (
                <>
                  <Link onClick={() => setMenuOpen(false)} to="/my-bookings">My bookings</Link>
                  <Link onClick={() => setMenuOpen(false)} to="/profile">Profile</Link>
                  <button onClick={() => { setMenuOpen(false); void logout() }} type="button">Log out</button>
                </>
              ) : (
                <>
                  <Link onClick={() => setMenuOpen(false)} to="/login">Log in</Link>
                  <Link onClick={() => setMenuOpen(false)} to="/register">Sign up</Link>
                </>
              )}
            </div>
          </nav>
          {user ? (
            <div className="customer-account">
              <button aria-expanded={accountOpen} className="customer-account__trigger" onClick={() => setAccountOpen(!accountOpen)} type="button">
                <span className="customer-account__avatar">{user.name.charAt(0).toUpperCase()}</span>
                <ChevronDown aria-hidden="true" size={14} />
              </button>
              {accountOpen && (
                <div className="customer-account__menu">
                  <Link onClick={() => setAccountOpen(false)} to="/my-bookings"><User aria-hidden="true" size={16} /> My bookings</Link>
                  <Link onClick={() => setAccountOpen(false)} to="/profile"><User aria-hidden="true" size={16} /> Profile</Link>
                  <button onClick={() => { setAccountOpen(false); void logout() }} type="button"><LogOut aria-hidden="true" size={16} /> Log out</button>
                </div>
              )}
            </div>
          ) : (
            <div className="customer-auth-links">
              <Link to="/login">Log in</Link>
              <Link className="customer-auth-links__signup" to="/register">Sign up</Link>
            </div>
          )}
          <button aria-expanded={menuOpen} aria-label={menuOpen ? t('nav.closeMenu') : t('nav.openMenu')} className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)} type="button">
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>

      <main className="public-main"><Outlet /></main>
      <a aria-label="Call us" className="floating-call" href="tel:+254700123456" title="Call us">
        <Phone aria-hidden="true" size={22} />
        <span className="floating-call__tooltip">Call us</span>
      </a>

      <footer className="public-footer">
        <div className={APP_PROMO ? 'public-footer__main' : 'public-footer__main public-footer__main--no-app'}>
          <section className="footer-about">
            <Link aria-label={t('admin.brand')} className="brand brand--footer" to="/">
              <span className="brand__mark"><img alt="AutoHire KE" src={logoUrl} /></span>
            </Link>
            <p>{t('footer.tagline')}</p>
            <div className="footer-social" aria-label={t('footer.social')}>
              <a aria-label={t('footer.instagram')} href="https://instagram.com"><Camera size={16} /></a>
              <a aria-label={t('footer.facebook')} href="https://facebook.com"><AtSign size={16} /></a>
              <a aria-label={t('footer.email')} href={`mailto:${t('footer.emailValue')}`}><Mail size={16} /></a>
            </div>
          </section>
          <section className="footer-contact">
            <h2>{t('footer.address')}</h2>
            <p><span className="footer-icon"><MapPin size={15} /></span>{t('footer.location')}</p>
            <p><span className="footer-icon"><Mail size={15} /></span><a href={`mailto:${t('footer.emailValue')}`}>{t('footer.emailValue')}</a></p>
            <p><span className="footer-icon"><Phone size={15} /></span><a href={`tel:${t('footer.phoneValue').replace(/\D/g, '')}`}>{t('footer.phoneValue')}</a></p>
          </section>
          <section className="footer-links">
            <h2>{t('footer.links')}</h2>
            {publicLinks.map(({ to, label }) => <Link key={to} to={to}>{t(label)}</Link>)}
          </section>
          <section className="footer-vehicles">
            <h2>{t('footer.vehicleList')}</h2>
            <Link to="/vehicles">{t('footer.suvs')}</Link>
            <Link to="/vehicles">{t('footer.sedans')}</Link>
            <Link to="/vehicles">{t('footer.vans')}</Link>
          </section>
          {APP_PROMO && <section className="footer-download">
            <h2>{t('footer.download')}</h2>
            <a className="app-badge" href="#download"><Smartphone size={17} /><span><small>{t('footer.availableOn')}</small><b>{t('footer.appStore')}</b></span></a>
            <a className="app-badge" href="#download"><Smartphone size={17} /><span><small>{t('footer.getItOn')}</small><b>{t('footer.googlePlay')}</b></span></a>
          </section>}
        </div>
        <div
          aria-hidden="true"
          className="public-footer__skyline"
          style={{ backgroundImage: `url(${skylineTileUrl})` }}
        />
        <div className="public-footer__bottom"><span>© 2026 Gari Poa. All rights reserved.</span></div>
      </footer>
    </div>
  )
}
