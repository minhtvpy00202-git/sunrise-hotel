import { phoneInputProps } from './phoneInput'
import Dropdown from './Dropdown'
import { useState } from 'react'

export default function StayGuestFields({ prefix = '' }: { prefix?: string }) {
  const [kind, setKind] = useState('VN_ADULT')
  return <>
    <label>Loại khách<Dropdown name={prefix + 'kind'} value={kind} onChange={event => setKind(event.target.value)}>
      <option value="VN_ADULT">Người lớn Việt Nam</option>
      <option value="VN_CHILD">Trẻ em Việt Nam</option>
      <option value="FOREIGN_ADULT">Người lớn nước ngoài</option>
      <option value="FOREIGN_CHILD">Trẻ em nước ngoài</option>
    </Dropdown></label>
    <label>Họ tên<input name={prefix + 'name'} required maxLength={200} /></label>
    <label>Điện thoại (không bắt buộc)<input name={prefix + 'phone'} {...phoneInputProps} /></label>
    <label>Ngày sinh<input name={prefix + 'birthDate'} type="date" required /></label>
    {kind !== 'VN_CHILD' && <>
      <label>Giới tính<Dropdown name={prefix + 'gender'} defaultValue="" required>
        <option value="" disabled>Chọn giới tính</option>
        <option value="Nam">Nam</option>
        <option value="Nữ">Nữ</option>
      </Dropdown></label>
      <label>{kind.startsWith('FOREIGN') ? 'Hộ chiếu' : 'CCCD'}<input name={prefix + 'document'} required /></label>
    </>}
    {kind.startsWith('FOREIGN')
      ? <label>Quốc tịch<input name={prefix + 'nationality'} required /></label>
      : <label>Địa chỉ / Nơi ở<input name={prefix + 'address'} required /></label>}
  </>
}
