export const DIAS_SEMANA_SEG = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
export const DIAS_SEMANA_COMPLETOS = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo',
]

export function formatarTempo(minutos) {
  if (!minutos || minutos <= 0) return '0min'
  const h = Math.floor(minutos / 60)
  const m = Math.round(minutos % 60)
  if (h === 0) return `${m}min`
  if (m === 0) return `${h}h`
  return `${h}h ${m}min`
}

export function getBrazilTodayISO() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function addDaysISO(dateISO, days) {
  const base = new Date(`${String(dateISO).slice(0, 10)}T12:00:00`)
  base.setDate(base.getDate() + days)
  const y = base.getFullYear()
  const m = String(base.getMonth() + 1).padStart(2, '0')
  const d = String(base.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getWeekStartISO(referenceISO) {
  const ref = String(referenceISO || getBrazilTodayISO()).slice(0, 10)
  const d = new Date(`${ref}T12:00:00`)
  const daysSinceMonday = (d.getDay() + 6) % 7
  return addDaysISO(ref, -daysSinceMonday)
}

export function formatDateBR(dateISO) {
  const clean = String(dateISO || '').slice(0, 10)
  if (!clean || clean.length !== 10) return ''
  const [y, m, d] = clean.split('-')
  return `${d}/${m}/${y}`
}

export function formatShortDateBR(dateISO) {
  const clean = String(dateISO || '').slice(0, 10)
  if (!clean || clean.length !== 10) return ''
  const [, m, d] = clean.split('-')
  return `${d}/${m}`
}

/**
 * Monta os 7 dias da semana atual (Seg -> Dom) com data exata e minutos estudados.
 */
export function buildSemanaChartData(rows = [], semanaInicio = null) {
  const todayISO = getBrazilTodayISO()
  const startISO = semanaInicio
    ? String(semanaInicio).slice(0, 10)
    : getWeekStartISO(todayISO)

  return DIAS_SEMANA_SEG.map((dia, offset) => {
    const data = addDaysISO(startISO, offset)
    const dow = new Date(`${data}T12:00:00`).getDay()

    const match = (rows || []).find((item) => {
      if (item.data) return String(item.data).slice(0, 10) === data
      return parseInt(item.dia, 10) === dow
    })

    const minutos = match ? parseInt(match.minutos ?? match.min ?? 0, 10) || 0 : 0

    return {
      dia,
      diaCompleto: DIAS_SEMANA_COMPLETOS[offset],
      data,
      dataCurta: formatShortDateBR(data),
      dataCompleta: formatDateBR(data),
      minutos,
      isToday: data === todayISO,
    }
  })
}
