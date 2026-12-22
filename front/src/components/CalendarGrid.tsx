import { useMemo, type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import { useTaskCategory } from '../api/hooks'
import { useNavigate, Link } from 'react-router-dom'
import type { CalendarDay, DeployEvent, TimedItem } from '../api/types'
import { hiddenPerDay, layoutWeek, type Segment } from '../lib/calendarLayout'
import { addDays, fmtDuration, fmtShort, fmtUsd, itemColor, parseYmd, projectColor, weekKey, ymd } from '../lib/format'
import { Icon } from './Icon'

// 캘린더 칸·막대(세션 화면)
// 주말은 일하지 않아 칸에서 뺀다(기록은 지우지 않으므로 합계에는 남는다)

export const WEEKDAYS = ['월', '화', '수', '목', '금']
const MONTH_LANES = 3

/** 그 날이 든 주의 월요일(ISO 주와 맞춘다) */
export function mondayOf(d: Date): Date {
  return addDays(d, -((d.getDay() + 6) % 7))
}

export function weekDays(monday: Date): string[] {
  return Array.from({ length: 5 }, (_, i) => ymd(addDays(monday, i)))
}

/** 앞뒤 근무일 — 월요일의 앞은 전주 금, 금요일의 뒤는 다음 주 월 */
export const prevWorkday = (day: string) => ymd(addDays(parseYmd(day), -3))
export const nextWorkday = (day: string) => ymd(addDays(parseYmd(day), 3))

/** 달력에 그릴 주들(월요일 시작, 평일만) */
export function monthWeeks(anchor: Date): string[][] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)
  const rows: string[][] = []
  for (let m = mondayOf(first); m <= last; m = addDays(m, 7)) rows.push(weekDays(m))
  return rows
}

// ───────── 공통 막대 ─────────

function SegmentBar({ seg, row, compact }: { seg: Segment; row: number; compact?: boolean }) {
  const navigate = useNavigate()
  const categoryOf = useTaskCategory()
  const color = itemColor(categoryOf(seg.taskKey, seg.project), seg.color)
  const span = seg.end - seg.start + 1
  const tip = [
    seg.title,
    seg.perDay
      .map((d) => `${Number(d.day.slice(5, 7))}/${Number(d.day.slice(8))} ${fmtShort(d.activeSec)} ${fmtUsd(d.costUsd)}`)
      .join(' · '),
    `합계 ${fmtDuration(seg.activeSec)} · ${fmtUsd(seg.costUsd)}`,
  ].join('\n')
  return (
    <button
      className={`seg${compact ? ' compact' : ''}${seg.contLeft ? ' cont-l' : ''}${seg.contRight ? ' cont-r' : ''}`}
      style={{
        gridColumn: `${seg.start + 1} / ${seg.end + 2}`,
        gridRow: row,
        ['--seg' as string]: color,
      }}
      title={tip}
      onClick={(e) => {
        e.stopPropagation()
        // 상세에서 이 주 사용량을 보여 주려고 보던 주를 넘긴다
        navigate(`/sessions/${seg.taskKey}${seg.perDay[0] ? `?week=${weekKey(parseYmd(seg.perDay[0].day))}` : ''}`)
      }}
    >
      <span className="seg-title">{seg.title}</span>
      {(!compact || span > 1) && (
        <span className="seg-h">
          {fmtShort(seg.activeSec)}
          {!compact && seg.costUsd > 0 && ` · ${fmtUsd(seg.costUsd)}`}
        </span>
      )}
    </button>
  )
}

function dayClass(day: string, todayKey: string, selected: string | null, extra = '') {
  const dow = parseYmd(day).getDay()
  return ['cal-cell', extra, day === todayKey && 'today', day === selected && 'selected', dow === 0 && 'sun', dow === 6 && 'sat']
    .filter(Boolean)
    .join(' ')
}

// ───────── 주 보기 ─────────

