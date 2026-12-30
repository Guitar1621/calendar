import {
  Calendar,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import {
  CalendarCategory,
  CalendarEvent,
  CATEGORY_META,
  CELL_COLOR_META,
  CellColor,
} from '../types/calendar';
import { minutesToTime, timeToMinutes } from '../utils/dateUtils';
import {
  importEventFromLink,
  ImportedEventPreview,
} from '../utils/eventLinkImport';

interface ImportLinkModalProps {
  isOpen: boolean;
  initialDate: string;
  onClose: () => void;
  onSave: (
    data: Omit<CalendarEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

export function ImportLinkModal({
  isOpen,
  initialDate,
  onClose,
  onSave,
}: ImportLinkModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [preview, setPreview] = useState<ImportedEventPreview | null>(null);

  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(initialDate);
  const [endDate, setEndDate] = useState(initialDate);
  const [allDay, setAllDay] = useState(true);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [cellColor, setCellColor] = useState<CellColor>('cyan');
  const [category, setCategory] = useState<CalendarCategory>('personal');
  const [images, setImages] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setUrlInput('');
    setIsFetching(false);
    setFetchError('');
    setPreview(null);
    setTitle('');
    setStartDate(initialDate);
    setEndDate(initialDate);
    setAllDay(true);
    setStartTime('09:00');
    setEndTime('10:00');
    setCellColor('cyan');
    setCategory('personal');
    setImages([]);
    setDescription('');
    setIsSaving(false);
  }, [isOpen, initialDate]);

  if (!isOpen) return null;

  const runFetch = async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    setIsFetching(true);
    setFetchError('');
    try {
      const result = await importEventFromLink(trimmed);
      setPreview(result);
      setTitle(result.title);
      setDescription(result.description);
      setImages(result.images);
      if (result.startDate) {
        setStartDate(result.startDate);
        setEndDate(
          result.endDate && result.endDate >= result.startDate
            ? result.endDate
            : result.startDate
        );
      }
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : 'ไม่สามารถดึงข้อมูลจากลิงก์ Event นี้ได้'
      );
    } finally {
      setIsFetching(false);
    }
  };

  const handleFetchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await runFetch(urlInput);
  };

  const handleSaveEvent = async () => {
    if (!preview || isSaving) return;
    const finalTitle = title.trim() || preview.title || 'กิจกรรมจากลิงก์';
    const finalStart = startDate || initialDate;
    const finalEnd = endDate && endDate >= finalStart ? endDate : finalStart;

    if (!allDay && finalStart === finalEnd && endTime <= startTime) {
      setFetchError('เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มต้น');
      return;
    }

    setIsSaving(true);
    setFetchError('');
    try {
      await onSave({
        title: finalTitle.slice(0, 160),
        description: description.trim().slice(0, 2000),
        location: preview.location.slice(0, 300),
        links: [preview.sourceUrl],
        category,
        cellColor,
        images,
        startDate: finalStart,
        endDate: finalEnd,
        allDay,
        startTime,
        endTime,
        reminderMinutes: 10,
        isLocked: false,
      });
      onClose();
    } catch {
      setFetchError('ไม่สามารถบันทึกลงปฏิทินได้ กรุณาลองใหม่');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden pb-safe sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              วางลิงก์ Event ลงปฏิทิน
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 max-h-[84dvh] sm:max-h-[82vh] overflow-y-auto">
          <form onSubmit={handleFetchSubmit} className="space-y-2">
            <label
              htmlFor="import-event-url"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              ลิงก์กิจกรรม / อีเวนต์ (ระบบจะดึงชื่อและรูปภาพกิจกรรมให้อัตโนมัติ)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="import-event-url"
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text')?.trim();
                  if (pasted && /^https?:\/\//i.test(pasted)) {
                    setUrlInput(pasted);
                    void runFetch(pasted);
                  }
                }}
                placeholder="วางลิงก์ https://... (HoYoLAB, YouTube, เว็บกิจกรรม, รูปภาพ)"
                autoFocus
                className="flex-1 px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={isFetching || !urlInput.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isFetching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>กำลังดึง...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>ดึงข้อมูล</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {fetchError && (
            <div className="px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg">
              {fetchError}
            </div>
          )}

          {preview && (
            <div className="space-y-4 pt-1 border-t border-slate-100 dark:border-slate-800">
              {/* Extracted Image Preview */}
              {images.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      รูปกิจกรรมที่ดึงได้ ({images.length} รูป · บีบอัดแล้ว)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {images.map((src, idx) => (
                      <div
                        key={idx}
                        className="group relative aspect-video rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950"
                      >
                        <img
                          src={src}
                          alt={`รูปกิจกรรม ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setImages((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="ลบรูปนี้"
                          className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity absolute top-1.5 right-1.5 w-7 h-7 sm:w-6 sm:h-6 flex items-center justify-center rounded-md bg-black/70 text-white hover:bg-rose-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  ไม่พบรูปภาพจากหน้าเว็บนี้ (ยังสามารถบันทึกชื่อพร้อมลิงก์ลงปฏิทินได้)
                </p>
              )}

              {/* Title */}
              <div>
                <label
                  htmlFor="import-event-title"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  ชื่อรายการบนปฏิทิน
                </label>
                <input
                  id="import-event-title"
                  type="text"
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {/* Date Range */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="import-start-date"
                    className="flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>วันที่เริ่ม</span>
                  </label>
                  <input
                    id="import-start-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStartDate(next);
                      if (endDate < next) setEndDate(next);
                    }}
                    className="w-full px-3 py-1.5 text-sm font-mono-tabular bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="import-end-date"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    วันที่สิ้นสุด
                  </label>
                  <input
                    id="import-end-date"
                    type="date"
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono-tabular bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {/* Time Range */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allDay}
                      onChange={(e) => setAllDay(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>กิจกรรมตลอดวัน</span>
                  </label>
                  {allDay && (
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      แก้เวลาเพื่อกำหนดเวลาเริ่ม–สิ้นสุด
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="import-start-time"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      เวลาเริ่ม
                    </label>
                    <input
                      id="import-start-time"
                      type="time"
                      value={startTime}
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        if (!nextStart) return;
                        setAllDay(false);
                        setStartTime(nextStart);
                        if (startDate === endDate && endTime <= nextStart) {
                          const bumped = Math.min(
                            23 * 60 + 59,
                            timeToMinutes(nextStart) + 60
                          );
                          setEndTime(minutesToTime(bumped));
                        }
                      }}
                      className={`w-full px-3 py-1.5 text-sm font-mono-tabular border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                        allDay
                          ? 'bg-slate-50 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                          : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700'
                      }`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="import-end-time"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                    >
                      เวลาสิ้นสุด
                    </label>
                    <input
                      id="import-end-time"
                      type="time"
                      value={endTime}
                      onChange={(e) => {
                        const nextEnd = e.target.value;
                        if (!nextEnd) return;
                        setAllDay(false);
                        setEndTime(nextEnd);
                      }}
                      className={`w-full px-3 py-1.5 text-sm font-mono-tabular border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                        allDay
                          ? 'bg-slate-50 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                          : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Color Swatches & Category */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5">
                    {Object.values(CELL_COLOR_META).map((c) => {
                      const label = c.tag ? `${c.label} · ${c.tag}` : c.label;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setCellColor(c.id)}
                          title={label}
                          aria-label={label}
                          className={`w-6 h-6 rounded-md border transition-transform ${
                            c.swatchClass
                          } ${
                            cellColor === c.id
                              ? 'ring-2 ring-blue-600 scale-110'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                  </div>
                  {CELL_COLOR_META[cellColor]?.tag && (
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      แท็ก: {CELL_COLOR_META[cellColor].tag}
                    </p>
                  )}
                </div>

                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CalendarCategory)}
                  aria-label="หมวดหมู่"
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {Object.values(CATEGORY_META).map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <a
                href={preview.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline truncate max-w-full"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{preview.sourceUrl}</span>
              </a>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleSaveEvent}
                  disabled={isSaving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60"
                >
                  {isSaving ? 'กำลังบันทึก...' : 'เพิ่มเข้าปฏิทิน'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
