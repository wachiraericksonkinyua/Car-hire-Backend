import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type TouchEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { formatInTimeZone } from 'date-fns-tz'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, ArrowUpDown, CarFront, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock3, Eye, LoaderCircle, Mail, MapPin, Map, Phone, PhoneCall, Building2, MessageSquare } from 'lucide-react'
import {
  calculatePublicQuote,
  createPublicBooking,
  fetchPublicVehicle,
  fetchPublicVehicles,
  lookupPublicBooking,
  pollPublicPayment,
  publicVehiclePhotoUrl,
  startPublicStk,
  type PublicExtra,
  type PublicVehicle,
} from '../api/public'
import { VehicleCard as SharedVehicleCard } from '../components/VehicleCard'
import { Button, EmptyState, ErrorState, Skeleton } from '../components/ui'
import { formatEat, formatKes, formatKenyanPhone, isKenyanPhone, normalisePhone, toUtc } from '../lib'

const EAT = 'Africa/Nairobi'
const categories = ['Economy', 'Compact SUV', '4x4', 'Minivan', 'Luxury']
function eatInput(value: Date | string): string {
  return formatInTimeZone(value, EAT, "yyyy-MM-dd'T'HH:mm")
}

function defaultPickup(): string {
  return eatInput(new Date(Date.now() + 24 * 60 * 60 * 1000))
}

function defaultReturn(): string {
  return eatInput(new Date(Date.now() + 4 * 24 * 60 * 60 * 1000))
}

function statusClass(status: string): string {
  return status.toLowerCase().replace(/\s+/g, '-')
}

function formatStatus(status: string) {
  return status.charAt(0).toUpperCase() + status.slice(1).replaceAll('_', ' ')
}

function StatusPill({ status }: { status: string }) {
  const normalised = statusClass(status)
  const tone = ['failed', 'cancelled', 'payment_failed'].includes(normalised)
    ? 'failed'
    : ['completed', 'expired'].includes(normalised)
      ? 'complete'
      : ['pending', 'reserved'].includes(normalised)
        ? 'pending'
        : 'paid'
  return <span className={`status-pill status-pill--${tone}`}>{formatStatus(status)}</span>
}

function VehicleCard({ vehicle, from, to }: { vehicle: PublicVehicle; from: string; to: string }) {
  return <SharedVehicleCard
    category={vehicle.category || 'Vehicle'}
    detailsLabel="View details"
    href={`/vehicles/${vehicle.id}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`}
    metadata={`${vehicle.seats} seats · ${vehicle.transmission}`}
    name={`${vehicle.brand} ${vehicle.model}`}
    photoUrl={(photo) => publicVehiclePhotoUrl(vehicle.id, photo.id)}
    photos={vehicle.photos}
    price={formatKes(vehicle.daily_rate_kes)}
    priceSuffix="/day"
    status={vehicle.status}
    subtitle={`${vehicle.year} · ${vehicle.plate_number}`}
    variant="catalogue"
    vehicleId={vehicle.id}
  />
}

export function VehiclesPage() {
  const [searchParams] = useSearchParams()
  const [from, setFrom] = useState(searchParams.get('from') ? eatInput(searchParams.get('from')!) : defaultPickup())
  const [to, setTo] = useState(searchParams.get('to') ? eatInput(searchParams.get('to')!) : defaultReturn())
  const [category, setCategory] = useState(searchParams.get('category') ?? '')
  const [brand, setBrand] = useState(searchParams.get('brand') ?? '')
  const [availableOnly, setAvailableOnly] = useState(true)

  const filters = useMemo(() => ({
    from: toUtc(from),
    to: toUtc(to),
    category: category || undefined,
    brand: brand || undefined,
    available_only: availableOnly,
    limit: 100,
  }), [from, to, category, brand, availableOnly])

  const vehicles = useQuery({
    queryKey: ['public-vehicles', filters],
    queryFn: () => fetchPublicVehicles(filters),
  })

  const items = vehicles.data?.items ?? []
  const availableCount = items.filter((v) => v.status === 'Available').length

  return (
    <section className="page catalogue">
      <header className="page__header">
        <p className="eyebrow">Our fleet</p>
        <h1>Choose your car</h1>
        <p>Search the fleet, filter by type and pick a car for your dates.</p>
      </header>

      <div className="filter-bar">
        <input aria-label="Pickup date" placeholder="Pickup (EAT)" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input aria-label="Return date" placeholder="Return (EAT)" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
        <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <input aria-label="Brand" placeholder="Toyota" value={brand} onChange={(e) => setBrand(e.target.value)} />
        <button aria-label="Search fleet" className="filter-bar__search" type="button"><ArrowUpDown aria-hidden="true" size={16} /> Filter</button>
        <label className="filter-bar__check"><input type="checkbox" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} /> Available only</label>
      </div>

      {vehicles.isLoading && <Skeleton rows={4} />}
      {vehicles.isError && <ErrorState title="Could not load vehicles" onRetry={() => void vehicles.refetch()} retryLabel="Retry" />}
      {items.length === 0 && !vehicles.isLoading && !vehicles.isError && <EmptyState description="Try different dates or category." title="No vehicles match those dates" />}

      <div className="cat-grid">
        {vehicles.data?.items.map((vehicle) => <VehicleCard from={toUtc(from)} key={vehicle.id} to={toUtc(to)} vehicle={vehicle} />)}
      </div>
      {!vehicles.isLoading && !vehicles.isError && items.length > 0 && (
        <p className="results-note">{availableCount} cars available for those dates</p>
      )}
    </section>
  )
}

