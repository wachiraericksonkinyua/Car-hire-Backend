import { useState, type ReactNode } from 'react'
import { ArrowRight, CarFront } from 'lucide-react'
import { Link } from 'react-router-dom'

interface VehicleCardPhoto {
  id: string
  caption?: string | null
}

interface VehicleCardProps {
  vehicleId: string
  photos?: VehicleCardPhoto[]
  photoUrl: (photo: VehicleCardPhoto) => string
  name: string
  category: string
  status: string
  price: string
  priceSuffix?: string
  href: string
  detailsLabel: string
  subtitle: ReactNode
  metadata?: ReactNode
  variant: 'home' | 'catalogue'
}

export function VehicleCard({
  vehicleId,
  photos = [],
  photoUrl,
  name,
  category,
  status,
  price,
  priceSuffix,
  href,
  detailsLabel,
  subtitle,
  metadata,
  variant,
}: VehicleCardProps) {
  const [imageFailed, setImageFailed] = useState(false)
  const coverPhoto = photos[0]
  const statusClass = status.toLowerCase().replace(/\s+/g, '-')

  return (
    <article className={`vehicle-card vehicle-card--${variant}`} data-testid={`vehicle-card-${vehicleId}`}>
      <div className="vehicle-card__media">
        {coverPhoto && !imageFailed
          ? <img
              alt={`${name} cover image`}
              className="vehicle-card__image"
              loading="lazy"
              onError={() => setImageFailed(true)}
              src={photoUrl(coverPhoto)}
            />
          : <div aria-label={`${name} image unavailable`} className="vehicle-card__placeholder" role="img"><CarFront aria-hidden="true" size={42} /></div>}
        <span className={`vehicle-card__status badge badge--${statusClass}`}><span />{status}</span>
      </div>
      <div className="vehicle-card__body">
        <div className="vehicle-card__heading">
          <div className="vehicle-card__identity">
            <p className="vehicle-card__category">{category}</p>
            <h3 className="vehicle-card__title">{name}</h3>
            <p className="vehicle-card__subtitle">{subtitle}</p>
          </div>
          <strong className="vehicle-card__price">{price}{priceSuffix && <span>{priceSuffix}</span>}</strong>
        </div>
        {metadata && <div className="vehicle-card__metadata">{metadata}</div>}
        <Link className="vehicle-card__action" to={href}>{detailsLabel}<ArrowRight aria-hidden="true" size={16} /></Link>
      </div>
    </article>
  )
}
