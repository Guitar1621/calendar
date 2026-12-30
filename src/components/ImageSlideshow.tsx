import { ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';
import {
  MouseEvent,
  TouchEvent,
  useEffect,
  useRef,
  useState,
} from 'react';

interface ImageSlideshowProps {
  images: string[];
  alt: string;
  /** Render variant tailored for compact calendar cells vs detail popup vs agenda */
  variant?: 'card' | 'detail' | 'agenda';
  /** Auto-advance slides when there are multiple images */
  autoPlay?: boolean;
  /** Interval in ms between auto slides */
  intervalMs?: number;
  /** Optional click handler on the active slide (e.g. open lightbox) */
  onSlideClick?: (index: number) => void;
  /** Offset seed so multiple cards on the same screen do not flip simultaneously */
  staggerSeed?: string;
}

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) % 10000;
  }
  return hash;
}

export function ImageSlideshow({
  images,
  alt,
  variant = 'card',
  autoPlay = true,
  intervalMs = 3500,
  onSlideClick,
  staggerSeed = '',
}: ImageSlideshowProps) {
  const count = images.length;
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const safeIndex = count > 0 ? activeIndex % count : 0;

  useEffect(() => {
    setActiveIndex(0);
  }, [count, staggerSeed]);

  useEffect(() => {
    if (!autoPlay || count <= 1 || isPaused) return;
    const delayOffset = staggerSeed ? (hashSeed(staggerSeed) % 5) * 350 : 0;
    let intervalId: number | undefined;
    const timeoutId = window.setTimeout(() => {
      intervalId = window.setInterval(() => {
        setActiveIndex((prev) => (prev + 1) % count);
      }, intervalMs);
    }, delayOffset);

    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    };
  }, [autoPlay, count, intervalMs, isPaused, staggerSeed]);

  if (count === 0) return null;

  const goPrev = (e?: MouseEvent) => {
    e?.stopPropagation();
    setActiveIndex((prev) => (prev - 1 + count) % count);
  };

  const goNext = (e?: MouseEvent) => {
    e?.stopPropagation();
    setActiveIndex((prev) => (prev + 1) % count);
  };

  const goTo = (index: number, e?: MouseEvent) => {
    e?.stopPropagation();
    setActiveIndex(index);
  };

  const handleTouchStart = (e: TouchEvent) => {
    if (count <= 1) return;
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    setIsPaused(true);
  };

  const handleTouchEnd = (e: TouchEvent) => {
    if (count <= 1 || touchStartXRef.current === null) {
      setIsPaused(false);
      return;
    }
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) > 36) {
      e.stopPropagation();
      if (delta < 0) {
        goNext();
      } else {
        goPrev();
      }
    }
    setIsPaused(false);
  };

  const handleMainClick = (e: MouseEvent) => {
    if (onSlideClick) {
      e.stopPropagation();
      onSlideClick(safeIndex);
    }
  };

  const isDetail = variant === 'detail';
  const isAgenda = variant === 'agenda';

  const containerClass = isDetail
    ? 'relative w-full aspect-video max-h-60 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 select-none group/slide'
    : isAgenda
      ? 'relative w-36 sm:w-44 h-24 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 select-none shrink-0 group/slide'
      : 'relative w-full h-full overflow-hidden bg-slate-100 dark:bg-slate-900 select-none group/slide';

  return (
    <div
      className={containerClass}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onClick={onSlideClick ? handleMainClick : undefined}
      role={onSlideClick ? 'button' : undefined}
      tabIndex={onSlideClick ? 0 : undefined}
      onKeyDown={
        onSlideClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onSlideClick(safeIndex);
              }
            }
          : undefined
      }
    >
      {/* Crossfade Slide Track */}
      <div className="relative w-full h-full">
        {images.map((src, idx) => {
          const active = idx === safeIndex;
          return (
            <img
              key={`${idx}-${src.slice(-16)}`}
              src={src}
              alt={`${alt} (${idx + 1}/${count})`}
              referrerPolicy="no-referrer"
              draggable={false}
              className={`absolute inset-0 w-full h-full object-cover transition-all duration-500 ease-out ${
                active
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-[1.03] pointer-events-none'
              }`}
            />
          );
        })}
      </div>

      {/* Controls when multiple images */}
      {count > 1 && (
        <>
          {/* Prev / Next Arrows */}
          <span
            role="button"
            tabIndex={0}
            aria-label="รูปก่อนหน้า"
            onClick={goPrev}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                goPrev();
              }
            }}
            className={`absolute top-1/2 -translate-y-1/2 left-1 flex items-center justify-center rounded-full bg-black/55 hover:bg-black/75 text-white transition-opacity cursor-pointer ${
              isDetail
                ? 'w-7 h-7 opacity-95 sm:opacity-0 sm:group-hover/slide:opacity-100'
                : 'hidden sm:flex w-5 h-5 opacity-0 group-hover/slide:opacity-100'
            }`}
          >
            <ChevronLeft className={isDetail ? 'w-4 h-4' : 'w-3 h-3'} />
          </span>

          <span
            role="button"
            tabIndex={0}
            aria-label="รูปถัดไป"
            onClick={goNext}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                goNext();
              }
            }}
            className={`absolute top-1/2 -translate-y-1/2 right-1 flex items-center justify-center rounded-full bg-black/55 hover:bg-black/75 text-white transition-opacity cursor-pointer ${
              isDetail
                ? 'w-7 h-7 opacity-95 sm:opacity-0 sm:group-hover/slide:opacity-100'
                : 'hidden sm:flex w-5 h-5 opacity-0 group-hover/slide:opacity-100'
            }`}
          >
            <ChevronRight className={isDetail ? 'w-4 h-4' : 'w-3 h-3'} />
          </span>

          {/* Bottom Gradient + Dots */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-black/55 via-black/20 to-transparent" />
          <div
            className={`absolute bottom-1 flex items-center gap-1 ${
              isDetail ? 'left-1/2 -translate-x-1/2' : 'left-1.5'
            }`}
          >
            {images.map((_, idx) => {
              const active = idx === safeIndex;
              return (
                <span
                  key={idx}
                  role="button"
                  tabIndex={0}
                  aria-label={`ไปยังรูปที่ ${idx + 1}`}
                  onClick={(e) => goTo(idx, e)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      goTo(idx);
                    }
                  }}
                  className={`rounded-full transition-all cursor-pointer ${
                    isDetail
                      ? active
                        ? 'w-4 h-1.5 bg-white shadow-xs'
                        : 'w-1.5 h-1.5 bg-white/55 hover:bg-white/85'
                      : active
                        ? 'w-2.5 h-1 bg-white shadow-xs'
                        : 'w-1 h-1 bg-white/60'
                  }`}
                />
              );
            })}
          </div>

          {/* Counter Pill */}
          <span
            className={`pointer-events-none absolute bottom-1 right-1 px-1.5 py-[1px] rounded bg-black/65 font-semibold text-white tabular-nums inline-flex items-center gap-0.5 ${
              isDetail ? 'text-[10px]' : 'text-[8.5px] sm:text-[9px]'
            }`}
          >
            <ImageIcon className={isDetail ? 'w-2.5 h-2.5' : 'w-2 h-2'} />
            <span>
              {safeIndex + 1}/{count}
            </span>
          </span>
        </>
      )}

      {/* Subtle Thumbnail Strip inside Detail variant only handled by parent */}
    </div>
  );
}