export function VehiclePhotoGallery({ vehicleId, vehicleName, photos }: { vehicleId: string; vehicleName: string; photos: { id: string; url: string; caption: string | null }[] }) {
  const [hero, setHero] = useState(0)
  const [imageFailed, setImageFailed] = useState(false)
  const thumbnailStripRef = useRef<HTMLDivElement>(null)
  const touchStartX = useRef<number | null>(null)
  const currentPhoto = photos[hero]
  const nextPhoto = photos[(hero + 1) % photos.length]

  useEffect(() => {
    setImageFailed(false)
    if (nextPhoto) {
      const preloadedImage = new Image()
      preloadedImage.src = publicVehiclePhotoUrl(vehicleId, nextPhoto.id)
    }
    const activeThumbnail = thumbnailStripRef.current?.querySelector<HTMLButtonElement>('.is-active')
    activeThumbnail?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
  }, [hero, nextPhoto, vehicleId])

  function showPrevious() {
    setHero((current) => (current - 1 + photos.length) % photos.length)
  }

  function showNext() {
    setHero((current) => (current + 1) % photos.length)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (photos.length < 2) return
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      showPrevious()
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      showNext()
    }
  }

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    touchStartX.current = event.changedTouches[0]?.clientX ?? null
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const endX = event.changedTouches[0]?.clientX
    if (touchStartX.current === null || endX === undefined || photos.length < 2) return
    const difference = endX - touchStartX.current
    if (Math.abs(difference) > 40) {
      if (difference < 0) showNext()
      else showPrevious()
    }
    touchStartX.current = null
  }

  return (
    <div aria-label="Vehicle photos" className="detail-gallery" onKeyDown={handleKeyDown} onTouchEnd={handleTouchEnd} onTouchStart={handleTouchStart} role="group" tabIndex={0}>
      <div className="detail-gallery__stage">
        {currentPhoto && !imageFailed
          ? <img
              alt={`${vehicleName} image ${hero + 1} of ${photos.length}`}
              className="detail-gallery__main"
              onError={() => setImageFailed(true)}
              src={publicVehiclePhotoUrl(vehicleId, currentPhoto.id)}
            />
          : <div aria-label="Vehicle image unavailable" className="detail-gallery__empty" role="img" />}
        {currentPhoto?.caption && <span className="detail-gallery__label">{currentPhoto.caption}</span>}
        {photos.length > 1 && <>
          <button aria-label="Previous image" className="detail-gallery__nav detail-gallery__nav--previous" onClick={showPrevious} type="button"><ChevronLeft aria-hidden="true" size={24} /></button>
          <button aria-label="Next image" className="detail-gallery__nav detail-gallery__nav--next" onClick={showNext} type="button"><ChevronRight aria-hidden="true" size={24} /></button>
        </>}
        <span className="detail-gallery__counter">{hero + 1} / {photos.length}</span>
      </div>
      <div className="detail-gallery__thumbs" ref={thumbnailStripRef}>
        {photos.map((photo, index) => (
          <button
            aria-label={`Show image ${index + 1}`}
            aria-pressed={index === hero}
            className={`detail-thumb ${index === hero ? 'is-active' : ''}`}
            key={photo.id}
            onClick={() => setHero(index)}
            title={photo.caption || `Image ${index + 1}`}
            type="button"
          >
            <img alt="" src={publicVehiclePhotoUrl(vehicleId, photo.id)} />
          </button>
        ))}
      </div>
    </div>
  )
}

