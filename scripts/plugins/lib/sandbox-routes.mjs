// Mirrors serviceRoutes.ts in the host. Unknown rule types are not evidence of a bad submission.
function accepts(rule, value) {
  switch (rule.type) {
    case 'uint': {
      const n = typeof value === 'string' && /^\d{1,16}$/u.test(value) ? Number(value) : value
      return Number.isSafeInteger(n) && n >= rule.min && n <= rule.max
    }
    case 'enum': return (typeof value === 'string' || Number.isSafeInteger(value)) && rule.values.includes(String(value))
    case 'text': return typeof value === 'string' && !!value.trim() && [...value].length <= rule.max && !/\p{Cc}/u.test(value)
    case 'neteaseSongIds':
      return Array.isArray(value) && value.length > 0 && value.length <= 200 && value.every(row =>
        row && !Array.isArray(row) && Object.keys(row).length === 1 && Number.isSafeInteger(row.id) && row.id > 0)
    default: return undefined
  }
}

export function validParameters(route, {params = {}, query = {}}) {
  const form = route.paramParameters ?? {}
  const path = route.pathParameters ?? {}
  if (Object.keys(params).some(key => !Object.hasOwn(form, key) && !Object.hasOwn(path, key))) return false
  if (Object.keys(query).some(key => key !== 'page' || !route.pageParameters?.length)) return false
  if (query.page !== undefined && (!Number.isInteger(query.page) || query.page < 0 || query.page > 0xffffffff)) return false
  for (const [key, rule] of Object.entries({...form, ...path})) {
    if (Object.hasOwn(path, key)) {
      if (['.', '..'].includes(params[key]) || /[/\\%?#]/u.test(String(params[key]))) return false
    } else if (!Object.hasOwn(params, key) && Object.hasOwn(route.parameters ?? {}, key)) continue
    const valid = accepts(rule, params[key])
    if (valid !== true) return valid
  }
  return true
}

// Use only the host projection. Never call a service or use personal test data.
export function sampleResponse(route, params = {}) {
  const data = Object.create(null)
  const lists = new Set(route.musicRecords?.lists)
  if (route.fields.includes('playlist.id') && !route.fields.includes('playlist.tracks.id')) lists.add('playlist')
  for (const field of route.fields) {
    const parts = field.split('.')
    const name = parts.pop()
    let row = data
    let prefix = ''
    for (const key of parts) {
      prefix = prefix ? prefix + '.' + key : key
      const array = lists.has(prefix) || (['ar', 'artists', 'list'].includes(key) || key.endsWith('Ids'))
      row[key] ??= array ? [Object.create(null)] : Object.create(null)
      row = array ? row[key][0] : row[key]
    }
    row[name] ??= /^(more|hasMore|subscribed)$/u.test(name) ? false :
      /^(dt|duration)$/u.test(name) ? 120000 : /(id|count)$/iu.test(name) ? 1 : 'Sample'
  }
  // Some projections expose a full ID list alongside only a prefix of its records.
  // A filtered plugin can legitimately return fewer rows, so this is only a review hint.
  let expected = 0
  for (const field of lists) {
    const path = field.split('.')
    const name = path.pop()
    const parent = path.reduce((value, key) => value?.[key], data)
    const ids = parent?.[name.replace(/s$/u, '') + 'Ids']
    if (Array.isArray(ids) && ids.length === 1 && Array.isArray(parent[name])) {
      ids.push({id: 2})
      expected = ids.length
    }
    for (const [key, rule] of Object.entries(route.paramParameters ?? {})) {
      if (rule.type === 'neteaseSongIds' && Array.isArray(params[key]) && Array.isArray(parent?.[name])) {
        parent[name] = params[key].map(({id}) => ({...parent[name][0], id, name: 'Sample ' + id}))
      }
    }
  }
  return {response: {status: 200, data}, expected}
}
