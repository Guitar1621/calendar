import { Lock } from 'lucide-react';
import { DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { getHolidaysForDate } from '../data/thaiHolidays';
import {
  CalendarEvent,
  CATEGORY_META,
  ThaiHoliday,
} from '../types/calendar';
import {
  getTodayStr,
  getWeekDates,
  isDateInRange,
  minutesToTime,
  THAI_SHORT_DAYS,
  timeToMinutes,
  toDateStr,
} from '../utils/dateUtils';

interface TimeGridViewProps {
  mode: 'week' | 'day';
  currentDate: Date;
  weekStartsOn: 0 | 1;
  showHolidays: boolean;
  isBoardLocked: boolean;
  readOnly?: boolean;
  events: CalendarEvent[];
  onCreateAtSlot: (dateStr: string, startTime: string, endTime: string) => void;
  onSelectEvent: (event: CalendarEvent) => void;
  onMoveEvent: (eventId: string, targetDateStr: string, targetStartTime?: string) => void;
  onSelectHoliday: (holiday: ThaiHoliday) => void;
}

const HOUR_HEIGHT = 56; // px per hour
const HOURS = Array.from({ length: 24 }, (_, i) => i);

interface PositionedEvent {
  event: CalendarEvent;
  top: number;
  height: number;
  col: number;
  totalCols: number;
}

function layoutDayEvents(dayEvents: CalendarEvent[]): PositionedEvent[] {
  if (dayEvents.length === 0) return [];

  const items = dayEvents
    .map((ev) => {
      const startMin = timeToMinutes(ev.startTime);
      const rawEndMin = timeToMinutes(ev.endTime);
      const endMin = Math.max(startMin + 30, rawEndMin);
      return { ev, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const clusters: typeof items[] = [];
  let currentCluster: typeof items = [];
  let clusterEnd = -1;

  for (const item of items) {
    if (currentCluster.length === 0 || item.startMin < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = item.endMin;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: PositionedEvent[] = [];

  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const assignments: { item: (typeof items)[number]; col: number }[] = [];

    for (const item of cluster) {
      let placedCol = colEnds.findIndex((end) => end <= item.startMin);
      if (placedCol === -1) {
        placedCol = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[placedCol] = item.endMin;
      }
      assignments.push({ item, col: placedCol });
    }

    const totalCols = Math.max(1, colEnds.length);
    for (const { item, col } of assignments) {
      const top = (item.startMin / 60) * HOUR_HEIGHT;
      const height = Math.max(24, ((item.endMin - item.startMin) / 60) * HOUR_HEIGHT);
      positioned.push({
        event: item.ev,
        top,
        height,
        col,
        totalCols,
      });
    }
  }

  return positioned;
}

export function TimeGridView({
  mode,
  currentDate,
  weekStartsOn,
  showHolidays,
  isBoardLocked,
  readOnly = false,
  events,
  onCreateAtSlot,
  onSelectEvent,
  onMoveEvent,
  onSelectHoliday,
}: TimeGridViewProps) {
  const effectiveLocked = readOnly || isBoardLocked;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [draggedEventId, setDraggedEventId] = useState<string | null>(null);
  const [dragTargetSlot, setDragTargetSlot] = useState<{
    dateStr: string;
    hour: number | null;
  } | null>(null);

  const [nowMinutes, setNowMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 7.5 * HOUR_HEIGHT;
    }
  }, [mode]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const days = useMemo(() => {
    if (mode === 'day') return [currentDate];
    return getWeekDates(currentDate, weekStartsOn);
  }, [mode, currentDate, weekStartsOn]);

  const todayStr = getTodayStr();
  const nowTop = (nowMinutes / 60) * HOUR_HEIGHT;

  const handleDragStart = (e: DragEvent<HTMLButtonElement>, ev: CalendarEvent) => {
    if (effectiveLocked || ev.isLocked) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    setDraggedEventId(ev.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', ev.id);
  };

  const handleDragEnd = () => {
    setDraggedEventId(null);
    setDragTargetSlot(null);
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-950 overflow-hidden">
      <div className="flex-1 min-h-0 overflow-x-auto flex flex-col">
        <div
          className={`flex-1 min-h-0 flex flex-col ${
            mode === 'week' ? 'min-w-[600px] md:min-w-0' : ''
          }`}
        >
          {/* Sticky Day Header + All-Day Strip */}
          <div className="border-b border-slate-200 dark:border-slate-800 shrink-0">
            <div className="flex">
              <div className="w-12 sm:w-16 shrink-0 border-r border-slate-200 dark:border-slate-800" />
              <div
                className={`flex-1 grid ${
                  mode === 'week' ? 'grid-cols-7' : 'grid-cols-1'
                }`}
              >
            {days.map((d) => {
              const dateStr = toDateStr(d);
              const isToday = dateStr === todayStr;
              const isSunday = d.getDay() === 0;
              const isPublicHoliday =
                showHolidays &&
                getHolidaysForDate(dateStr).some((h) => h.kind !== 'special');
              const isRedDay = isSunday || isPublicHoliday;
              return (
                <div
                  key={dateStr}
                  className="py-2.5 px-2 text-center border-r last:border-r-0 border-slate-200 dark:border-slate-800"
                >
                  <div
                    className={`text-[11px] font-medium ${
                      isRedDay
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {THAI_SHORT_DAYS[d.getDay()]}
                  </div>
                  <div
                    className={`mt-1 w-8 h-8 mx-auto flex items-center justify-center rounded-md text-sm tabular-nums font-semibold ${
                      isToday
                        ? 'bg-blue-600 text-white'
                        : isRedDay
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {d.getDate()}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* All-Day / Holiday Row (Droppable) */}
        <div className="flex border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
          <div className="w-12 sm:w-16 shrink-0 px-1 sm:px-2 py-2 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 text-right border-r border-slate-200 dark:border-slate-800">
            ตลอดวัน
          </div>
          <div
            className={`flex-1 grid ${
              mode === 'week' ? 'grid-cols-7' : 'grid-cols-1'
            }`}
          >
            {days.map((d) => {
              const dateStr = toDateStr(d);
              const dayHolidays = showHolidays ? getHolidaysForDate(dateStr) : [];
              const allDayEvents = events.filter(
                (ev) => ev.allDay && isDateInRange(dateStr, ev.startDate, ev.endDate)
              );
              const isAllDayDropTarget =
                dragTargetSlot?.dateStr === dateStr && dragTargetSlot.hour === null;

              return (
                <div
                  key={dateStr}
                  onDragOver={(e) => {
                    if (effectiveLocked || !draggedEventId) return;
                    e.preventDefault();
                    setDragTargetSlot({ dateStr, hour: null });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (effectiveLocked) {
                      handleDragEnd();
                      return;
                    }
                    const id = draggedEventId || e.dataTransfer.getData('text/plain');
                    handleDragEnd();
                    if (id) onMoveEvent(id, dateStr);
                  }}
                  className={`p-1 space-y-1 min-h-[34px] border-r last:border-r-0 border-slate-200 dark:border-slate-800 transition-colors ${
                    isAllDayDropTarget
                      ? 'bg-blue-100/70 dark:bg-blue-950/60 ring-2 ring-inset ring-blue-600'
                      : ''
                  }`}
                >
                  {dayHolidays.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onSelectHoliday(h)}
                      className={`w-full text-left px-1.5 py-0.5 rounded text-[11px] font-medium truncate border ${
                        h.kind === 'special'
                          ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/70'
                          : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800/70'
                      }`}
                    >
                      {h.title}
                    </button>
                  ))}
                  {allDayEvents.map((ev) => {
                    const meta = CATEGORY_META[ev.category];
                    const canDrag = !effectiveLocked && !ev.isLocked;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        draggable={canDrag}
                        onDragStart={(e) => handleDragStart(e, ev)}
                        onDragEnd={handleDragEnd}
                        onClick={() => onSelectEvent(ev)}
                        className={`group/ev relative w-full text-left px-1.5 py-0.5 rounded text-[11px] font-medium border flex items-center gap-1 ${
                          canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                        } ${meta.bgClass} ${meta.textClass} ${meta.borderClass} ${
                          draggedEventId === ev.id ? 'opacity-40' : ''
                        }`}
                      >
                        <span className="truncate">{ev.title}</span>
                        {ev.isLocked && (
                          <span
                            aria-label="ล็อกอยู่"
                            className="pointer-events-none opacity-0 group-hover/ev:opacity-100 group-focus-visible/ev:opacity-100 transition-opacity absolute right-1 top-1/2 -translate-y-1/2 w-4 h-4 rounded flex items-center justify-center bg-black/65 text-white"
                          >
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scrollable 24-Hour Grid */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="flex relative" style={{ height: `${24 * HOUR_HEIGHT}px` }}>
          {/* Hour Labels Column */}
          <div className="w-12 sm:w-16 shrink-0 border-r border-slate-200 dark:border-slate-800 relative select-none">
            {HOURS.map((hour) => (
              <div
                key={hour}
                className="relative"
                style={{ height: `${HOUR_HEIGHT}px` }}
              >
                {hour > 0 && (
                  <span className="absolute -top-2.5 right-1.5 sm:right-2 font-mono-tabular text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500">
                    {String(hour).padStart(2, '0')}:00
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Day Columns */}
          <div
            className={`flex-1 grid relative ${
              mode === 'week' ? 'grid-cols-7' : 'grid-cols-1'
            }`}
          >
            {days.map((d) => {
              const dateStr = toDateStr(d);
              const isToday = dateStr === todayStr;
              const timedEvents = events.filter(
                (ev) => !ev.allDay && isDateInRange(dateStr, ev.startDate, ev.endDate)
              );
              const laidOut = layoutDayEvents(timedEvents);

              return (
                <div
                  key={dateStr}
                  className="relative border-r last:border-r-0 border-slate-200 dark:border-slate-800"
                >
                  {/* Hour Clickable & Droppable Slots */}
                  {HOURS.map((hour) => {
                    const isSlotTarget =
                      dragTargetSlot?.dateStr === dateStr &&
                      dragTargetSlot.hour === hour;
                    return (
                      <button
                        key={hour}
                        type="button"
                        aria-label={`สร้างกิจกรรมวันที่ ${dateStr} เวลา ${String(hour).padStart(2, '0')}:00`}
                        onDragOver={(e) => {
                          if (effectiveLocked || !draggedEventId) return;
                          e.preventDefault();
                          setDragTargetSlot({ dateStr, hour });
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (effectiveLocked) {
                            handleDragEnd();
                            return;
                          }
                          const id = draggedEventId || e.dataTransfer.getData('text/plain');
                          handleDragEnd();
                          if (id) {
                            onMoveEvent(id, dateStr, minutesToTime(hour * 60));
                          }
                        }}
                        onClick={() => {
                          if (readOnly) return;
                          const start = minutesToTime(hour * 60);
                          const end = minutesToTime(Math.min(23 * 60 + 59, (hour + 1) * 60));
                          onCreateAtSlot(dateStr, start, end);
                        }}
                        className={`w-full block border-b border-slate-100 dark:border-slate-800/70 transition-colors text-left ${
                          readOnly
                            ? 'cursor-default'
                            : isSlotTarget
                              ? 'bg-blue-100/80 dark:bg-blue-950/60 ring-1 ring-inset ring-blue-600'
                              : 'hover:bg-blue-50/40 dark:hover:bg-blue-950/20'
                        }`}
                        style={{ height: `${HOUR_HEIGHT}px` }}
                      />
                    );
                  })}

                  {/* Current Time Line */}
                  {isToday && (
                    <div
                      aria-hidden="true"
                      className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                      style={{ top: `${nowTop}px` }}
                    >
                      <span className="w-2 h-2 -ml-1 rounded-full bg-rose-600 dark:bg-rose-500" />
                      <div className="flex-1 h-[1.5px] bg-rose-600 dark:bg-rose-500" />
                    </div>
                  )}

                  {/* Positioned Events */}
                  {laidOut.map(({ event: ev, top, height, col, totalCols }) => {
                    const meta = CATEGORY_META[ev.category];
                    const canDrag = !effectiveLocked && !ev.isLocked;
                    const widthPct = 100 / totalCols;
                    const leftPct = col * widthPct;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        draggable={canDrag}
                        onDragStart={(e) => handleDragStart(e, ev)}
                        onDragEnd={handleDragEnd}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectEvent(ev);
                        }}
                        style={{
                          top: `${top}px`,
                          height: `${height}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                        }}
                        className={`group/ev absolute z-10 rounded-md px-2 py-1 text-left border overflow-hidden transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-blue-600 ${
                          canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                        } ${meta.bgClass} ${meta.textClass} ${meta.borderClass} ${
                          draggedEventId === ev.id ? 'opacity-40' : ''
                        }`}
                      >
                        {ev.isLocked && (
                          <span
                            aria-label="ล็อกอยู่"
                            className="pointer-events-none opacity-0 group-hover/ev:opacity-100 group-focus-visible/ev:opacity-100 transition-opacity absolute right-1 top-1 w-4 h-4 rounded flex items-center justify-center bg-black/65 text-white"
                          >
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        )}
                        <div className="flex items-start gap-1.5 h-full">
                          {ev.images && ev.images.length > 0 && height >= 52 && (
                            <img
                              src={ev.images[0]}
                              alt={ev.title}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded object-cover shrink-0 border border-black/10 dark:border-white/10"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold truncate leading-tight">
                              {ev.title}
                            </div>
                            {height >= 36 && (
                              <div className="font-mono-tabular text-[11px] opacity-80 truncate mt-0.5">
                                {ev.startTime}–{ev.endTime}
                                {ev.location ? ` · ${ev.location}` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
        </div>
      </div>
    </div>
  );
}
