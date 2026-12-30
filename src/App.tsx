import {
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Link2,
  ListTodo,
  Lock,
  Menu,
  PanelLeftOpen,
  Plus,
  Search,
  Share2,
  Undo2,
  Unlock,
  UploadCloud,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AgendaView } from './components/AgendaView';
import { AppBrandIcon } from './components/AppBrandIcon';
import { EventDetailPopup } from './components/EventDetailPopup';
import { EventModal } from './components/EventModal';
import { ImportLinkModal } from './components/ImportLinkModal';
import { MonthView } from './components/MonthView';
import { ShareLinkModal } from './components/ShareLinkModal';
import { Sidebar } from './components/Sidebar';
import { TimeGridView } from './components/TimeGridView';
import {
  copyEventsToTargetDateInFirestore,
  createSharedEventInFirestore,
  DEFAULT_PREFERENCES,
  deleteSharedEventInFirestore,
  ensureSharedCalendarInitialized,
  getRetentionCutoffDateStr,
  getStorageStats,
  isEventExpired,
  loadLegacyUnsyncedLocalEvents,
  loadLocalPreferences,
  markLegacyLocalEventsMigrated,
  purgeExpiredSharedEventsFromFirestore,
  saveLocalPreferences,
  saveSharedPreferencesToFirestore,
  seedSampleEventsToSharedFirestore,
  subscribeSharedEvents,
  subscribeSharedPreferences,
  syncLocalEventsToSharedFirestore,
  updateSharedEventInFirestore,
} from './services/calendarStorage';
import {
  CalendarCategory,
  CalendarEvent,
  CalendarViewMode,
  CELL_COLOR_META,
  CellColor,
  ThaiHoliday,
  UserPreferences,
} from './types/calendar';
import {
  addDays,
  addMonths,
  diffDaysStr,
  formatMonthYear,
  formatThaiDateFull,
  formatThaiDateShort,
  getTodayStr,
  getWeekDates,
  isDateInRange,
  minutesToTime,
  parseDateStr,
  shiftDateStr,
  timeToMinutes,
  toDateStr,
} from './utils/dateUtils';

const VIEW_TABS: {
  id: CalendarViewMode;
  label: string;
  icon: typeof CalendarDays;
}[] = [
  { id: 'month', label: 'เดือน', icon: CalendarDays },
  { id: 'week', label: 'สัปดาห์', icon: Columns3 },
  { id: 'day', label: 'วัน', icon: Calendar },
  { id: 'agenda', label: 'กำหนดการ', icon: ListTodo },
];

interface UndoMoveState {
  eventId: string;
  prevStartDate: string;
  prevEndDate: string;
  prevStartTime: string;
  prevEndTime: string;
}

