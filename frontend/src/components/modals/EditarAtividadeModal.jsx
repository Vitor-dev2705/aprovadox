import { useState, useEffect } from 'react'
import { FiClock, FiCalendar, FiSave, FiTrash2, FiBook } from 'react-icons/fi'
import toast from 'react-hot-toast'
import Modal from '../ui/Modal'
import { materiaService } from '../../services/materia.service'
import { conteudoService } from '../../services/conteudo.service'
import { sessaoService } from '../../services/sessao.service'
import { formatarTempo } from '../../utils/semana'

const TECNICAS = [
  { value: 'Pomodoro', label: 'Pomodoro (25+5min)' },
  { value: 'Feynman', label: 'Técnica Feynman' },
  { value: 'Active Recall', label: 'Active Recall' },
  { value: 'Revisão Espaçada', label: 'Revisão Espaçada' },
  { value: 'Questões', label: 'Resolução de Questões' },
  { value: 'Leitura', label: 'Leitura Ativa' },
  { value: 'Livre', label: 'Estudo Livre' },
]

function getLocalDateBR(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso))
}

function getLocalTimeBR(iso) {
  if (!iso) return '12:00'
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso))
}

export default function EditarAtividadeModal({ atividade, onClose, onSaved }) {
  const [materias, setMaterias] = useState([])
  const [conteudos, setConteudos] = useState([])
  const [assuntos, setAssuntos] = useState([])

  const [materiaId, setMateriaId] = useState('')
  const [conteudoId, setConteudoId] = useState('')
  const [assuntoId, setAssuntoId] = useState(null)
  const [assuntoNome, setAssuntoNome] = useState('')
  const [horas, setHoras] = useState('0')
  const [minutos, setMinutos] = useState('0')
  const [data, setData] = useState('')
  const [hora, setHora] = useState('12:00')
  const [tecnica, setTecnica] = useState('Leitura')
  const [notas, setNotas] = useState('')

  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!atividade) return
    const total = parseInt(atividade.duracao_minutos, 10) || 0
    setMateriaId(atividade.materia_id ? String(atividade.materia_id) : '')
    setConteudoId(atividade.conteudo_id ? String(atividade.conteudo_id) : '')
    setAssuntoId(atividade.assunto_id || null)
    setAssuntoNome('')
    setHoras(String(Math.floor(total / 60)))
    setMinutos(String(total % 60))
    setData(atividade.data_local_date || getLocalDateBR(atividade.data_inicio))
    setHora(atividade.data_local_time || getLocalTimeBR(atividade.data_inicio))
    setTecnica(atividade.tecnica || 'Leitura')
    setNotas(atividade.notas || '')
    setConfirmDelete(false)

    materiaService
      .getAll()
      .then((r) => setMaterias(r.data || []))
      .catch(() => setMaterias([]))
  }, [atividade])

  useEffect(() => {
    if (!atividade || !materiaId) {
      setConteudos([])
      setAssuntos([])
      return
    }
    Promise.all([
      conteudoService.getByMateria(materiaId).catch(() => ({ data: [] })),
      materiaService.getById(materiaId).catch(() => ({ data: null })),
    ]).then(([rConteudos, rMateria]) => {
      setConteudos(rConteudos.data || [])
      const fromRoot = rMateria.data?.assuntos || []
      const fromConteudos = (rMateria.data?.conteudos || []).flatMap((c) => c.assuntos || [])
      const merged = [...fromRoot, ...fromConteudos]
      const unique = Array.from(new Map(merged.map((a) => [a.id, a])).values())
      setAssuntos(unique)
    })
  }, [atividade, materiaId])

  const totalMinutos =
    Math.max(0, parseInt(horas || 0, 10) || 0) * 60 +
    Math.max(0, parseInt(minutos || 0, 10) || 0)

  const handleSave = async (e) => {
    e.preventDefault()
    if (!atividade) return
    if (!materiaId) {
      toast.error('Selecione uma matéria')
      return
    }
    if (totalMinutos < 1) {
      toast.error('Informe pelo menos 1 minuto de estudo')
      return
    }
    if (!data) {
      toast.error('Informe a data do estudo')
      return
    }

    setSaving(true)
    try {
      let finalAssuntoId = assuntoId
      if (!finalAssuntoId && assuntoNome.trim()) {
        try {
          const { data: novoAssunto } = await materiaService.addAssunto(materiaId, {
            nome: assuntoNome.trim(),
            conteudo_id: conteudoId ? Number(conteudoId) : null,
          })
          finalAssuntoId = novoAssunto.id
        } catch {
          // Segue sem alterar assunto se falhar
        }
      }

      const dataInicio = new Date(`${data}T${hora || '12:00'}:00-03:00`)
      const dataFim = new Date(dataInicio.getTime() + totalMinutos * 60 * 1000)

      const { data: updated } = await sessaoService.update(atividade.id, {
        materia_id: Number(materiaId),
        conteudo_id: conteudoId ? Number(conteudoId) : null,
        assunto_id: finalAssuntoId ? Number(finalAssuntoId) : null,
        tecnica: tecnica || null,
        duracao_minutos: totalMinutos,
        data_inicio: dataInicio.toISOString(),
        data_fim: dataFim.toISOString(),
        notas,
      })

      toast.success('Atividade atualizada!')
      onSaved?.({ deleted: false, xpDiff: updated?.xp_diff || 0 })
      onClose()
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erro ao atualizar atividade')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!atividade) return
    setDeleting(true)
    try {
      const { data: removed } = await sessaoService.delete(atividade.id)
      toast.success('Atividade excluída!')
      onSaved?.({ deleted: true, xpDiff: removed?.xp_diff || 0 })
      onClose()
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erro ao excluir atividade')
    } finally {
      setDeleting(false)
    }
  }

  const hasCustomTecnica =
    tecnica && !TECNICAS.some((t) => t.value === tecnica)

  return (
    <Modal isOpen={!!atividade} onClose={onClose} title="Editar Atividade" size="md">
      {atividade && (
        <form onSubmit={handleSave} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1 scrollbar-thin">
          {/* Tempo de estudo */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-sm font-medium text-slate-300 flex items-center gap-2">
                <FiClock size={14} className="text-brand-400" /> Tempo de estudo
              </label>
              <span className="text-xs font-semibold text-brand-400">
                Total: {formatarTempo(totalMinutos)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="23"
                  value={horas}
                  onChange={(e) => setHoras(e.target.value)}
                  className="input-field text-center text-xl font-black w-full"
                />
                <span className="text-slate-400 font-medium text-sm">h</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="999"
                  value={minutos}
                  onChange={(e) => setMinutos(e.target.value)}
                  className="input-field text-center text-xl font-black w-full"
                />
                <span className="text-slate-400 font-medium text-sm">min</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {[15, 30, 45, 60, 90, 120].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setHoras(String(Math.floor(m / 60)))
                    setMinutos(String(m % 60))
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                    totalMinutos === m
                      ? 'bg-brand-500/20 border-brand-500/40 text-brand-300'
                      : 'border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                  }`}
                >
                  {m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? m % 60 : ''}` : `${m}min`}
                </button>
              ))}
            </div>
          </div>

          {/* Matéria e Técnica */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                <FiBook size={13} className="text-brand-400" /> Matéria
              </label>
              <select
                className="input-field text-sm w-full"
                value={materiaId}
                onChange={(e) => {
                  setMateriaId(e.target.value)
                  setConteudoId('')
                  setAssuntoId(null)
                  setAssuntoNome('')
                }}
              >
                <option value="">— Selecione —</option>
                {materias.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-sm font-medium text-slate-300 mb-1.5 block">
                Técnica
              </label>
              <select
                className="input-field text-sm w-full"
                value={tecnica}
                onChange={(e) => setTecnica(e.target.value)}
              >
                {hasCustomTecnica && <option value={tecnica}>{tecnica}</option>}
                {TECNICAS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Data e Horário */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                <FiCalendar size={13} className="text-slate-400" /> Data
              </label>
              <input
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
                className="input-field text-sm w-full"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                <FiClock size={13} className="text-slate-400" /> Horário
              </label>
              <input
                type="time"
                value={hora}
                onChange={(e) => setHora(e.target.value)}
                className="input-field text-sm w-full"
              />
            </div>
          </div>

          {/* Conteúdo */}
          {conteudos.length > 0 && (
            <div>
              <label className="text-sm font-medium text-slate-300 mb-1.5 block">
                Conteúdo <span className="text-slate-500 text-xs">(opcional)</span>
              </label>
              <select
                className="input-field text-sm w-full"
                value={conteudoId}
                onChange={(e) => setConteudoId(e.target.value)}
              >
                <option value="">— Sem conteúdo específico —</option>
                {conteudos.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{(c.tipo || 'anotacao').toUpperCase()}] {c.titulo}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Assunto */}
          {materiaId && (
            <div>
              <label className="text-sm font-medium text-slate-300 mb-1.5 block">
                Assunto <span className="text-slate-500 text-xs">(opcional)</span>
              </label>
              {assuntos.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {assuntos.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        if (assuntoId === a.id) {
                          setAssuntoId(null)
                        } else {
                          setAssuntoId(a.id)
                          setAssuntoNome('')
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                        assuntoId === a.id
                          ? 'bg-brand-500/20 border border-brand-500/40 text-brand-300'
                          : 'border border-white/10 text-slate-400 hover:border-white/20 hover:text-white'
                      }`}
                    >
                      {a.nome}
                    </button>
                  ))}
                </div>
              )}
              <input
                type="text"
                value={assuntoId ? '' : assuntoNome}
                onChange={(e) => {
                  setAssuntoNome(e.target.value)
                  setAssuntoId(null)
                }}
                placeholder={assuntos.length > 0 ? 'Ou digite um novo assunto...' : 'Ex: Direito Penal - Parte Geral...'}
                className="input-field text-sm w-full"
                disabled={!!assuntoId}
              />
            </div>
          )}

          {/* Notas */}
          <div>
            <label className="text-sm font-medium text-slate-300 mb-1.5 block">
              Anotações <span className="text-slate-500 text-xs">(opcional)</span>
            </label>
            <textarea
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Anotações desta sessão..."
              className="w-full input-field text-sm resize-none h-20"
            />
          </div>

          {/* Ações */}
          <div className="pt-2 border-t border-white/5 space-y-3">
            {confirmDelete ? (
              <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/25">
                <span className="text-xs text-red-300 font-medium">
                  Excluir esta atividade?
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-white/5"
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={deleting}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500 text-white hover:bg-red-600 disabled:opacity-60"
                  >
                    {deleting ? 'Excluindo...' : 'Sim, excluir'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="p-3 rounded-xl border border-red-500/25 text-red-400 hover:bg-red-500/10 transition-all"
                  title="Excluir atividade"
                >
                  <FiTrash2 size={16} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-3 rounded-xl border border-white/10 text-slate-400 hover:text-white hover:border-white/20 transition-all text-sm font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || totalMinutos < 1 || !materiaId}
                  className="flex-1 py-3 rounded-xl bg-gradient-to-r from-brand-500 to-accent-500 text-white font-bold text-sm shadow-lg shadow-brand-500/30 hover:shadow-brand-500/50 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {saving ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <FiSave size={15} /> Salvar
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </form>
      )}
    </Modal>
  )
}
