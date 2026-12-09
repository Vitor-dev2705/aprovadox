import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts'
import { formatarTempo } from '../../utils/semana'

function SemanaTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const entry = payload[0]?.payload
  if (!entry) return null

  return (
    <div className="bg-dark-600 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm shadow-2xl shadow-black/60">
      <div className="flex items-center gap-2 mb-0.5">
        <span className="text-xs font-semibold text-white">{entry.diaCompleto}</span>
        {entry.isToday && (
          <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-brand-500/20 text-brand-300">
            Hoje
          </span>
        )}
      </div>
      <p className="text-[11px] text-slate-400 mb-1.5">{entry.dataCompleta}</p>
      <p className={`text-sm font-bold ${entry.minutos > 0 ? 'text-brand-300' : 'text-slate-400'}`}>
        {formatarTempo(entry.minutos)}
      </p>
    </div>
  )
}

function SemanaAxisTick({ x, y, payload, chartData }) {
  const item = chartData?.[payload?.index]
  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={12}
        textAnchor="middle"
        fill={item?.isToday ? '#a5b4fc' : '#94a3b8'}
        fontSize={12}
        fontWeight={item?.isToday ? 700 : 600}
      >
        {item?.dia || payload?.value}
      </text>
      {item?.dataCurta && (
        <text
          x={0}
          y={0}
          dy={26}
          textAnchor="middle"
          fill={item?.isToday ? '#818cf8' : '#64748b'}
          fontSize={10}
        >
          {item.dataCurta}
        </text>
      )}
    </g>
  )
}

export default function SemanaBarChart({
  data = [],
  height = 200,
  barSize = 32,
  selectedDay = null,
  onDayClick = null,
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart
        data={data}
        barSize={barSize}
        margin={{ top: 8, right: 8, left: 8, bottom: 8 }}
      >
        <XAxis
          dataKey="dia"
          axisLine={false}
          tickLine={false}
          height={38}
          interval={0}
          tick={<SemanaAxisTick chartData={data} />}
        />
        <YAxis hide />
        <Tooltip
          content={<SemanaTooltip />}
          cursor={{ fill: 'rgba(99,102,241,0.08)' }}
        />
        <Bar
          dataKey="minutos"
          name="Minutos"
          radius={[6, 6, 0, 0]}
          className={onDayClick ? 'cursor-pointer' : undefined}
          onClick={(entry) => {
            if (onDayClick && entry?.data) {
              onDayClick(entry.data)
            }
          }}
        >
          {data.map((entry) => {
            const isSelected = selectedDay && selectedDay === entry.data
            let fill = '#27273a'
            if (isSelected) fill = '#10b981'
            else if (entry.isToday) fill = '#6366f1'
            else if (entry.minutos > 0) fill = '#4f46e5'
            return <Cell key={entry.data} fill={fill} />
          })}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