export function VehicleDetailsPage() {
  const { id = '' } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [from] = useState(searchParams.get('from') ? eatInput(searchParams.get('from')!) : defaultPickup())
  const [to] = useState(searchParams.get('to') ? eatInput(searchParams.get('to')!) : defaultReturn())
  const pickup = toUtc(from)
  const returnAt = toUtc(to)
  const vehicle = useQuery({
    queryKey: ['public-vehicle', id, pickup, returnAt],
    queryFn: () => fetchPublicVehicle(id, pickup, returnAt),
    enabled: Boolean(id),
  })
  const quote = useQuery({
    queryKey: ['public-quote', id, pickup, returnAt],
    queryFn: () => calculatePublicQuote({ vehicle_id: id, pickup_at: pickup, return_at: returnAt, with_chauffeur: false, extras: [] }),
    enabled: Boolean(id),
  })

  if (vehicle.isLoading) return <section className="page"><Skeleton rows={5} /></section>
  if (vehicle.isError || !vehicle.data) return <section className="page"><ErrorState title="Vehicle not found" onRetry={() => void vehicle.refetch()} retryLabel="Retry" /></section>
  const car = vehicle.data
  const photos = car.photos ?? []

  return (
    <section className="page detail">
      <Link className="back-link" to={`/vehicles?from=${encodeURIComponent(pickup)}&to=${encodeURIComponent(returnAt)}`}>← Back to fleet</Link>
      <div className="detail-layout">
        <div className="detail-left">
          {photos.length > 0 && <VehiclePhotoGallery photos={photos} vehicleId={car.id} vehicleName={`${car.brand} ${car.model}`} />}
          <div className="detail-summary">
            <p className="eyebrow">{car.category}</p>
            <h1 className="detail-title">{car.brand} {car.model}</h1>
            <p className="detail-sub">{car.year} · {car.plate_number} · {car.seats} seats · {car.transmission}</p>
            <div className="detail-features">
              <div className="detail-feature"><MapPin aria-hidden="true" /><span>Pickup at destination</span></div>
              <div className="detail-feature"><Clock3 aria-hidden="true" /><span>Flexible holds</span></div>
              <div className="detail-feature"><Check aria-hidden="true" /><span>Self drive or chauffeur</span></div>
            </div>
          </div>
        </div>
        <aside className="detail-right">
          <div className="card">
            <div className="card__head"><h3>Details & rates</h3><StatusPill status={car.status} /></div>
            <div className="detail-specs">
              <div className="detail-stat"><span>Year</span><strong>{car.year}</strong></div>
              <div className="detail-stat"><span>Seats</span><strong>{car.seats}</strong></div>
              <div className="detail-stat"><span>Bags</span><strong>{car.bags}</strong></div>
              <div className="detail-stat"><span>Fuel</span><strong>{car.fuel}</strong></div>
              <div className="detail-stat"><span>Mileage cap</span><strong>{car.mileage_cap_km?.toLocaleString()} km</strong></div>
              <div className="detail-stat"><span>Deposit (refundable)</span><strong>{formatKes(car.deposit_kes)}</strong></div>
              <div className="detail-stat"><span>Daily rate</span><strong>{formatKes(car.daily_rate_kes)}</strong></div>
            </div>
          </div>
          {car.booked_ranges.length > 0 && (
            <div className="card">
              <h3>Outstanding rental</h3>
              <ul className="booked-ranges">{car.booked_ranges.map((range) => <li key={range.booking_id}>{formatEat(range.pickup_at)} – {formatEat(range.return_at)} <StatusPill status={range.status} /></li>)}</ul>
            </div>
          )}
        </aside>
      </div>
      <div className="detail-cta-row">
        <Button className="detail-cta" disabled={!quote.data || car.insurance_expired} onClick={() => navigate(`/checkout?${new URLSearchParams({ vehicleId: id, pickup, return: returnAt })}`)}><ArrowUpDown aria-hidden="true" size={16} /> Book this car</Button>
      </div>
    </section>
  )
}

function LabelInput({ label, ...rest }: any) {
  return (
    <label className="form-field">
      <span className="form-field__label">{label}</span>
      <input className="control" {...rest} />
    </label>
  )
}

function formatEatLong(value: string) {
  return formatInTimeZone(value, EAT, 'EEE dd MMM yyyy, HH:mm')
}

function paymentNeedsPolling(status?: string) {
  return !status || status.toLowerCase() === 'pending'
}

function paymentSucceeded(status?: string) {
  return ['paid', 'completed'].includes(status?.toLowerCase() ?? '')
}

