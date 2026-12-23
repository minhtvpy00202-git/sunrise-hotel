import { readStayResponse } from './stayApi'

export type CatalogItem = { id: number; name: string }
export type CatalogKind = 'departments' | 'job-titles'
export type Catalogs = { departments: CatalogItem[]; jobTitles: CatalogItem[] }
export const catalogPath = '/api/v1/owner/employee-catalogs'
export const catalogLabels = { departments: 'Bộ phận', 'job-titles': 'Chức vụ' }
export const catalogItems = (catalogs: Catalogs, kind: CatalogKind) =>
  kind === 'departments' ? catalogs.departments : catalogs.jobTitles

export async function changeCatalog(kind: CatalogKind, method: 'POST' | 'PUT' | 'DELETE', id?: number, name?: string) {
  const token = await readStayResponse(await fetch('/api/v1/session/csrf'), 'Không thể lấy phiên bảo mật.')
  const csrf = await token.json()
  return readStayResponse(await fetch(`${catalogPath}/${kind}${id === undefined ? '' : '/' + id}`, {
    method,
    headers: { 'Content-Type': 'application/json', [csrf.headerName]: csrf.token },
    body: name === undefined ? undefined : JSON.stringify({ name }),
  }), 'Không thể lưu danh mục.')
}

