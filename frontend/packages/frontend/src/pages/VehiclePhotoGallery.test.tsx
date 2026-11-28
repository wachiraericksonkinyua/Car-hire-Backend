import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { VehiclePhotoGallery } from './public'

afterEach(cleanup)

const photos = [
  { id: 'photo-1', url: '/photo-1', caption: 'Exterior' },
  { id: 'photo-2', url: '/photo-2', caption: 'Interior' },
  { id: 'photo-3', url: '/photo-3', caption: null },
]

describe('vehicle photo gallery', () => {
  it('navigates through photos with controls, keyboard, touch, and thumbnails', () => {
    render(<VehiclePhotoGallery photos={photos} vehicleId="car-01" vehicleName="Toyota Prado" />)
    const gallery = screen.getByRole('group', { name: 'Vehicle photos' })

    expect(screen.getByRole('img', { name: 'Toyota Prado image 1 of 3' })).toBeInTheDocument()
    expect(screen.getByText('Exterior')).toBeInTheDocument()
    expect(screen.getByText('1 / 3')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Next image' }))
    expect(screen.getByRole('img', { name: 'Toyota Prado image 2 of 3' })).toBeInTheDocument()
    expect(screen.getByText('Interior')).toBeInTheDocument()

    fireEvent.keyDown(gallery, { key: 'ArrowRight' })
    expect(screen.getByText('3 / 3')).toBeInTheDocument()
    fireEvent.keyDown(gallery, { key: 'ArrowRight' })
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
    fireEvent.keyDown(gallery, { key: 'ArrowLeft' })
    expect(screen.getByText('3 / 3')).toBeInTheDocument()

    fireEvent.touchStart(gallery, { changedTouches: [{ clientX: 200 }] })
    fireEvent.touchEnd(gallery, { changedTouches: [{ clientX: 100 }] })
    expect(screen.getByText('1 / 3')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show image 2' }))
    expect(screen.getByRole('button', { name: 'Show image 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show image 2' })).toHaveAttribute('title', 'Interior')
  })

  it('hides navigation controls when only one image is available', () => {
    render(<VehiclePhotoGallery photos={[photos[0]]} vehicleId="car-01" vehicleName="Toyota Prado" />)
    expect(screen.queryByRole('button', { name: 'Previous image' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next image' })).not.toBeInTheDocument()
    expect(screen.getByText('1 / 1')).toBeInTheDocument()
  })
})
