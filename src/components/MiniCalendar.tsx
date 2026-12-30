import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getHolidaysForDate } from '../data/thaiHolidays';
import {
  addMonths,
  formatMonthYear,
  getMonthGridDates,
  getOrderedDayHeaders,
  getTodayStr,
  toDateStr,
} from '../utils/dateUtils';

interface MiniCalendarProps {
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  weekStartsOn: 0 | 1;
  useBuddhistEra: boolean;
  eventDateSet: Set<string>;
  showHolidays?: boolean;
}

export function MiniCalendar({
  selectedDate,
  onSelectDate,
  weekStartsOn,
  useBuddhistEra,
  eventDateSet,
  showHolidays = true,
}: MiniCalendarProps) {
  const [cursorMonth, setCursorMonth] = useState<Date>(() => {
    const [y, m] = selectedDate.split('-').map(Number);
    return new Date(y, (m || 1) - 1, 1);
  });

  useEffect(() => {
    const [y, m] = selectedDate.split('-').map(Number);
    setCursorMonth(new Date(y, (m || 1) - 1, 1));
  }, [selectedDate]);

  const todayStr = getTodayStr();
  const headers = getOrderedDayHeaders(weekStartsOn);
  const gridDates = getMonthGridDates(
    cursorMonth.getFullYear(),
    cursorMonth.getMonth(),
    weekStartsOn
  );

  return (
    <div className="select-none">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {formatMonthYear(cursorMonth, useBuddhistEra)}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCursorMonth((prev) => addMonths(prev, -1))}
            aria-label="เดือนก่อนหน้า"
            className="w-7 h-7 flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursorMonth((prev) => addMonths(prev, 1))}
            aria-label="เดือนถัดไป"
            className="w-7 h-7 flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-y-1 text-center">
        {headers.map((h) => (
          <div
            key={h.index}
            className={`text-[11px] font-medium py-1 ${
              h.index === 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {h.label}
          </div>
        ))}

        {gridDates.map((d) => {
          const dateStr = toDateStr(d);
          const inCurrentMonth = d.getMonth() === cursorMonth.getMonth();
          const isToday = dateStr === todayStr;
          const isSelected = dateStr === selectedDate;
          const hasEvent = eventDateSet.has(dateStr);
          const isSunday = d.getDay() === 0;
          const isPublicHoliday =
            showHolidays &&
            getHolidaysForDate(dateStr).some((h) => h.kind !== 'special');
          const isRedDay = isSunday || isPublicHoliday;

          return (
            <button
              key={dateStr}
              type="button"
              onClick={() => onSelectDate(dateStr)}
              className={`relative h-8 w-8 mx-auto flex flex-col items-center justify-center rounded-md text-xs tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 ${
                isToday
                  ? 'bg-blue-600 text-white font-semibold'
                  : isSelected
                    ? `bg-slate-200 dark:bg-slate-800 font-semibold ${
                        isRedDay
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`
                    : inCurrentMonth
                      ? `${
                          isRedDay
                            ? 'text-rose-600 dark:text-rose-400 font-medium'
                            : 'text-slate-700 dark:text-slate-200'
                        } hover:bg-slate-100 dark:hover:bg-slate-800/70`
                      : 'text-slate-400 dark:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800/40'
              }`}
            >
              <span>{d.getDate()}</span>
              {hasEvent && !isToday && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0.5 w-1 h-1 rounded-full bg-blue-600 dark:bg-blue-400"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
