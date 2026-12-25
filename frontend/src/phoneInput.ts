export const phoneInputProps = {
  type: 'tel',
  inputMode: 'numeric',
  autoComplete: 'tel',
  maxLength: 11,
  pattern: '0[0-9]{0,10}',
  title: 'Bắt đầu bằng số 0 và nhập tối đa 11 chữ số.',
} as const