/** 한 주 — 막대 + 날짜별 요약 줄 */
export function WeekView({
  days,
  byDay,
  todayKey,
  selected,
  onSelect,
}: {
  days: string[]
  byDay: Map<string, CalendarDay>
  todayKey: string
  selected: string | null
  onSelect: (day: string) => void
}) {
  const segments = useMemo(() => layoutWeek(days, byDay, prevWorkday(days[0]), nextWorkday(days[days.length - 1])), [days, byDay])
  // CI/CD 배포 기록 — 그날 머리에 «배포 n»
  const deploys = useQuery({ queryKey: ['deploys', days[0], days[days.length - 1]], queryFn: () => api.deploys(days[0], days[days.length - 1]) })
  // 시간을 넣은 할 일(회의 등) — 세션이 없어도 그 시각으로
  const timed = useQuery({ queryKey: ['timed-items', days[0], days[days.length - 1]], queryFn: () => api.timedItems(days[0], days[days.length - 1]) })
  const lanes = Math.max(3, ...segments.map((s) => s.lane + 1))
  return (
    <div className="cal wk" style={{ gridTemplateRows: `56px repeat(${lanes}, 30px) auto minmax(120px, auto)` }}>
      {days.map((day, i) => (
        <div
          key={`bg-${day}`}
          className={dayClass(day, todayKey, selected, 'wk-bg')}
          style={{ gridColumn: i + 1, gridRow: '1 / -1' }}
          onClick={() => onSelect(day)}
        />
      ))}
      {days.map((day, i) => {
        const d = byDay.get(day)
        const date = parseYmd(day)
        return (
          <div key={`h-${day}`} className={dayClass(day, todayKey, selected, 'wk-head')} style={{ gridColumn: i + 1, gridRow: 1 }}>
            <span className="wk-dow">{WEEKDAYS[i]}</span>
            <span className="daynum">{date.getDate()}</span>
            {d && d.activeSec > 0 && (
              <span className="day-total">
                {fmtShort(d.activeSec)} · {fmtUsd(d.costUsd)}
              </span>
            )}
          </div>
        )
      })}
      {segments.map((s) => (
        <SegmentBar key={`${s.taskKey}-${s.start}`} seg={s} row={s.lane + 2} />
      ))}
      {days.map((day, i) => {
        const list = (deploys.data ?? []).filter((e) => e.day === day)
        const meets = (timed.data ?? []).filter((t) => t.day === day)
        return list.length === 0 && meets.length === 0 ? null : (
          <div key={`d-${day}`} className="wk-deploys" style={{ gridColumn: i + 1, gridRow: lanes + 2 }}>
            {meets.map((t) => (
              <MeetingBar key={t.id} item={t} />
            ))}
            {groupByLabel(list).map(([label, evs]) => (
              <DeployBar key={label} label={label} events={evs} />
            ))}
          </div>
        )
      })}
      {days.map((day, i) => {
        const d = byDay.get(day)
        return (
          <div key={`s-${day}`} className="wk-summary" style={{ gridColumn: i + 1, gridRow: lanes + 3 }}>
            {d?.overview && <p>{d.overview}</p>}
            {d && (d.commits > 0 || d.hasSummary) && (
              <div className="cal-foot">
                {d.hasSummary && (
                  <span className="ai" title="AI 요약 있음">
                    <Icon name="sparkle" size={12} />
                  </span>
                )}
                {d.commits > 0 && (
                  <span style={{ display: 'inline-flex', gap: 3, alignItems: 'center' }}>
                    <Icon name="commit" size={12} /> {d.commits}
                  </span>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** 같은 날 같은 이름의 배포는 한 번으로 — 여러 번(back·front, 재배포) 해도 막대 하나 */
function groupByLabel(list: DeployEvent[]): [string, DeployEvent[]][] {
  const m = new Map<string, DeployEvent[]>()
  list.forEach((e) => m.set(e.label, [...(m.get(e.label) ?? []), e]))
  return [...m.entries()]
}

/** 시간을 넣은 할 일 막대 — «14:00 제목», 누르면 할 일 상세 */
function MeetingBar({ item }: { item: TimedItem }) {
  const hm = (t: string | null) => (t ? t.slice(11, 16) : '')
  return (
    <Link
      className="seg meeting-seg"
      style={{ '--cat': projectColor(item.category) } as CSSProperties}
      to={`/work/${item.id}`}
      onClick={(ev) => ev.stopPropagation()}
      title={`${item.title}\n${hm(item.startAt)}${item.endAt ? `~${hm(item.endAt)}` : ''}${item.category ? ` · ${item.category}` : ''}`}
    >
      <span className="seg-h">{hm(item.startAt)}</span>
      <span className="seg-title">{item.title}</span>
    </Link>
  )
}

/** 그날의 배포 막대 하나 — 하나라도 실패면 ✕, 자세한 건 툴팁·날짜 상세. 누르면 마지막 GitLab 잡 */
function DeployBar({ label, events }: { label: string; events: DeployEvent[] }) {
  const ok = events.every((e) => e.status === 'success')
  const last = events[events.length - 1]
  return (
    <a
      className={`seg deploy-seg${ok ? '' : ' fail'}`}
      href={last.webUrl ?? undefined}
      target="_blank"
      rel="noreferrer"
      onClick={(ev) => ev.stopPropagation()}
      title={[
        `${label} — ${events.length}번`,
        ...events.map(
          (e) =>
            `${e.finishedAt ? new Date(e.finishedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : ''} ${e.shortName} ${e.sha ?? ''} ${e.status === 'success' ? '✓' : '✕'}`,
        ),
      ].join('\n')}
    >
      <span className="seg-title">{label}</span>
      <span className="seg-h">{ok ? '✓' : '✕'}</span>
    </a>
  )
}

// ───────── 월 보기 (주 한 줄) ─────────

function MonthWeek({
  days,
  byDay,
  month,
  todayKey,
  selected,
  onSelect,
}: {
  days: string[]
  byDay: Map<string, CalendarDay>
  month: number
  todayKey: string
  selected: string | null
  onSelect: (day: string) => void
}) {
  const segments = useMemo(() => layoutWeek(days, byDay, prevWorkday(days[0]), nextWorkday(days[days.length - 1])), [days, byDay])
  const hidden = hiddenPerDay(segments, MONTH_LANES, days.length)
  const deploys = useQuery({ queryKey: ['deploys', days[0], days[days.length - 1]], queryFn: () => api.deploys(days[0], days[days.length - 1]) })
  const timed = useQuery({ queryKey: ['timed-items', days[0], days[days.length - 1]], queryFn: () => api.timedItems(days[0], days[days.length - 1]) })
  return (
    <div className="mrow" style={{ gridTemplateRows: `30px repeat(${MONTH_LANES}, 23px) minmax(26px, 1fr)` }}>
      {days.map((day, i) => (
        <div
          key={`bg-${day}`}
          className={dayClass(day, todayKey, selected, `m-bg${parseYmd(day).getMonth() !== month ? ' other' : ''}`)}
          style={{ gridColumn: i + 1, gridRow: '1 / -1' }}
          onClick={() => onSelect(day)}
          title={
            [byDay.get(day)?.costUsd ? `사용량 ${fmtUsd(byDay.get(day)?.costUsd)}` : '', byDay.get(day)?.overview ?? '']
              .filter(Boolean)
              .join('\n') || undefined
          }
        />
      ))}
      {days.map((day, i) => {
        const d = byDay.get(day)
        return (
          <div
            key={`h-${day}`}
            className={dayClass(day, todayKey, selected, `m-head${parseYmd(day).getMonth() !== month ? ' other' : ''}`)}
            style={{ gridColumn: i + 1, gridRow: 1 }}
          >
            <span className="daynum">{parseYmd(day).getDate()}</span>
            {d && d.activeSec > 0 && <span className="day-total">{fmtShort(d.activeSec)}</span>}
            {(() => {
              const list = (deploys.data ?? []).filter((e) => e.day === day)
              return list.length > 0 ? (
                <span className="cal-deploy" title={list.map((e) => `${e.label} ${e.shortName} ${e.sha ?? ''} ${e.status === 'success' ? '성공' : '실패'}`).join('\n')}>
                  배포{list.some((e) => e.status !== 'success') ? ' ✕' : ''}
                </span>
              ) : null
            })()}
            {(() => {
              const meets = (timed.data ?? []).filter((t) => t.day === day)
              return meets.length > 0 ? (
                <span className="cal-deploy cal-meet" style={{ '--cat': projectColor(meets[0].category) } as CSSProperties} title={meets.map((t) => `${t.startAt.slice(11, 16)} ${t.title}`).join('\n')}>
                  회의 {meets.length}
                </span>
              ) : null
            })()}
          </div>
        )
      })}
      {segments
        .filter((s) => s.lane < MONTH_LANES)
        .map((s) => (
          <SegmentBar key={`${s.taskKey}-${s.start}`} seg={s} row={s.lane + 2} compact />
        ))}
      {days.map((day, i) => {
        const d = byDay.get(day)
        if (!hidden[i] && !d?.commits && !d?.hasSummary) return null
        return (
          <div key={`f-${day}`} className="m-foot" style={{ gridColumn: i + 1, gridRow: MONTH_LANES + 2 }}>
            {hidden[i] > 0 && <span>+{hidden[i]}개 더</span>}
            {d?.hasSummary && (
              <span className="ai" title="AI 요약 있음">
                <Icon name="sparkle" size={12} />
              </span>
            )}
            {!!d?.commits && (
              <span style={{ display: 'inline-flex', gap: 3, alignItems: 'center' }}>
                <Icon name="commit" size={12} /> {d.commits}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** 한 달 격자 — 월요일 시작 평일 5칸 */
export function MonthGrid({
  anchor,
  byDay,
  todayKey,
  selected,
  onSelect,
}: {
  anchor: Date
  byDay: Map<string, CalendarDay>
  todayKey: string
  selected: string | null
  onSelect: (day: string) => void
}) {
  return (
    <div className="cal">
      <div className="cal-head">
        {WEEKDAYS.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>
      {monthWeeks(anchor).map((days) => (
        <MonthWeek
          key={days[0]}
          days={days}
          byDay={byDay}
          month={anchor.getMonth()}
          todayKey={todayKey}
          selected={selected}
          onSelect={onSelect}
        />
      ))}
    </div>
  )
}