function usePublicBooking(reference: string, phone: string, enabled: boolean) {
  return useQuery({
    queryKey: ['public-booking', reference, phone],
    queryFn: () => lookupPublicBooking(reference, phone),
    enabled: Boolean(reference && phone && enabled),
    refetchInterval: (query) => {
      const currentBooking = query.state.data
      const driverAssigned = Boolean(currentBooking?.driver_name || currentBooking?.trip_status === 'Assigned')
      const completed = ['Completed', 'Cancelled', 'Expired'].includes(currentBooking?.status ?? '')
      return driverAssigned || completed ? false : 15_000
    },
  })
}

function BookingTimelineView({
  booking,
  phone,
  fallbackStatus,
  totalKes,
}: {
  booking?: Awaited<ReturnType<typeof lookupPublicBooking>>
  phone: string
  fallbackStatus: string
  totalKes: number
}) {
  if (!booking) return <p role="status">Refreshing booking and driver status…</p>
  const status = booking.status
  const paid = ['paid', 'completed'].includes(booking.payment_status?.toLowerCase() ?? '')
    || ['Confirmed', 'CheckedOut', 'Overdue', 'Completed'].includes(status)
  const assigned = Boolean(booking.driver_name || booking.trip_status === 'Assigned')
  const pickedUp = ['CheckedOut', 'Overdue', 'Completed'].includes(status)
    || ['EnRoute', 'CustomerOnboard', 'Completed'].includes(booking.trip_status ?? '')
  const returned = status === 'Completed' || booking.trip_status === 'Completed'
  const timeline = [
    { title: 'Paid', done: paid },
    { title: 'Driver assigned', done: assigned },
    { title: 'Pickup', done: pickedUp },
    { title: 'Return', done: returned },
  ]

  return <div className="booking-confirmation">
    <div className="booking-confirmation__summary">
      <div><span>Booking status</span><StatusPill status={booking.payment_status ?? fallbackStatus} /></div>
      <div><span>Pickup</span><strong>{formatEatLong(booking.pickup_at)}</strong></div>
      <div><span>Return</span><strong>{formatEatLong(booking.return_at)}</strong></div>
      <div><span>Total</span><strong>{formatKes(totalKes)}</strong></div>
      <div><span>Customer phone</span><strong>{formatKenyanPhone(phone)}</strong></div>
    </div>
    <ol aria-label="Booking timeline" className="booking-timeline">
      {timeline.map((item) => <li className={item.done ? 'is-done' : ''} key={item.title}>
        <span className="booking-timeline__marker">{item.done && <Check aria-hidden="true" size={13} />}</span>
        <span>{item.title}</span>
      </li>)}
    </ol>
    {paid && !assigned && !returned && <p className="driver-assignment-note">Payment received. We are assigning your driver, usually within 15 minutes.</p>}
    {assigned && booking.driver_name && <div className="assigned-driver">
      <div><span>Your driver</span><strong>{booking.driver_name}</strong><p>{booking.driver_phone || 'Phone number unavailable'}</p></div>
      {booking.driver_phone && <a className="button button--primary" href={`tel:${booking.driver_phone}`}><PhoneCall aria-hidden="true" size={16} /> Call driver</a>}
    </div>}
  </div>
}