export default function App() {
  const isReadOnly = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('mode') === 'view' ||
      params.get('readonly') === '1' ||
      params.get('view') === '1' ||
      window.location.hash === '#view'
    );
  }, []);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayStr());

  const [cloudEvents, setCloudEvents] = useState<CalendarEvent[]>([]);
  const [cloudLoading, setCloudLoading] = useState(true);

  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    loadLocalPreferences()
  );
  const [remotePrefsExist, setRemotePrefsExist] = useState(false);

  const [visibleCategories, setVisibleCategories] = useState<
    Record<CalendarCategory, boolean>
  >({
    work: true,
    personal: true,
    family: true,
    health: true,
    gaming: true,
  });

  const [visibleColorTags, setVisibleColorTags] = useState<
    Record<CellColor, boolean>
  >({
    default: true,
    cyan: true,
    midnight: true,
    amber: true,
    rose: true,
    emerald: true,
    violet: true,
    silver: true,
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wanwela_sidebar_collapsed_v1') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        'wanwela_sidebar_collapsed_v1',
        sidebarCollapsed ? '1' : '0'
      );
    } catch {
      // Ignore storage errors
    }
  }, [sidebarCollapsed]);

  // Create / Edit / Import / Share Modals state
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [selectedHoliday, setSelectedHoliday] = useState<ThaiHoliday | null>(null);
  const [modalInitialDate, setModalInitialDate] = useState<string>(() => getTodayStr());
  const [modalInitialStartTime, setModalInitialStartTime] = useState('09:00');
  const [modalInitialEndTime, setModalInitialEndTime] = useState('10:00');

  // Detail Popup state
  const [popupState, setPopupState] = useState<{
    isOpen: boolean;
    dateStr: string;
    initialIndex: number;
    initialOpenCopy?: boolean;
  }>({
    isOpen: false,
    dateStr: getTodayStr(),
    initialIndex: 0,
    initialOpenCopy: false,
  });

  const [notice, setNotice] = useState<string | null>(null);
  const [undoMove, setUndoMove] = useState<UndoMoveState | null>(null);
  const [isSeedingSamples, setIsSeedingSamples] = useState(false);
  const [isPurgingExpired, setIsPurgingExpired] = useState(false);
  const hasAutoPurgedCloudRef = useRef(false);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [preferences.theme]);

  // Connect directly to Central Shared Cloud Workspace (no login required)
  useEffect(() => {
    let active = true;
    const initialPrefs = loadLocalPreferences();

    if (!isReadOnly) {
      ensureSharedCalendarInitialized(initialPrefs)
        .then(() => {
          if (active) setRemotePrefsExist(true);
        })
        .catch(() => {
          if (active) {
            setNotice(
              'ไม่สามารถสร้างตารางข้อมูลเริ่มต้นบน Firebase Cloud ได้ กรุณาตรวจสอบการเชื่อมต่อ'
            );
          }
        });
    }

    const unsubEvents = subscribeSharedEvents(
      (items) => {
        if (!active) return;
        setCloudEvents(items);
        setCloudLoading(false);
      },
      () => {
        if (!active) return;
        setCloudLoading(false);
        setNotice(
          'ไม่สามารถเชื่อมต่อฐานข้อมูล Firebase Cloud ได้ชั่วคราว กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง'
        );
      }
    );

    const unsubPrefs = subscribeSharedPreferences((remotePrefs) => {
      if (!active) return;
      if (!remotePrefs) {
        setRemotePrefsExist(false);
        return;
      }
      setRemotePrefsExist(true);
      setPreferences((prev) => {
        const merged: UserPreferences = {
          ...prev,
          ...remotePrefs,
          theme: prev.theme,
        };
        if (!isReadOnly) {
          saveLocalPreferences(merged);
        }
        return merged;
      });
    });

    // Migrate any custom local events created before central cloud mode once
    if (!isReadOnly) {
      const legacyLocal = loadLegacyUnsyncedLocalEvents();
      if (legacyLocal.length > 0) {
        syncLocalEventsToSharedFirestore(legacyLocal)
          .then((count) => {
            markLegacyLocalEventsMigrated();
            if (active && count > 0) {
              setNotice(`ย้ายกิจกรรมเดิมในเครื่องจำนวน ${count} รายการขึ้นระบบคลาวด์กลางแล้ว`);
            }
          })
          .catch(() => {
            // Retry on next load if offline
          });
      }
    }

    return () => {
      active = false;
      unsubEvents();
      unsubPrefs();
    };
  }, [isReadOnly]);

  // Automatic 1-year retention purge for Firestore (runs once per session)
  useEffect(() => {
    if (isReadOnly || cloudLoading || hasAutoPurgedCloudRef.current) return;
    hasAutoPurgedCloudRef.current = true;

    const cutoff = getRetentionCutoffDateStr();
    const expiredIds = cloudEvents
      .filter((ev) => isEventExpired(ev, cutoff))
      .map((ev) => ev.id);

    if (expiredIds.length > 0) {
      purgeExpiredSharedEventsFromFirestore(expiredIds)
        .then((purged) => {
          if (purged > 0) {
            setUndoMove(null);
            setNotice(`ล้างข้อมูลคลาวด์ที่เก่าเกิน 1 ปีอัตโนมัติจำนวน ${purged} รายการ`);
          }
        })
        .catch(() => {
          // Handled inside storage helper
        });
    }
  }, [isReadOnly, cloudLoading, cloudEvents]);

  const storageStats = useMemo(() => getStorageStats(cloudEvents), [cloudEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cloudEvents.filter((ev) => {
      if (!visibleCategories[ev.category]) return false;
      const colorId = ev.cellColor || 'default';
      if (visibleColorTags[colorId] === false) return false;
      if (!q) return true;
      const tag = CELL_COLOR_META[colorId]?.tag?.toLowerCase() || '';
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q) ||
        tag.includes(q) ||
        (ev.links || []).some((lnk) => lnk.toLowerCase().includes(q))
      );
    });
  }, [cloudEvents, visibleCategories, visibleColorTags, searchQuery]);

  const popupDayEvents = useMemo(() => {
    if (!popupState.isOpen) return [];
    return filteredEvents
      .filter((ev) => isDateInRange(popupState.dateStr, ev.startDate, ev.endDate))
      .sort((a, b) => {
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
        return a.startTime.localeCompare(b.startTime);
      });
  }, [popupState.isOpen, popupState.dateStr, filteredEvents]);

  const eventDateSet = useMemo(() => {
    const set = new Set<string>();
    for (const ev of filteredEvents) {
      if (ev.startDate) set.add(ev.startDate);
    }
    return set;
  }, [filteredEvents]);

  const handleUpdatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const onlyLocalTheme =
        Object.keys(patch).length === 1 && patch.theme !== undefined;

      if (isReadOnly) {
        if (onlyLocalTheme || patch.theme !== undefined || patch.useBuddhistEra !== undefined || patch.weekStartsOn !== undefined || patch.showHolidays !== undefined) {
          setPreferences((prev) => {
            const safePatch: Partial<UserPreferences> = {};
            if (patch.theme !== undefined) safePatch.theme = patch.theme;
            if (patch.useBuddhistEra !== undefined)
              safePatch.useBuddhistEra = patch.useBuddhistEra;
            if (patch.weekStartsOn !== undefined)
              safePatch.weekStartsOn = patch.weekStartsOn;
            if (patch.showHolidays !== undefined)
              safePatch.showHolidays = patch.showHolidays;
            const next: UserPreferences = {
              ...DEFAULT_PREFERENCES,
              ...prev,
              ...safePatch,
            };
            if (onlyLocalTheme) {
              saveLocalPreferences({ ...loadLocalPreferences(), theme: next.theme });
            }
            return next;
          });
        }
        return;
      }

      setPreferences((prev) => {
        const next: UserPreferences = { ...DEFAULT_PREFERENCES, ...prev, ...patch };
        saveLocalPreferences(next);
        if (!onlyLocalTheme) {
          saveSharedPreferencesToFirestore(next, remotePrefsExist)
            .then(() => setRemotePrefsExist(true))
            .catch(() => {
              setNotice('ไม่สามารถบันทึกการตั้งค่าลงคลาวด์กลางได้ กรุณาลองใหม่');
            });
        }
        return next;
      });
    },
    [isReadOnly, remotePrefsExist]
  );

  const handleManualPurgeExpired = async () => {
    if (isReadOnly) return;
    const cutoff = getRetentionCutoffDateStr();
    const expired = cloudEvents.filter((ev) => isEventExpired(ev, cutoff));
    setUndoMove(null);
    if (expired.length === 0) {
      setNotice('ไม่มีกิจกรรมที่เก่าเกิน 1 ปี ทุกข้อมูลอยู่ในช่วงเวลาที่กำหนด');
      return;
    }

    setIsPurgingExpired(true);
    try {
      const deleted = await purgeExpiredSharedEventsFromFirestore(
        expired.map((e) => e.id)
      );
      setNotice(`ล้างกิจกรรมที่เก่าเกิน 1 ปีเรียบร้อยแล้วจำนวน ${deleted} รายการ`);
    } catch {
      setNotice('เกิดข้อผิดพลาดขณะล้างข้อมูลเก่า');
    } finally {
      setIsPurgingExpired(false);
    }
  };

  const handleNavigate = useCallback(
    (direction: -1 | 0 | 1) => {
      if (direction === 0) {
        const now = new Date();
        setCurrentDate(now);
        setSelectedDate(toDateStr(now));
        return;
      }

      setCurrentDate((prev) => {
        if (viewMode === 'month' || viewMode === 'agenda') {
          return addMonths(prev, direction);
        }
        if (viewMode === 'week') {
          return addDays(prev, direction * 7);
        }
        return addDays(prev, direction);
      });
    },
    [viewMode]
  );

  const openCreateModal = useCallback(
    (dateStr?: string, startTime = '09:00', endTime = '10:00') => {
      if (isReadOnly) return;
      setPopupState((prev) => ({ ...prev, isOpen: false }));
      setEditingEvent(null);
      setSelectedHoliday(null);
      setModalInitialDate(dateStr || selectedDate);
      setModalInitialStartTime(startTime);
      setModalInitialEndTime(endTime);
      setModalOpen(true);
    },
    [isReadOnly, selectedDate]
  );

  const openEditModal = useCallback(
    (ev: CalendarEvent) => {
      if (isReadOnly) return;
      setPopupState((prev) => ({ ...prev, isOpen: false }));
      setSelectedHoliday(null);
      setEditingEvent(ev);
      setModalInitialDate(ev.startDate);
      setModalInitialStartTime(ev.startTime);
      setModalInitialEndTime(ev.endTime);
      setModalOpen(true);
    },
    [isReadOnly]
  );

  const openEventPopup = useCallback(
    (dateStr: string, dayEvents: CalendarEvent[], index: number) => {
      setSelectedDate(dateStr);
      if (dayEvents.length === 0) {
        if (isReadOnly) return;
        openCreateModal(dateStr);
        return;
      }
      setPopupState({
        isOpen: true,
        dateStr,
        initialIndex: index,
        initialOpenCopy: false,
      });
    },
    [isReadOnly, openCreateModal]
  );

  const openCopyPopup = useCallback(
    (dateStr: string) => {
      if (isReadOnly) return;
      setSelectedDate(dateStr);
      setPopupState({
        isOpen: true,
        dateStr,
        initialIndex: 0,
        initialOpenCopy: true,
      });
    },
    [isReadOnly]
  );

  const openSingleEventPopup = useCallback(
    (ev: CalendarEvent) => {
      setSelectedDate(ev.startDate);
      const sameDayEvents = filteredEvents
        .filter((item) => isDateInRange(ev.startDate, item.startDate, item.endDate))
        .sort((a, b) => {
          if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
          return a.startTime.localeCompare(b.startTime);
        });
      const idx = Math.max(
        0,
        sameDayEvents.findIndex((item) => item.id === ev.id)
      );
      setPopupState({
        isOpen: true,
        dateStr: ev.startDate,
        initialIndex: idx,
        initialOpenCopy: false,
      });
    },
    [filteredEvents]
  );

  const openHolidayModal = useCallback((holiday: ThaiHoliday) => {
    setEditingEvent(null);
    setSelectedHoliday(holiday);
    setModalOpen(true);
  }, []);

  const handleSaveEvent = useCallback(
    async (
      data: Omit<CalendarEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
      existingId?: string
    ) => {
      if (isReadOnly) return;
      const cutoff = getRetentionCutoffDateStr();
      if (data.endDate < cutoff) {
        setUndoMove(null);
        setNotice('กิจกรรมที่มีวันที่เก่ากว่า 1 ปีจะไม่ถูกเก็บถาวรตามนโยบายประหยัดพื้นที่');
      }

      if (existingId) {
        await updateSharedEventInFirestore(existingId, data);
      } else {
        await createSharedEventInFirestore(data);
      }
    },
    [isReadOnly]
  );

  const handleMoveEvent = useCallback(
    async (eventId: string, targetDateStr: string, targetStartTime?: string) => {
      if (isReadOnly) return;
      if (preferences.isBoardLocked) {
        setUndoMove(null);
        setNotice('ตารางถูกล็อกอยู่ กรุณากดปลดล็อกตารางก่อนย้ายวัน');
        return;
      }

      const target = cloudEvents.find((ev) => ev.id === eventId);
      if (!target) return;

      if (target.isLocked) {
        setUndoMove(null);
        setNotice(`"${target.title}" ถูกล็อกไม่ให้ย้ายวัน กรุณาปลดล็อกในป๊อปอัปก่อน`);
        return;
      }

      const deltaDays = diffDaysStr(target.startDate, targetDateStr);
      const nextStartDate = targetDateStr;
      const nextEndDate = shiftDateStr(target.endDate, deltaDays);

      let nextStartTime = target.startTime;
      let nextEndTime = target.endTime;

      if (targetStartTime && !target.allDay) {
        const oldStartMin = timeToMinutes(target.startTime);
        const oldEndMin = timeToMinutes(target.endTime);
        const durationMin = Math.max(30, oldEndMin - oldStartMin);
        const newStartMin = timeToMinutes(targetStartTime);
        const newEndMin = Math.min(23 * 60 + 59, newStartMin + durationMin);
        nextStartTime = targetStartTime;
        nextEndTime = minutesToTime(newEndMin);
      }

      if (
        nextStartDate === target.startDate &&
        nextEndDate === target.endDate &&
        nextStartTime === target.startTime &&
        nextEndTime === target.endTime
      ) {
        return;
      }

      const prevSnapshot: UndoMoveState = {
        eventId: target.id,
        prevStartDate: target.startDate,
        prevEndDate: target.endDate,
        prevStartTime: target.startTime,
        prevEndTime: target.endTime,
      };

      try {
        await handleSaveEvent(
          {
            title: target.title,
            description: target.description,
            location: target.location,
            links: target.links || [],
            category: target.category,
            cellColor: target.cellColor,
            images: target.images,
            startDate: nextStartDate,
            endDate: nextEndDate,
            allDay: target.allDay,
            startTime: nextStartTime,
            endTime: nextEndTime,
            reminderMinutes: target.reminderMinutes,
            isLocked: Boolean(target.isLocked),
          },
          target.id
        );

        setSelectedDate(nextStartDate);
        setUndoMove(prevSnapshot);
        const targetLabel = formatThaiDateShort(nextStartDate, preferences.useBuddhistEra);
        setNotice(
          `ย้าย "${target.title}" ไปวันที่ ${targetLabel}${
            targetStartTime && !target.allDay ? ` เวลา ${nextStartTime}` : ''
          } แล้ว`
        );
      } catch {
        setNotice('ไม่สามารถย้ายกิจกรรมบนคลาวด์ได้ กรุณาลองใหม่');
      }
    },
    [
      isReadOnly,
      cloudEvents,
      handleSaveEvent,
      preferences.isBoardLocked,
      preferences.useBuddhistEra,
    ]
  );

  const handleUndoMove = async () => {
    if (isReadOnly || !undoMove) return;
    const target = cloudEvents.find((ev) => ev.id === undoMove.eventId);
    const snapshot = undoMove;
    setUndoMove(null);
    setNotice(null);
    if (!target) return;

    try {
      await handleSaveEvent(
        {
          title: target.title,
          description: target.description,
          location: target.location,
          links: target.links || [],
          category: target.category,
          cellColor: target.cellColor,
          images: target.images,
          startDate: snapshot.prevStartDate,
          endDate: snapshot.prevEndDate,
          allDay: target.allDay,
          startTime: snapshot.prevStartTime,
          endTime: snapshot.prevEndTime,
          reminderMinutes: target.reminderMinutes,
          isLocked: Boolean(target.isLocked),
        },
        target.id
      );
      setSelectedDate(snapshot.prevStartDate);
    } catch {
      setNotice('ไม่สามารถย้อนกลับการย้ายวันได้ กรุณาลองใหม่');
    }
  };

  const handleQuickUpdateEvent = async (
    ev: CalendarEvent,
    patch: Partial<
      Pick<CalendarEvent, 'description' | 'images' | 'links' | 'isLocked'>
    >
  ) => {
    if (isReadOnly) return;
    const merged: Omit<CalendarEvent, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
      title: ev.title,
      description: patch.description ?? ev.description,
      location: ev.location,
      links: patch.links ?? ev.links ?? [],
      category: ev.category,
      cellColor: ev.cellColor,
      images: patch.images ?? ev.images,
      startDate: ev.startDate,
      endDate: ev.endDate,
      allDay: ev.allDay,
      startTime: ev.startTime,
      endTime: ev.endTime,
      reminderMinutes: ev.reminderMinutes,
      isLocked: patch.isLocked ?? Boolean(ev.isLocked),
    };
    try {
      await handleSaveEvent(merged, ev.id);
    } catch {
      setNotice('ไม่สามารถอัปเดตข้อมูลบนคลาวด์ได้ กรุณาลองใหม่');
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (isReadOnly) return;
    try {
      await deleteSharedEventInFirestore(eventId);
    } catch {
      setNotice('ไม่สามารถลบกิจกรรมบนคลาวด์ได้ กรุณาลองใหม่');
    }
  };

  const handleCopyEvents = useCallback(
    async (
      sourceEvents: CalendarEvent[],
      sourceDateStr: string,
      targetDateStr: string
    ) => {
      if (isReadOnly) return;
      setUndoMove(null);
      try {
        const copiedCount = await copyEventsToTargetDateInFirestore(
          sourceEvents,
          sourceDateStr,
          targetDateStr
        );
        if (copiedCount > 0) {
          setSelectedDate(targetDateStr);
          setCurrentDate(parseDateStr(targetDateStr));
          const targetLabel = formatThaiDateShort(
            targetDateStr,
            preferences.useBuddhistEra
          );
          setNotice(
            `คัดลอก ${copiedCount} รายการไปวันที่ ${targetLabel} แล้ว`
          );
        }
      } catch {
        setNotice('ไม่สามารถคัดลอกรายการไปยังวันอื่นได้ กรุณาลองใหม่');
      }
    },
    [isReadOnly, preferences.useBuddhistEra]
  );

  const handleSeedCloudSamples = async () => {
    if (isReadOnly || isSeedingSamples) return;
    setIsSeedingSamples(true);
    setUndoMove(null);
    setNotice(null);
    try {
      const count = await seedSampleEventsToSharedFirestore();
      setNotice(`สร้างข้อมูลกิจกรรมตัวอย่าง ${count} รายการในฐานข้อมูลคลาวด์กลางแล้ว`);
    } catch {
      setNotice('ไม่สามารถสร้างข้อมูลตัวอย่างลงฐานข้อมูลได้ กรุณาลองใหม่');
    } finally {
      setIsSeedingSamples(false);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (shareModalOpen) {
          setShareModalOpen(false);
          return;
        }
        if (importModalOpen) {
          setImportModalOpen(false);
          return;
        }
        if (modalOpen) {
          setModalOpen(false);
          return;
        }
        if (popupState.isOpen) {
          setPopupState((prev) => ({
            ...prev,
            isOpen: false,
            initialOpenCopy: false,
          }));
          return;
        }
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (
        isTyping ||
        modalOpen ||
        importModalOpen ||
        shareModalOpen ||
        popupState.isOpen
      ) {
        return;
      }

      if (e.key === 't' || e.key === 'T') {
        handleNavigate(0);
      } else if (!isReadOnly && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        openCreateModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isReadOnly,
    modalOpen,
    importModalOpen,
    shareModalOpen,
    popupState.isOpen,
    handleNavigate,
    openCreateModal,
  ]);

  const headerTitle = useMemo(() => {
    if (viewMode === 'day') {
      return formatThaiDateFull(toDateStr(currentDate), preferences.useBuddhistEra);
    }
    if (viewMode === 'week') {
      const weekDays = getWeekDates(currentDate, preferences.weekStartsOn);
      const start = formatThaiDateShort(
        toDateStr(weekDays[0]),
        preferences.useBuddhistEra
      );
      const end = formatThaiDateShort(
        toDateStr(weekDays[6]),
        preferences.useBuddhistEra
      );
      return `${start} – ${end}`;
    }
    return formatMonthYear(currentDate, preferences.useBuddhistEra);
  }, [viewMode, currentDate, preferences.useBuddhistEra, preferences.weekStartsOn]);

  return (
    <div className="h-dvh w-full overflow-hidden flex bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        isOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        selectedDate={selectedDate}
        onSelectDate={(dateStr) => {
          setSelectedDate(dateStr);
          setCurrentDate(parseDateStr(dateStr));
        }}
        eventDateSet={eventDateSet}
        visibleCategories={visibleCategories}
        onToggleCategory={(cat) =>
          setVisibleCategories((prev) => ({ ...prev, [cat]: !prev[cat] }))
        }
        visibleColorTags={visibleColorTags}
        onToggleColorTag={(color) =>
          setVisibleColorTags((prev) => ({ ...prev, [color]: !prev[color] }))
        }
        preferences={preferences}
        onUpdatePreferences={handleUpdatePreferences}
        storageStats={storageStats}
        onManualPurgeExpired={handleManualPurgeExpired}
        isPurgingExpired={isPurgingExpired}
        readOnly={isReadOnly}
        onOpenShare={() => setShareModalOpen(true)}
        desktopCollapsed={sidebarCollapsed}
        onToggleDesktopCollapse={() => setSidebarCollapsed((v) => !v)}
      />

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col h-full relative">
        {/* Top Workspace Header */}
        <header className="min-h-13 md:min-h-16 px-2.5 sm:px-4 lg:px-5 py-1.5 md:py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-2 gap-y-2 bg-white dark:bg-slate-950 shrink-0 z-20">
          {/* Left: Mobile drawer trigger + Desktop expand trigger + Brand Icon + Today + Prev/Next + Active Date Title */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="เปิดแถบด้านข้าง"
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                title="ขยายแถบด้านข้าง"
                aria-label="ขยายแถบด้านข้าง"
                className="hidden lg:flex w-9 h-9 items-center justify-center rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              >
                <PanelLeftOpen className="w-4.5 h-4.5" />
              </button>
            )}

            <AppBrandIcon
              className={`w-6 h-6 shrink-0 ${sidebarCollapsed ? '' : 'lg:hidden'}`}
            />

            <button
              type="button"
              onClick={() => handleNavigate(0)}
              className="hidden sm:inline-flex px-2.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              วันนี้
            </button>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => handleNavigate(-1)}
                aria-label="ช่วงก่อนหน้า"
                className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleNavigate(1)}
                aria-label="ช่วงถัดไป"
                className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <h1 className="text-sm sm:text-base lg:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate max-w-[160px] sm:max-w-[240px] lg:max-w-none">
              {headerTitle}
            </h1>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-1 sm:gap-2 flex-wrap justify-end max-w-full">
            {/* Mobile-only Today quick button */}
            <button
              type="button"
              onClick={() => handleNavigate(0)}
              className="sm:hidden px-2.5 h-9 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              วันนี้
            </button>

            {/* Mobile Search Toggle */}
            <button
              type="button"
              onClick={() => setMobileSearchOpen((v) => !v)}
              aria-label="ค้นหากิจกรรม"
              className={`md:hidden w-10 h-10 flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                mobileSearchOpen || searchQuery
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Desktop Search */}
            <div className="hidden md:block relative w-36 lg:w-44 xl:w-52">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหากิจกรรม..."
                aria-label="ค้นหากิจกรรม"
                className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Desktop View Switcher */}
            <div className="hidden md:flex items-center bg-slate-100 dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0">
              {VIEW_TABS.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setViewMode(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === tab.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {!isReadOnly && (
              <>
                {/* Share Read-Only Link Button */}
                <button
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  title="แชร์ลิงก์แบบดูอย่างเดียว"
                  aria-label="แชร์ลิงก์แบบดูอย่างเดียว"
                  className="inline-flex items-center justify-center gap-1.5 w-10 h-10 md:w-auto md:h-auto md:px-3 md:py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-200 md:border-slate-300 dark:border-slate-800 md:dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Share2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="hidden xl:inline">แชร์</span>
                </button>

                {/* Board Lock Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    handleUpdatePreferences({
                      isBoardLocked: !preferences.isBoardLocked,
                    })
                  }
                  title={
                    preferences.isBoardLocked
                      ? 'ปลดล็อกให้ลากย้ายวันได้'
                      : 'ล็อกทั้งตารางไม่ให้เผลอลากย้าย'
                  }
                  aria-label={
                    preferences.isBoardLocked ? 'ปลดล็อกตาราง' : 'ล็อกตาราง'
                  }
                  className={`inline-flex items-center justify-center gap-1.5 w-10 h-10 md:w-auto md:h-auto md:px-3 md:py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    preferences.isBoardLocked
                      ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-300'
                      : 'bg-white dark:bg-slate-900 border-slate-200 md:border-slate-300 dark:border-slate-800 md:dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {preferences.isBoardLocked ? (
                    <>
                      <Lock className="w-4 h-4 shrink-0" />
                      <span className="hidden xl:inline">ล็อกตารางอยู่</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-4 h-4 shrink-0" />
                      <span className="hidden xl:inline">ล็อกการย้าย</span>
                    </>
                  )}
                </button>

                {/* Desktop Primary Actions */}
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  title="วางลิงก์ Event เพื่อดึงชื่อและรูปกิจกรรมลงปฏิทิน"
                  className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Link2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="hidden lg:inline">วางลิงก์ Event</span>
                </button>

                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="hidden md:inline-flex items-center gap-1.5 px-3.5 lg:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>สร้างกิจกรรม</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Mobile Expandable Search Bar */}
        {mobileSearchOpen && (
          <div className="md:hidden px-3 py-2 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อกิจกรรม สถานที่ หรือลิงก์..."
                autoFocus
                className="w-full pl-9 pr-8 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMobileSearchOpen(false)}
              className="px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              ปิด
            </button>
          </div>
        )}

        {/* Empty Central Cloud Quick Seed Banner */}
        {!cloudLoading && cloudEvents.length === 0 && (
          <div className="px-3 sm:px-6 py-2 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 shrink-0">
            <span>
              {isReadOnly
                ? 'ยังไม่มีกิจกรรมในตาราง (โหมดดูอย่างเดียว)'
                : 'เชื่อมต่อฐานข้อมูลคลาวด์กลางแล้ว (ยังไม่มีกิจกรรมในตาราง)'}
            </span>
            {!isReadOnly && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSeedCloudSamples}
                  disabled={isSeedingSamples}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-medium whitespace-nowrap disabled:opacity-60"
                >
                  <UploadCloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{isSeedingSamples ? 'กำลังสร้าง...' : 'เพิ่มตัวอย่างลงตาราง'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>สร้างกิจกรรม</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Feedback & Undo Banner */}
        {notice && (
          <div className="px-3 sm:px-6 py-2 bg-blue-50 dark:bg-blue-950/60 border-b border-blue-200 dark:border-blue-800 flex items-center justify-between gap-3 text-xs font-medium text-blue-800 dark:text-blue-200 shrink-0">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <span className="truncate">{notice}</span>
              {undoMove && (
                <button
                  type="button"
                  onClick={handleUndoMove}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 font-semibold whitespace-nowrap shrink-0"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>เลิกทำ</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setUndoMove(null);
                setNotice(null);
              }}
              aria-label="ปิดข้อความแจ้งเตือน"
              className="p-1.5 hover:bg-blue-100 dark:hover:bg-blue-900 rounded shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Active Calendar Viewport */}
        <main className="flex-1 min-h-0 overflow-hidden relative">
          {cloudLoading ? (
            <div className="h-full p-3 sm:p-6 grid grid-cols-7 gap-1.5 sm:gap-2">
              {Array.from({ length: 35 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-lg bg-slate-100 dark:bg-slate-900 animate-pulse"
                />
              ))}
            </div>
          ) : viewMode === 'month' ? (
            <MonthView
              currentDate={currentDate}
              selectedDate={selectedDate}
              weekStartsOn={preferences.weekStartsOn}
              showHolidays={preferences.showHolidays}
              isBoardLocked={preferences.isBoardLocked}
              readOnly={isReadOnly}
              events={filteredEvents}
              onSelectDate={(d) => setSelectedDate(d)}
              onCreateOnDate={(d) => openCreateModal(d)}
              onOpenEventPopup={openEventPopup}
              onCopyDate={(dateStr) => openCopyPopup(dateStr)}
              onMoveEvent={(id, targetDateStr) => handleMoveEvent(id, targetDateStr)}
              onSelectHoliday={openHolidayModal}
            />
          ) : viewMode === 'week' || viewMode === 'day' ? (
            <TimeGridView
              mode={viewMode}
              currentDate={currentDate}
              weekStartsOn={preferences.weekStartsOn}
              showHolidays={preferences.showHolidays}
              isBoardLocked={preferences.isBoardLocked}
              readOnly={isReadOnly}
              events={filteredEvents}
              onCreateAtSlot={(d, start, end) => openCreateModal(d, start, end)}
              onSelectEvent={openSingleEventPopup}
              onMoveEvent={handleMoveEvent}
              onSelectHoliday={openHolidayModal}
            />
          ) : (
            <AgendaView
              currentDate={currentDate}
              useBuddhistEra={preferences.useBuddhistEra}
              showHolidays={preferences.showHolidays}
              readOnly={isReadOnly}
              events={filteredEvents}
              searchQuery={searchQuery}
              onSelectEvent={openSingleEventPopup}
              onSelectHoliday={openHolidayModal}
              onCreateNew={() => openCreateModal()}
            />
          )}
        </main>

        {/* Mobile Floating Action Button (Create Event) */}
        {!isReadOnly && (
          <button
            type="button"
            onClick={() => openCreateModal()}
            aria-label="สร้างกิจกรรมใหม่"
            className="md:hidden fixed right-4 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] z-20 w-12 h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white shadow-lg shadow-blue-600/30 flex items-center justify-center transition-transform"
          >
            <Plus className="w-6 h-6" />
          </button>
        )}

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="มุมมองปฏิทิน"
          className="md:hidden shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md pb-safe z-20"
        >
          <div className={`grid ${isReadOnly ? 'grid-cols-4' : 'grid-cols-5'} h-13`}>
            {VIEW_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                    active
                      ? 'text-blue-600 dark:text-blue-400 font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-4.5 h-4.5 shrink-0" />
                  <span className="text-[10px] leading-none">{tab.label}</span>
                </button>
              );
            })}
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                <Link2 className="w-4.5 h-4.5 shrink-0 text-blue-600 dark:text-blue-400" />
                <span className="text-[10px] leading-none">วางลิงก์</span>
              </button>
            )}
          </div>
        </nav>
      </div>

      {/* Event Detail Popup */}
      <EventDetailPopup
        isOpen={popupState.isOpen}
        dateStr={popupState.dateStr}
        events={popupDayEvents}
        initialIndex={popupState.initialIndex}
        initialOpenCopy={popupState.initialOpenCopy}
        useBuddhistEra={preferences.useBuddhistEra}
        isBoardLocked={preferences.isBoardLocked}
        readOnly={isReadOnly}
        onClose={() =>
          setPopupState((prev) => ({
            ...prev,
            isOpen: false,
            initialOpenCopy: false,
          }))
        }
        onEditEvent={openEditModal}
        onCreateOnDate={(dateStr) => openCreateModal(dateStr)}
        onMoveEvent={(id, targetDateStr) => handleMoveEvent(id, targetDateStr)}
        onCopyEvents={handleCopyEvents}
        onQuickUpdateEvent={handleQuickUpdateEvent}
        onDeleteEvent={handleDeleteEvent}
      />

      {/* Share Read-Only Link Modal */}
      <ShareLinkModal
        isOpen={shareModalOpen && !isReadOnly}
        onClose={() => setShareModalOpen(false)}
      />

      {/* Import Event Link Modal */}
      <ImportLinkModal
        isOpen={importModalOpen && !isReadOnly}
        initialDate={selectedDate}
        onClose={() => setImportModalOpen(false)}
        onSave={async (data) => {
          await handleSaveEvent(data);
          setSelectedDate(data.startDate);
          setCurrentDate(parseDateStr(data.startDate));
          setNotice(`เพิ่มอีเวนต์ "${data.title}" จากลิงก์ลงคลาวด์กลางแล้ว`);
        }}
      />

      {/* Create / Edit / Holiday Modal */}
      <EventModal
        isOpen={modalOpen}
        editingEvent={editingEvent}
        selectedHoliday={selectedHoliday}
        initialDate={modalInitialDate}
        initialStartTime={modalInitialStartTime}
        initialEndTime={modalInitialEndTime}
        useBuddhistEra={preferences.useBuddhistEra}
        readOnly={isReadOnly}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveEvent}
        onDelete={handleDeleteEvent}
        onCreateOnHoliday={(dateStr) => {
          setSelectedHoliday(null);
          openCreateModal(dateStr);
        }}
      />
    </div>
  );
}
