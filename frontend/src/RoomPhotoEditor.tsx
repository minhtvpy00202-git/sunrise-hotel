import { useEffect, useState } from 'react'
import { bookingRequest } from './bookingApi'

export type PhotoDraft = { id: number; url: string } | { file: File; url: string }
const maxPhotos = 8

export default function RoomPhotoEditor({ roomId, busy, onChange }: {
  roomId?: number; busy: boolean; onChange: (photos: PhotoDraft[]) => void
}) {
  const [photos, setPhotos] = useState<PhotoDraft[]>([])
  const [loaded, setLoaded] = useState(!roomId)
  const [error, setError] = useState('')
  const [createdUrls] = useState(() => new Set<string>())

  useEffect(() => {
    let active = true
    if (roomId) {
      bookingRequest<{ id: number }[]>(`/owner/room-photos/rooms/${roomId}`).then(items => {
        if (!active) return
        setPhotos(items.map(({ id }) => ({ id, url: `/api/v1/owner/room-photos/rooms/${roomId}/${id}` })))
        setLoaded(true)
      }).catch(failure => { if (active) setError(failure.message) })
    }
    return () => {
      active = false
      for (const url of createdUrls) URL.revokeObjectURL(url)
      createdUrls.clear()
    }
  }, [roomId, createdUrls])

  function update(next: PhotoDraft[]) {
    setPhotos(next)
    onChange(next)
  }

  function add(files: File[]) {
    if (!files.length) return
    if (photos.length + files.length > maxPhotos) {
      setError('Mỗi phòng được lưu tối đa 8 ảnh.')
      return
    }
    if (files.some(file => !['image/jpeg', 'image/png'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024)) {
      setError('Chọn ảnh JPEG hoặc PNG, tối đa 5 MB mỗi ảnh.')
      return
    }
    setError('')
    update([...photos, ...files.map(file => {
      const url = URL.createObjectURL(file)
      createdUrls.add(url)
      return { file, url }
    })])
  }

  function remove(photo: PhotoDraft) {
    if ('file' in photo) {
      URL.revokeObjectURL(photo.url)
      createdUrls.delete(photo.url)
    }
    update(photos.filter(entry => entry !== photo))
    setError('')
  }

  return <fieldset className="room-photo-editor" disabled={busy || !loaded}>
    <legend>Ảnh phòng</legend>
    {!loaded && !error && <p role="status">Đang tải ảnh…</p>}
    {error && <p role="alert">{error}</p>}
    <label>Thêm ảnh<input type="file" multiple accept="image/jpeg,image/png" disabled={photos.length >= maxPhotos}
      onChange={event => { add(Array.from(event.target.files ?? [])); event.target.value = '' }} /></label>
    <small>JPEG hoặc PNG, tối đa 8 ảnh, 5 MB mỗi ảnh. Ảnh đầu tiên là ảnh đại diện.</small>
    {!!photos.length && <ul className="room-photo-grid">
      {photos.map((photo, index) => <li key={photo.url}>
        <img src={photo.url} alt={`Ảnh phòng ${index + 1}`} />
        {index === 0 ? <strong>Ảnh đại diện</strong> :
          <button type="button" aria-label={`Đặt ảnh ${index + 1} làm ảnh đại diện`}
            onClick={() => update([photo, ...photos.filter(item => item !== photo)])}>Đặt làm đại diện</button>}
        <button type="button" aria-label={`Xóa ảnh ${index + 1}`} onClick={() => remove(photo)}>Xóa ảnh</button>
      </li>)}
    </ul>}
  </fieldset>
}