export function CheckoutPage() {
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const vehicleId = searchParams.get('vehicleId') ?? ''
  const pickup = searchParams.get('pickup') ?? ''
  const returnAt = searchParams.get('return') ?? ''
  const withChauffeur = searchParams.get('chauffeur') === 'true'
  const zone = (searchParams.get('zone') as 'in_town' | 'upcountry') || 'in_town'
  const extras = (searchParams.get('extras')?.split(',').filter(Boolean) ?? []) as PublicExtra[]
  const [customer, setCustomer] = useState({ name: '', phone: '', email: '', idType: 'national_id', idNumber: '', pickupLocation: '' })
  const [booking, setBooking] = useState<Awaited<ReturnType<typeof createPublicBooking>> | null>(null)
  const [payPhone, setPayPhone] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState(1)
  const [paymentId, setPaymentId] = useState<string | null>(null)
  const [paymentStartedAt, setPaymentStartedAt] = useState<number | null>(null)
  const [clock, setClock] = useState(Date.now())
  const [paying, setPaying] = useState(false)

  const quote = useQuery({
    queryKey: ['checkout-quote', vehicleId, pickup, returnAt, withChauffeur, zone, extras],
    queryFn: () => calculatePublicQuote({ vehicle_id: vehicleId, pickup_at: pickup, return_at: returnAt, with_chauffeur: withChauffeur, chauffeur_zone: withChauffeur ? zone : undefined, extras }),
    enabled: Boolean(vehicleId && pickup && returnAt),
  })
  const vehicle = useQuery({
    queryKey: ['checkout-vehicle', vehicleId, pickup, returnAt],
    queryFn: () => fetchPublicVehicle(vehicleId, pickup, returnAt),
    enabled: Boolean(vehicleId),
  })
  const payment = useQuery({
    queryKey: ['public-payment', paymentId, booking?.reference, payPhone],
    queryFn: () => pollPublicPayment(paymentId!, booking!.reference, normalisePhone(payPhone)),
    enabled: Boolean(paymentId && booking && payPhone),
    refetchInterval: (query) => {
      if (!paymentStartedAt || !paymentNeedsPolling(query.state.data?.status)) return false
      return Date.now() - paymentStartedAt < 90_000 ? 3000 : false
    },
  })
  const confirmation = usePublicBooking(
    booking?.reference ?? '',
    normalisePhone(payPhone),
    step === 4 && Boolean(booking && payPhone),
  )

  useEffect(() => {
    if (!paymentStartedAt) return
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [paymentStartedAt])

  useEffect(() => {
    if (paymentSucceeded(payment.data?.status)) {
      setStep(4)
      void queryClient.invalidateQueries({ queryKey: ['public-booking', booking?.reference] })
    }
  }, [booking?.reference, payment.data?.status, queryClient])

  if (!vehicleId || !pickup || !returnAt) return <section className="page"><EmptyState title="Start from a vehicle" description="Choose a car and dates first." /></section>

  function continueToReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (!customer.name.trim() || !customer.idNumber.trim() || !customer.pickupLocation.trim()) {
      setError('Enter your name, ID or passport, and pickup location.')
      return
    }
    if (!isKenyanPhone(customer.phone)) {
      setError('Enter a valid Kenyan mobile number, such as 0712 345 678.')
      return
    }
    if (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) {
      setError('Enter a valid email address.')
      return
    }
    setPayPhone(normalisePhone(customer.phone))
    setStep(2)
  }

  async function pay() {
    setError(null)
    if (!isKenyanPhone(payPhone)) {
      setError('Enter a valid Kenyan M-Pesa number.')
      return
    }
    if (!quote.data) {
      setError('The price summary is still loading. Please try again.')
      return
    }
    setPaying(true)
    try {
      const reservation = booking ?? await createPublicBooking({
        vehicle_id: vehicleId,
        pickup_at: pickup,
        return_at: returnAt,
        customer_name: customer.name.trim(),
        customer_phone: normalisePhone(customer.phone),
        customer_email: customer.email.trim() || null,
        customer_id_type: customer.idType,
        customer_id_number: customer.idNumber.trim(),
        pickup_location: customer.pickupLocation.trim(),
        with_chauffeur: withChauffeur,
        chauffeur_zone: withChauffeur ? zone : undefined,
        extras,
      })
      setBooking(reservation)
      const result = await startPublicStk(reservation.reference, normalisePhone(payPhone))
      setPaymentId(result.payment_id)
      setPaymentStartedAt(Date.now())
      setClock(Date.now())
      setStep(3)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment could not be started.')
    } finally {
      setPaying(false)
    }
  }

  const secondsRemaining = paymentStartedAt
    ? Math.max(0, 60 - Math.floor((clock - paymentStartedAt) / 1000))
    : 60
  const pollingExpired = Boolean(paymentStartedAt && clock - paymentStartedAt >= 90_000)
  const failedPayment = payment.data && !paymentNeedsPolling(payment.data.status) && !paymentSucceeded(payment.data.status)
  const paymentError = payment.data?.message ?? (payment.isError ? 'Unable to retrieve payment status. Please check again.' : null)

  return (
    <section className="page checkout">
      <header className="checkout-heading"><p className="eyebrow">Secure checkout</p><h1>Complete your booking</h1></header>
      <ol aria-label="Checkout progress" className="checkout-stepper">
        {['Your details', 'Review & pay', 'Payment', 'Confirmation'].map((label, index) => {
          const number = index + 1
          return <li aria-current={step === number ? 'step' : undefined} className={step >= number ? 'is-complete' : ''} key={label}>
            <span className="checkout-stepper__number">{step > number ? <Check aria-hidden="true" size={15} /> : number}</span><span>{label}</span>
          </li>
        })}
      </ol>
      {step === 1 && <form className="checkout-step card" onSubmit={continueToReview}>
        <h2>Your details</h2>
        <div className="checkout-fields">
          <LabelInput autoComplete="name" label="Full name" onChange={(event: React.ChangeEvent<HTMLInputElement>) => setCustomer({ ...customer, name: event.target.value })} required value={customer.name} />
          <LabelInput autoComplete="tel" label="Phone number" onChange={(event: React.ChangeEvent<HTMLInputElement>) => setCustomer({ ...customer, phone: event.target.value })} placeholder="0712 345 678" required value={customer.phone} />
          <LabelInput autoComplete="email" label="Email" onChange={(event: React.ChangeEvent<HTMLInputElement>) => setCustomer({ ...customer, email: event.target.value })} type="email" value={customer.email} />
          <label className="form-field"><span className="form-field__label">ID type</span>
            <select className="control" onChange={(event) => setCustomer({ ...customer, idType: event.target.value })} value={customer.idType}><option value="national_id">National ID</option><option value="passport">Passport</option></select>
          </label>
          <LabelInput label="National ID / Passport number" onChange={(event: React.ChangeEvent<HTMLInputElement>) => setCustomer({ ...customer, idNumber: event.target.value })} required value={customer.idNumber} />
          <LabelInput label="Pickup location" onChange={(event: React.ChangeEvent<HTMLInputElement>) => setCustomer({ ...customer, pickupLocation: event.target.value })} placeholder="Airport, hotel, or address" required value={customer.pickupLocation} />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="checkout-step__actions"><Button type="submit">Continue to review <ArrowRight aria-hidden="true" size={16} /></Button></div>
      </form>}
      {step === 2 && <div className="checkout-step card">
        <h2>Review & pay</h2>
        <div className="checkout-review">
          {vehicle.data?.photos?.[0]
            ? <img alt={`${vehicle.data.brand} ${vehicle.data.model}`} src={publicVehiclePhotoUrl(vehicleId, vehicle.data.photos[0].id)} />
            : <div aria-label="Vehicle photo unavailable" className="checkout-review__placeholder" role="img"><CarFront aria-hidden="true" size={36} /></div>}
          <div><h3>{vehicle.data ? `${vehicle.data.brand} ${vehicle.data.model}` : 'Selected vehicle'}</h3><p>{vehicle.data?.plate_number}</p></div>
        </div>
        <dl className="checkout-review__dates">
          <div><dt>Pickup</dt><dd>{formatEatLong(pickup)}</dd></div>
          <div><dt>Return</dt><dd>{formatEatLong(returnAt)}</dd></div>
          <div><dt>Pickup location</dt><dd>{customer.pickupLocation}</dd></div>
        </dl>
        {quote.isLoading && <Skeleton rows={3} />}
        {quote.data && <dl className="quote-summary checkout-review__price">
          <div className="summary-row"><dt>Base price ({quote.data.days} days)</dt><dd>{formatKes(quote.data.base_rental_kes)}</dd></div>
          {quote.data.chauffeur_fee_kes > 0 && <div className="summary-row"><dt>Chauffeur</dt><dd>{formatKes(quote.data.chauffeur_fee_kes)}</dd></div>}
          {quote.data.extras.map((line) => <div className="summary-row" key={line.code}><dt>{line.label}</dt><dd>{formatKes(line.amount_kes)}</dd></div>)}
          <div className="summary-row"><dt>VAT ({quote.data.vat_percent}%)</dt><dd>{formatKes(quote.data.vat_kes)}</dd></div>
          <div className="summary-row"><dt>Refundable deposit</dt><dd>{formatKes(quote.data.deposit_kes)}</dd></div>
          <div className="summary-total"><dt>Total due</dt><dd>{formatKes(quote.data.total_due_kes)}</dd></div>
        </dl>}
        <LabelInput autoComplete="tel" label="M-Pesa number to charge" onChange={(event: React.ChangeEvent<HTMLInputElement>) => setPayPhone(event.target.value)} value={payPhone} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="checkout-step__actions">
          <Button onClick={() => { setError(null); setStep(1) }} variant="secondary">Back</Button>
          <Button disabled={paying || quote.isLoading || !quote.data} onClick={() => void pay()}>{paying ? 'Sending request…' : `Pay ${formatKes(quote.data?.total_due_kes ?? 0)} with M-Pesa`}</Button>
        </div>
      </div>}
      {step === 3 && <div className="checkout-step card payment-state" aria-live="polite">
        {paymentNeedsPolling(payment.data?.status) && !pollingExpired && <>
          <LoaderCircle aria-hidden="true" className="payment-state__spinner" size={42} /><h2>Check your phone</h2>
          <p>Enter your M-Pesa PIN to complete payment.</p>
          <p className="payment-state__countdown">{secondsRemaining > 0 ? `Request expires in ${secondsRemaining}s` : 'Waiting for M-Pesa confirmation…'}</p>
          {payment.isError && <p className="error" role="alert">{paymentError}</p>}
        </>}
        {paymentSucceeded(payment.data?.status) && <><CheckCircle2 aria-hidden="true" className="payment-state__success" size={48} /><h2>Payment received</h2><p>{payment.data?.message}</p></>}
        {failedPayment && <>
          <h2>{payment.data?.status === 'Cancelled' ? 'Payment cancelled' : payment.data?.status === 'Timeout' ? 'Request timed out' : 'Payment unsuccessful'}</h2><p>{paymentError}</p>
          <div className="checkout-step__actions">
            <Button onClick={() => { setPaymentId(null); setPaymentStartedAt(null); setStep(2) }}>Try again</Button>
            {payment.data?.status === 'Cancelled' && <Button onClick={() => { setPaymentId(null); setPaymentStartedAt(null); setStep(2) }} variant="secondary">Change number</Button>}
          </div>
        </>}
        {pollingExpired && paymentNeedsPolling(payment.data?.status) && <><h2>Still waiting for confirmation</h2><p>We haven't received a final M-Pesa response yet.</p><Button onClick={() => void payment.refetch()}>Check status again</Button></>}
        {booking && <Link className="secondary-link" to={`/booking/${encodeURIComponent(booking.reference)}?phone=${encodeURIComponent(payPhone)}`}>View booking status</Link>}
      </div>}
      {step === 4 && booking && <div className="checkout-step card">
        <CheckCircle2 aria-hidden="true" className="payment-state__success" size={44} /><h2>Booking confirmed</h2>
        <p>Reference <strong>{booking.reference}</strong></p>
        <p>M-Pesa receipt: <strong>{confirmation.data?.mpesa_receipt ?? payment.data?.mpesa_receipt ?? 'Confirmation pending'}</strong></p>
        <BookingTimelineView booking={confirmation.data} phone={payPhone} fallbackStatus="Confirmed" totalKes={booking.total_kes} />
        <Link className="secondary-link" to={`/booking/${encodeURIComponent(booking.reference)}?phone=${encodeURIComponent(payPhone)}`}>Open booking status</Link>
      </div>}
    </section>
  )
}

export function BookingPage() {
  const { ref = '' } = useParams()
  const [searchParams] = useSearchParams()
  const [phone, setPhone] = useState(searchParams.get('phone') ? normalisePhone(searchParams.get('phone')!) : '')
  const [submittedPhone, setSubmittedPhone] = useState(searchParams.get('phone') ? normalisePhone(searchParams.get('phone')!) : '')
  const [paymentId, setPaymentId] = useState<string | null>(null)
  const [payError, setPayError] = useState<string | null>(null)
  const booking = usePublicBooking(ref, submittedPhone, Boolean(submittedPhone))
  const payment = useQuery({
    queryKey: ['public-payment', paymentId, ref, submittedPhone],
    queryFn: () => pollPublicPayment(paymentId!, ref, submittedPhone),
    enabled: Boolean(paymentId && submittedPhone),
    refetchInterval: (query) => paymentNeedsPolling(query.state.data?.status) ? 3000 : false,
  })

  async function pay() {
    setPayError(null)
    if (!isKenyanPhone(phone)) {
      setPayError('Enter a valid Kenyan M-Pesa number.')
      return
    }
    try {
      const result = await startPublicStk(ref, normalisePhone(phone))
      setPaymentId(result.payment_id)
    } catch (error) {
      setPayError(error instanceof Error ? error.message : 'Payment could not be started')
    }
  }

  const canPay = booking.data?.status === 'Reserved'
    && (!paymentId || Boolean(payment.data && !paymentNeedsPolling(payment.data.status)))

  return (
    <section className="page status-page">
      <div className="status-hero">
        <div className="status-icon"><Eye aria-hidden="true" size={22} /></div>
        <div><h1>Booking status</h1><p>Check how your reservation is doing.</p></div>
      </div>
      {!submittedPhone && (
        <div className="card lookup">
          <h2>Look up your booking</h2>
          <p>Enter the booking reference and phone number you used.</p>
          <LabelInput label="Booking reference" readOnly value={ref} />
          <LabelInput label="Phone" onChange={(event: React.ChangeEvent<HTMLInputElement>) => setPhone(event.target.value)} value={phone} />
          <Button disabled={!isKenyanPhone(phone)} onClick={() => setSubmittedPhone(normalisePhone(phone))}><Map aria-hidden="true" size={16} /> Check booking</Button>
        </div>
      )}
      {booking.isLoading && <Skeleton rows={3} />}
      {booking.isError && <p className="error" role="alert">{booking.error instanceof Error ? booking.error.message : 'Booking not found'}</p>}
      {booking.data && <div className="card booking-status-card">
        <h2>Booking {booking.data.reference}</h2>
        <BookingTimelineView booking={booking.data} fallbackStatus={booking.data.status} phone={submittedPhone} totalKes={booking.data.total_kes} />
        {booking.data.mpesa_receipt && <p>M-Pesa receipt: <strong>{booking.data.mpesa_receipt}</strong></p>}
      </div>}
      {canPay && <div className="card"><Button className="full-button" onClick={() => void pay()}><ArrowRight aria-hidden="true" size={16} /> Pay with M-Pesa</Button></div>}
      {payError && <p className="error" role="alert">{payError}</p>}
      {payment.data && <div className="card payment-state"><h2>Payment {formatStatus(payment.data.status)}</h2><p>{payment.data.message}</p>{payment.data.mpesa_receipt && <p>Receipt: <strong>{payment.data.mpesa_receipt}</strong></p>}</div>}
    </section>
  )
}

export function AboutPage() {
  return (
    <section className="page">
      <header className="page__header">
        <p className="eyebrow">About Gari Poa</p>
        <h1>Rent a car that moves with you</h1>
        <p className="lead">Gari Poa combines a modern fleet with reliable gear transport and clear pay-as-you-go rates.</p>
      </header>
      <div className="about-grid">
        <div className="card">
          <div className="card__head"><h2>Our promise</h2><Building2 aria-hidden="true" size={22} /></div>
          <ul className="about-points"><li>Modern fleets with colour-coded trim features.</li><li>Transparent, shock-free rates in KES.</li><li>Professional photo-proven mileage terms.</li><li>Instant dispatch via phone or app.</li></ul>
        </div>
        <div className="card">
          <div className="card__head"><h2>How we work</h2><Clock3 aria-hidden="true" size={22} /></div>
          <ul className="about-points"><li>Secure your booking with a timed free hold.</li><li>M-Pesa, bank transfer or pay at pickup.</li><li>Inspection photos captured on arrival and return.</li></ul>
        </div>
        <div className="card">
          <div className="card__head"><h2>What you get</h2><Eye aria-hidden="true" size={22} /></div>
          <ul className="about-points"><li>Customer support on call from 8am to 7pm.</li><li>24/7 emergency recovery coordination.</li><li>Water bottle, tissues and internet hotspots.</li></ul>
        </div>
      </div>
    </section>
  )
}

function openMailto() {
  window.location.href = 'mailto:hello@garipoa.co.ke'
}

export function ContactPage() {
  return (
    <section className="page">
      <header className="page__header">
        <p className="eyebrow">Contact us</p>
        <h1>Need help? Our team is ready to meet you.</h1>
        <p className="lead">Send a message or visit our desk — we’ll help you pick a car and plan your trip.</p>
      </header>
      <div className="contact-grid">
        <div className="card">
          <div className="card__head"><h2>Send us a message</h2><MessageSquare aria-hidden="true" size={22} /></div>
          <form className="form-column">
            <LabelInput label="Name" />
            <LabelInput label="Phone" placeholder="0712 345 678" />
            <LabelInput label="Email" type="email" />
            <textarea aria-label="Message" className="control" placeholder="What would you like to know?" rows={4} />
            <Button className="full-button" onClick={openMailto}>Send message</Button>
          </form>
        </div>
        <div className="card">
          <div className="card__head"><h2>Visit our desk</h2><MapPin aria-hidden="true" size={22} /></div>
          <ul className="contact-list"><li><MapPin aria-hidden="true" size={18} />{' '}Mombasa Road, Nairobi, Kenya</li><li><Phone aria-hidden="true" size={18} />{' '}+254 700 123 456</li><li><Mail aria-hidden="true" size={18} /><span>{' '}Email: hello@garipoa.co.ke</span></li></ul>
          <p className="lead">Office hours: 8:00 am – 7:00 pm, Monday to Saturday.</p>
        </div>
        <div className="card wide">
          <div className="card__head"><h2>How we get you there</h2><Check aria-hidden="true" size={22} /></div>
          <ul className="about-points"><li>Pickup on time with security photo guarantee.</li><li>Inter-fleet transfers via taxi or rideshare.</li><li>Productible tracking and booking alerts via SMS.</li></ul>
        </div>
      </div>
    </section>
  )
}
