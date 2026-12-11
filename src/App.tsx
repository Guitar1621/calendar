import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  ChevronLeft,
  ChevronRight,
  Link2,
  Lock,
  Menu,
  Plus,
  Search,
  Undo2,
  Unlock,
  UploadCloud,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AgendaView } from './components/AgendaView';
import { EventDetailPopup } from './components/EventDetailPopup';
import { EventModal } from './components/EventModal';
import { ImportLinkModal } from './components/ImportLinkModal';
import { MonthView } from './components/MonthView';
import { Sidebar } from './components/Sidebar';
import { TimeGridView } from './components/TimeGridView';
import { auth, googleProvider } from './firebase';
import {
  createEventInFirestore,
  DEFAULT_PREFERENCES,
  deleteEventInFirestore,
  getRetentionCutoffDateStr,
  getStorageStats,
  isEventExpired,
  loadLocalEvents,
  loadLocalPreferences,
  loadPreferencesFromFirestore,
  purgeExpiredEventsFromFirestore,
  saveLocalEvents,
  saveLocalPreferences,
  savePreferencesToFirestore,
  subscribeUserEvents,
  syncLocalEventsToFirestore,
  updateEventInFirestore,
} from './services/calendarStorage';
import {
  CalendarCategory,
  CalendarEvent,
  CalendarViewMode,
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

const VIEW_TABS: { id: CalendarViewMode; label: string }[] = [
  { id: 'month', label: 'เดือน' },
  { id: 'week', label: 'สัปดาห์' },
  { id: 'day', label: 'วัน' },
  { id: 'agenda', label: 'กำหนดการ' },
];

interface UndoMoveState {
  eventId: string;
  prevStartDate: string;
  prevEndDate: string;
  prevStartTime: string;
  prevEndTime: string;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayStr());

  const initialLocalLoad = useMemo(() => loadLocalEvents(), []);
  const [localEvents, setLocalEvents] = useState<CalendarEvent[]>(initialLocalLoad.events);
  const [cloudEvents, setCloudEvents] = useState<CalendarEvent[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);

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
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Create / Edit / Import Modals state
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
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
  }>({
    isOpen: false,
    dateStr: getTodayStr(),
    initialIndex: 0,
  });

  const [notice, setNotice] = useState<string | null>(() =>
    initialLocalLoad.purgedCount > 0
      ? `ล้างกิจกรรมที่เก่าเกิน 1 ปีอัตโนมัติจำนวน ${initialLocalLoad.purgedCount} รายการ`
      : null
  );
  const [undoMove, setUndoMove] = useState<UndoMoveState | null>(null);
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);
  const [isPurgingExpired, setIsPurgingExpired] = useState(false);
  const hasAutoPurgedCloudRef = useRef<string | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [preferences.theme]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        hasAutoPurgedCloudRef.current = null;
      }
    });
    return unsubscribe;
  }, []);

  // Load Firestore events & preferences when authenticated
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setCloudEvents([]);
      setRemotePrefsExist(false);
      return;
    }

    setCloudLoading(true);
    const unsubEvents = subscribeUserEvents(uid, (items) => {
      setCloudEvents(items);
      setCloudLoading(false);
    });

    loadPreferencesFromFirestore(uid)
      .then(({ prefs, exists }) => {
        setRemotePrefsExist(exists);
        if (exists) {
          setPreferences(prefs);
        } else {
          savePreferencesToFirestore(uid, prefs, false)
            .then(() => setRemotePrefsExist(true))
            .catch(() => {
              // Ignore if write fails
            });
        }
      })
      .catch(() => {
        // Keep current preferences on read error
      });

    return () => {
      unsubEvents();
    };
  }, [authReady, uid]);

  // Automatic 1-year retention purge for Firestore (runs once per signed-in session)
  useEffect(() => {
    if (!uid || cloudLoading || hasAutoPurgedCloudRef.current === uid) return;
    hasAutoPurgedCloudRef.current = uid;

    const cutoff = getRetentionCutoffDateStr();
    const expiredIds = cloudEvents
      .filter((ev) => isEventExpired(ev, cutoff))
      .map((ev) => ev.id);

    if (expiredIds.length > 0) {
      purgeExpiredEventsFromFirestore(uid, expiredIds)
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
  }, [uid, cloudLoading, cloudEvents]);

  const activeEvents = user ? cloudEvents : localEvents;

  const storageStats = useMemo(() => getStorageStats(activeEvents), [activeEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeEvents.filter((ev) => {
      if (!visibleCategories[ev.category]) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q) ||
        (ev.links || []).some((lnk) => lnk.toLowerCase().includes(q))
      );
    });
  }, [activeEvents, visibleCategories, searchQuery]);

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
      setPreferences((prev) => {
        const next: UserPreferences = { ...DEFAULT_PREFERENCES, ...prev, ...patch };
        saveLocalPreferences(next);
        if (uid) {
          savePreferencesToFirestore(uid, next, remotePrefsExist)
            .then(() => setRemotePrefsExist(true))
            .catch(() => {
              // Error handled in storage layer
            });
        }
        return next;
      });
    },
    [uid, remotePrefsExist]
  );

  const handleManualPurgeExpired = async () => {
    const cutoff = getRetentionCutoffDateStr();
    const expired = activeEvents.filter((ev) => isEventExpired(ev, cutoff));
    setUndoMove(null);
    if (expired.length === 0) {
      setNotice('ไม่มีกิจกรรมที่เก่าเกิน 1 ปี ทุกข้อมูลอยู่ในช่วงเวลาที่กำหนด');
      return;
    }

    setIsPurgingExpired(true);
    try {
      if (uid) {
        const deleted = await purgeExpiredEventsFromFirestore(
          uid,
          expired.map((e) => e.id)
        );
        setNotice(`ล้างกิจกรรมที่เก่าเกิน 1 ปีเรียบร้อยแล้วจำนวน ${deleted} รายการ`);
      } else {
        setLocalEvents((prev) => {
          const next = prev.filter((ev) => !isEventExpired(ev, cutoff));
          saveLocalEvents(next);
          return next;
        });
        setNotice(`ล้างกิจกรรมที่เก่าเกิน 1 ปีเรียบร้อยแล้วจำนวน ${expired.length} รายการ`);
      }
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
      setPopupState((prev) => ({ ...prev, isOpen: false }));
      setEditingEvent(null);
      setSelectedHoliday(null);
      setModalInitialDate(dateStr || selectedDate);
      setModalInitialStartTime(startTime);
      setModalInitialEndTime(endTime);
      setModalOpen(true);
    },
    [selectedDate]
  );

  const openEditModal = useCallback((ev: CalendarEvent) => {
    setPopupState((prev) => ({ ...prev, isOpen: false }));
    setSelectedHoliday(null);
    setEditingEvent(ev);
    setModalInitialDate(ev.startDate);
    setModalInitialStartTime(ev.startTime);
    setModalInitialEndTime(ev.endTime);
    setModalOpen(true);
  }, []);

  const openEventPopup = useCallback(
    (dateStr: string, dayEvents: CalendarEvent[], index: number) => {
      setSelectedDate(dateStr);
      if (dayEvents.length === 0) {
        openCreateModal(dateStr);
        return;
      }
      setPopupState({
        isOpen: true,
        dateStr,
        initialIndex: index,
      });
    },
    [openCreateModal]
  );

  const openSingleEventPopup = useCallback((ev: CalendarEvent) => {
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
    });
  }, [filteredEvents]);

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
      const cutoff = getRetentionCutoffDateStr();
      if (data.endDate < cutoff) {
        setUndoMove(null);
        setNotice('กิจกรรมที่มีวันที่เก่ากว่า 1 ปีจะไม่ถูกเก็บถาวรตามนโยบายประหยัดพื้นที่');
      }

      if (uid) {
        if (existingId) {
          await updateEventInFirestore(uid, existingId, data);
        } else {
          await createEventInFirestore(uid, data);
        }
        return;
      }

      setLocalEvents((prev) => {
        let next: CalendarEvent[];
        if (existingId) {
          next = prev.map((ev) =>
            ev.id === existingId ? { ...ev, ...data } : ev
          );
        } else {
          const newEvent: CalendarEvent = {
            id: crypto.randomUUID(),
            ownerId: 'local',
            ...data,
          };
          next = [...prev, newEvent];
        }
        saveLocalEvents(next);
        return next;
      });
    },
    [uid]
  );

  const handleMoveEvent = useCallback(
    async (eventId: string, targetDateStr: string, targetStartTime?: string) => {
      if (preferences.isBoardLocked) {
        setUndoMove(null);
        setNotice('ตารางถูกล็อกอยู่ กรุณากดปลดล็อกตารางก่อนย้ายวัน');
        return;
      }

      const target = activeEvents.find((ev) => ev.id === eventId);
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
    },
    [
      activeEvents,
      handleSaveEvent,
      preferences.isBoardLocked,
      preferences.useBuddhistEra,
    ]
  );

  const handleUndoMove = async () => {
    if (!undoMove) return;
    const target = activeEvents.find((ev) => ev.id === undoMove.eventId);
    const snapshot = undoMove;
    setUndoMove(null);
    setNotice(null);
    if (!target) return;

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
  };

  const handleQuickUpdateEvent = async (
    ev: CalendarEvent,
    patch: Partial<
      Pick<CalendarEvent, 'description' | 'images' | 'links' | 'isLocked'>
    >
  ) => {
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
    await handleSaveEvent(merged, ev.id);
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (uid) {
      await deleteEventInFirestore(uid, eventId);
      return;
    }
    setLocalEvents((prev) => {
      const next = prev.filter((ev) => ev.id !== eventId);
      saveLocalEvents(next);
      return next;
    });
  };

  const handleSignIn = async () => {
    setUndoMove(null);
    setNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/unauthorized-domain') {
        setNotice(
          `โดเมน ${window.location.hostname} ยังไม่ได้รับอนุญาตใน Firebase Authentication (Authorized domains)`
        );
      } else {
        setNotice('ไม่สามารถเข้าสู่ระบบด้วย Google ได้ กรุณาลองใหม่อีกครั้ง');
      }
    }
  };

  const handleSignOut = async () => {
    setUndoMove(null);
    setNotice(null);
    try {
      await signOut(auth);
    } catch {
      setNotice('เกิดข้อผิดพลาดขณะออกจากระบบ');
    }
  };

  const handleSyncLocalToCloud = async () => {
    if (!uid || localEvents.length === 0) return;
    setIsSyncingLocal(true);
    setUndoMove(null);
    setNotice(null);
    try {
      const count = await syncLocalEventsToFirestore(uid, localEvents);
      if (!remotePrefsExist) {
        await savePreferencesToFirestore(uid, preferences, false).catch(() => {});
        setRemotePrefsExist(true);
      }
      setLocalEvents([]);
      saveLocalEvents([]);
      setNotice(`นำเข้า ${count} กิจกรรมขึ้นฐานข้อมูลคลาวด์เรียบร้อยแล้ว สามารถเปิดซิงค์กับเครื่องอื่นได้ทันที`);
    } catch {
      setNotice('ไม่สามารถนำเข้าข้อมูลได้ กรุณาลองใหม่');
    } finally {
      setIsSyncingLocal(false);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (importModalOpen) {
          setImportModalOpen(false);
          return;
        }
        if (modalOpen) {
          setModalOpen(false);
          return;
        }
        if (popupState.isOpen) {
          setPopupState((prev) => ({ ...prev, isOpen: false }));
          return;
        }
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (isTyping || modalOpen || importModalOpen || popupState.isOpen) {
        return;
      }

      if (e.key === 't' || e.key === 'T') {
        handleNavigate(0);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        openCreateModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    modalOpen,
    importModalOpen,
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
    <div className="h-screen w-screen overflow-hidden flex bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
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
        preferences={preferences}
        onUpdatePreferences={handleUpdatePreferences}
        storageStats={storageStats}
        onManualPurgeExpired={handleManualPurgeExpired}
        isPurgingExpired={isPurgingExpired}
        user={user}
        authLoading={!authReady}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        localEventCountForSync={user ? localEvents.length : 0}
        onSyncLocalToCloud={handleSyncLocalToCloud}
        isSyncingLocal={isSyncingLocal}
      />

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Top Workspace Header */}
        <header className="min-h-16 px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-950 shrink-0">
          {/* Left: Mobile drawer trigger + Today + Prev/Next + Active Date Title */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="เปิดแถบด้านข้าง"
              className="lg:hidden w-10 h-10 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => handleNavigate(0)}
              className="px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              วันนี้
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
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

            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {headerTitle}
            </h1>
          </div>

          {/* Right: Search + View Switcher + Board Lock + Primary CTA */}
          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            <div className="relative w-40 sm:w-48">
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

            <div className="flex items-center bg-slate-100 dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0">
              {VIEW_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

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
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                preferences.isBoardLocked
                  ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-300'
                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {preferences.isBoardLocked ? (
                <>
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>ล็อกตารางอยู่</span>
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4 shrink-0" />
                  <span>ล็อกการย้าย</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              title="วางลิงก์ Event เพื่อดึงชื่อและรูปกิจกรรมลงปฏิทิน"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Link2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>วางลิงก์ Event</span>
            </button>

            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>สร้างกิจกรรม</span>
            </button>
          </div>
        </header>

        {/* Pending Cloud Sync Banner */}
        {user && !cloudLoading && localEvents.length > 0 && (
          <div className="px-6 py-2 bg-emerald-50 dark:bg-emerald-950/50 border-b border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3 text-xs font-medium text-emerald-900 dark:text-emerald-200">
            <span className="truncate">
              พบกิจกรรมที่บันทึกไว้ในเครื่องนี้ {localEvents.length} รายการ (ยังไม่ได้ซิงค์ขึ้นฐานข้อมูล)
            </span>
            <button
              type="button"
              onClick={handleSyncLocalToCloud}
              disabled={isSyncingLocal}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>{isSyncingLocal ? 'กำลังซิงค์...' : 'ซิงค์ขึ้นคลาวด์ทันที'}</span>
            </button>
          </div>
        )}

        {/* Feedback & Undo Banner */}
        {notice && (
          <div className="px-6 py-2 bg-blue-50 dark:bg-blue-950/60 border-b border-blue-200 dark:border-blue-800 flex items-center justify-between gap-4 text-xs font-medium text-blue-800 dark:text-blue-200">
            <div className="flex items-center gap-3 min-w-0">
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
              className="p-1 hover:bg-blue-100 dark:hover:bg-blue-900 rounded shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Active Calendar Viewport */}
        <main className="flex-1 min-h-0 overflow-hidden relative">
          {user && cloudLoading ? (
            <div className="h-full p-6 grid grid-cols-7 gap-2">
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
              events={filteredEvents}
              onSelectDate={(d) => setSelectedDate(d)}
              onCreateOnDate={(d) => openCreateModal(d)}
              onOpenEventPopup={openEventPopup}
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
              events={filteredEvents}
              searchQuery={searchQuery}
              onSelectEvent={openSingleEventPopup}
              onSelectHoliday={openHolidayModal}
              onCreateNew={() => openCreateModal()}
            />
          )}
        </main>
      </div>

      {/* Event Detail Popup */}
      <EventDetailPopup
        isOpen={popupState.isOpen}
        dateStr={popupState.dateStr}
        events={popupDayEvents}
        initialIndex={popupState.initialIndex}
        useBuddhistEra={preferences.useBuddhistEra}
        isBoardLocked={preferences.isBoardLocked}
        onClose={() => setPopupState((prev) => ({ ...prev, isOpen: false }))}
        onEditEvent={openEditModal}
        onCreateOnDate={(dateStr) => openCreateModal(dateStr)}
        onMoveEvent={(id, targetDateStr) => handleMoveEvent(id, targetDateStr)}
        onQuickUpdateEvent={handleQuickUpdateEvent}
        onDeleteEvent={handleDeleteEvent}
      />

      {/* Import Event Link Modal */}
      <ImportLinkModal
        isOpen={importModalOpen}
        initialDate={selectedDate}
        onClose={() => setImportModalOpen(false)}
        onSave={async (data) => {
          await handleSaveEvent(data);
          setSelectedDate(data.startDate);
          setCurrentDate(parseDateStr(data.startDate));
          setNotice(`เพิ่มอีเวนต์ "${data.title}" จากลิงก์ลงปฏิทินแล้ว`);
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
