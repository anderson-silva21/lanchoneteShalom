/** Data local de São Paulo no formato YYYY-MM-DD (calendário BR). */
export function saoPauloToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date())
}
