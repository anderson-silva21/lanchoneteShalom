import { useEffect, useState } from 'react'

import { api } from '../../services/api'
import { formatDate } from '../../utils/formatters'
import { saoPauloToday } from './saoPauloToday'

const blankAppointment = () => ({
  brother_id: '',
  occurred_on: saoPauloToday(),
  start_time: '19:00',
  end_time: '20:00',
  location: '',
  category: 'pastoral',
  notes: '',
  status: 'scheduled'
})

export function AppointmentsPanel({
  sheep,
  appointments,
  canRead,
  canCreate,
  canUpdate,
  onAppointmentsChange,
  onMessage,
  scheduleSeed = null
}) {
  const [appointment, setAppointment] = useState(blankAppointment)
  const [appointmentId, setAppointmentId] = useState(null)

  useEffect(() => {
    if (!scheduleSeed?.brother_id) return
    setAppointmentId(null)
    setAppointment({
      ...blankAppointment(),
      brother_id: String(scheduleSeed.brother_id),
      notes: ''
    })
  }, [scheduleSeed])

  async function createAppointment(event) {
    event.preventDefault()
    try {
      if (appointmentId) {
        await api.updatePastoralAppointment(appointmentId, {
          ...appointment,
          brother_id: undefined,
          status: appointment.status || 'scheduled'
        })
      } else {
        await api.createPastoralAppointment({ ...appointment, brother_id: Number(appointment.brother_id) })
      }
      onMessage(
        appointmentId
          ? 'Acompanhamento atualizado; alterações de horário foram preservadas no histórico.'
          : 'Acompanhamento agendado com conteúdo reservado.'
      )
      setAppointmentId(null)
      setAppointment({ ...appointment, notes: '', status: 'scheduled' })
      if (canRead) onAppointmentsChange(await api.pastoralAppointments())
    } catch (error) {
      onMessage(error.message)
    }
  }

  return (
    <div className="grid gap-4">
      {canRead && (
        <section className="grid gap-2">
          <h3 className="font-display text-lg font-semibold">Acompanhamentos autorizados</h3>
          {appointments.map((item) => (
            <article key={item.id} className="grid gap-2 rounded-xl border border-line p-3 dark:border-shalom-gold/20">
              <strong>{item.full_name} · {formatDate(item.occurred_on)} {item.start_time || ''}</strong>
              <span className="text-sm">{item.notes}</span>
              <span className="mission-muted text-xs">{item.status} · {item.location || ''}</span>
              {canUpdate && (
                <button
                  type="button"
                  className="mission-btn min-h-10 justify-self-start px-3"
                  onClick={() => {
                    setAppointmentId(item.id)
                    setAppointment({
                      brother_id: String(item.brother_id),
                      occurred_on: item.occurred_on,
                      start_time: item.start_time || '',
                      end_time: item.end_time || '',
                      location: item.location || '',
                      category: item.category,
                      notes: item.notes,
                      status: item.status
                    })
                  }}
                >
                  Editar / reagendar
                </button>
              )}
            </article>
          ))}
          {appointments.length === 0 && <p className="mission-muted text-sm">Nenhum registro disponível.</p>}
        </section>
      )}

      {canCreate && (
        <form onSubmit={createAppointment} className="grid gap-3 rounded-2xl border border-line p-4 dark:border-shalom-gold/20 sm:grid-cols-2">
          <h3 className="font-display text-lg font-semibold sm:col-span-2">
            {appointmentId ? 'Editar ou reagendar acompanhamento' : 'Agendar acompanhamento pastoral privado'}
          </h3>
          <label className="text-sm">
            Ovelha
            <select
              required
              disabled={Boolean(appointmentId)}
              className="mission-input mt-1 h-11 w-full px-3"
              value={appointment.brother_id}
              onChange={(e) => setAppointment({ ...appointment, brother_id: e.target.value })}
            >
              <option value="">Selecionar ovelha vinculada</option>
              {sheep.map((person) => (
                <option key={person.id} value={person.id}>{person.preferred_name || person.full_name}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Data
            <input
              required
              type="date"
              className="mission-input mt-1 h-11 w-full px-3"
              value={appointment.occurred_on}
              onChange={(e) => setAppointment({ ...appointment, occurred_on: e.target.value })}
            />
          </label>
          <label className="text-sm">
            Início
            <input
              type="time"
              className="mission-input mt-1 h-11 w-full px-3"
              value={appointment.start_time}
              onChange={(e) => setAppointment({ ...appointment, start_time: e.target.value })}
            />
          </label>
          <label className="text-sm">
            Termino
            <input
              type="time"
              className="mission-input mt-1 h-11 w-full px-3"
              value={appointment.end_time}
              onChange={(e) => setAppointment({ ...appointment, end_time: e.target.value })}
            />
          </label>
          <label className="text-sm">
            Local
            <input
              className="mission-input mt-1 h-11 w-full px-3"
              value={appointment.location}
              onChange={(e) => setAppointment({ ...appointment, location: e.target.value })}
            />
          </label>
          {appointmentId && (
            <label className="text-sm">
              Situação
              <select
                className="mission-input mt-1 h-11 w-full px-3"
                value={appointment.status}
                onChange={(e) => setAppointment({ ...appointment, status: e.target.value })}
              >
                <option value="scheduled">Agendado</option>
                <option value="completed">Realizado</option>
                <option value="cancelled">Cancelado</option>
              </select>
            </label>
          )}
          <label className="text-sm sm:col-span-2">
            Notas privadas
            <textarea
              required
              maxLength="10000"
              className="mission-input mt-1 min-h-28 w-full px-3 py-2"
              value={appointment.notes}
              onChange={(e) => setAppointment({ ...appointment, notes: e.target.value })}
            />
          </label>
          <p className="mission-muted text-xs sm:col-span-2">
            As notas so são retornadas a usuários autorizados e nunca aparecem no calendário comunitário.
          </p>
          <div className="flex gap-2">
            <button className="mission-btn mission-btn-primary min-h-11 px-4">
              {appointmentId ? 'Salvar alterações' : 'Agendar'}
            </button>
            {appointmentId && (
              <button
                type="button"
                className="mission-btn min-h-11 px-4"
                onClick={() => {
                  setAppointmentId(null)
                  setAppointment({ ...appointment, notes: '', status: 'scheduled' })
                }}
              >
                Cancelar edição
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  )
}

export { blankAppointment }
