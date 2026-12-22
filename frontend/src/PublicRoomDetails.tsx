import { useEffect, useRef, useState } from 'react'
import { bookingRequest } from './bookingApi'

type Details = {
  number: string; type: string; description: string | null; capacity: number; area: number | null
  beds: string | null; amenities: string | null; photos: { id: number }[]
}

export const roomPhotoUrl = (roomId: number, photoId: number) =>
  `/api/v1/public/room-photos/${roomId}/${photoId}`

export default function PublicRoomDetails({ roomId, onBack, onSelect, selectionDisabled }: {
  roomId: number; onBack: () => void; onSelect: () => void; selectionDisabled: boolean
}) {
  const [room, setRoom] = useState<Details | null>(null)
  const [current, setCurrent] = useState(0)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    let active = true
    heading.current?.focus()
    bookingRequest<Details>(`/public/room-photos/${roomId}`).then(data => {
      if (active) setRoom(data)
    }).catch(failure => { if (active) setError(failure.message) })
    return () => { active = false }
  }, [roomId])
  const photo = room?.photos[current]

  return <section id="content" className="booking-workspace booking-online">
    <button className="text-button" type="button" onClick={onBack}>← Về kết quả tìm phòng</button>
    <h1 ref={heading} tabIndex={-1}>{room ? `Phòng ${room.number}` : 'Chi tiết phòng'}</h1>
    {error && <p role="alert">{error}</p>}
    {!room && !error && <p role="status">Đang tải thông tin phòng…</p>}
    {room && <div className="booking-columns room-detail">
      <div className="booking-panel room-gallery">
        {photo ? <>
          <img className="room-detail-photo" src={roomPhotoUrl(roomId, photo.id)}
            alt={`Phòng ${room.number}, ảnh ${current + 1} trên ${room.photos.length}`} />
          <div className="room-gallery-thumbnails" aria-label="Ảnh phòng">{room.photos.map(({ id }, index) =>
            <button key={id} type="button" aria-label={`Xem ảnh ${index + 1}`}
              aria-pressed={index === current} onClick={() => setCurrent(index)}>
              <img src={roomPhotoUrl(roomId, id)} alt="" loading="lazy" />
            </button>)}</div>
        </> : <p>Phòng chưa có ảnh.</p>}
      </div>
      <div className="booking-panel">
        <h2>{room.type}</h2>
        <p>Tối đa {room.capacity} khách{room.area !== null && ` · ${room.area.toLocaleString('vi-VN')} m²`}</p>
        {room.description && <p className="room-description">{room.description}</p>}
        {room.beds && <p><strong>Giường</strong> {room.beds}</p>}
        {room.amenities && <p><strong>Tiện nghi</strong> {room.amenities}</p>}
        <button className="primary" type="button" disabled={selectionDisabled} onClick={onSelect}>Chọn phòng</button>
      </div>
    </div>}
  </section>
}
