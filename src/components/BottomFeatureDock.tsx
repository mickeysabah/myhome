import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  Calendar,
  ClipboardCheck,
  Compass,
  Layers,
  LayoutGrid,
  Package,
  Palette,
  Store,
} from 'lucide-react';

export interface DockItem {
  id: string;
  label: string;
  fullTitle: string;
  icon: React.ComponentType<{ className?: string }>;
  activeBg: string;
  iconTint: string;
}

export const FEATURE_ITEMS: DockItem[] = [
  {
    id: 'design-styles',
    label: 'סגנונות',
    fullTitle: 'גלריית סגנונות עיצוב בגלילה',
    icon: Compass,
    activeBg: 'bg-[#C2561A] border-[#C2561A] text-white',
    iconTint: 'text-[#C2561A] dark:text-[#FB923C]',
  },
  {
    id: 'studio',
    label: 'סטודיו',
    fullTitle: 'סטודיו הדמיה ו-Style Matcher',
    icon: Palette,
    activeBg: 'bg-[#0F7A5C] border-[#0F7A5C] text-white',
    iconTint: 'text-[#0F7A5C] dark:text-[#34D399]',
  },
  {
    id: 'room-planner',
    label: 'מתכנן',
    fullTitle: 'מתכנן חדר ומדידה חכמה',
    icon: LayoutGrid,
    activeBg: 'bg-[#0E7490] border-[#0E7490] text-white',
    iconTint: 'text-[#0E7490] dark:text-[#38BDF8]',
  },
  {
    id: 'budget-sets',
    label: 'סטים',
    fullTitle: 'סטים לפי תקציב',
    icon: Layers,
    activeBg: 'bg-[#B45309] border-[#B45309] text-white',
    iconTint: 'text-[#B45309] dark:text-[#FBBF24]',
  },
  {
    id: 'mall-stores',
    label: 'חנויות',
    fullTitle: 'קניון החנויות ופורטל ספקים',
    icon: Store,
    activeBg: 'bg-[#BE3455] border-[#BE3455] text-white',
    iconTint: 'text-[#BE3455] dark:text-[#FB7185]',
  },
  {
    id: 'home-inventory',
    label: 'מלאי',
    fullTitle: 'מלאי הבית',
    icon: Package,
    activeBg: 'bg-[#2563EB] border-[#2563EB] text-white',
    iconTint: 'text-[#2563EB] dark:text-[#60A5FA]',
  },
  {
    id: 'project-calendar',
    label: 'יומן',
    fullTitle: 'לוח זמנים ואבני דרך',
    icon: Calendar,
    activeBg: 'bg-[#7C3AED] border-[#7C3AED] text-white',
    iconTint: 'text-[#7C3AED] dark:text-[#A78BFA]',
  },
  {
    id: 'changes-portal',
    label: 'שינויים',
    fullTitle: 'שינויי דיירים ופורטל קבלנים',
    icon: ClipboardCheck,
    activeBg: 'bg-[#0F766E] border-[#0F766E] text-white',
    iconTint: 'text-[#0F766E] dark:text-[#2DD4BF]',
  },
];

let measureCanvasCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (measureCanvasCtx !== undefined) return measureCanvasCtx;
  const canvas = document.createElement('canvas');
  measureCanvasCtx = canvas.getContext('2d');
  return measureCanvasCtx;
}

/**
 * Calculates how many FEATURE_ITEMS fit comfortably inside the floating bottom
 * dock without horizontal overflow. Any remaining items automatically overflow
 * into the top navigation bar so no button is ever duplicated.
 */
function computeBottomFitCount(viewportWidth: number): number {
  const isCompact = viewportWidth < 640;
  const outerMargin = isCompact ? 16 : 24;
  const dockChrome = isCompact ? 14 : 18;
  // Reserve width for the scroll-to-top button so items don't shift while scrolling
  const scrollTopReserve = isCompact ? 42 : 40;
  const gap = 4;
  const buttonChrome = isCompact ? 38 : 44;

  const availableWidth = Math.max(
    180,
    Math.min(viewportWidth - outerMargin, 920) - dockChrome - scrollTopReserve
  );

  const ctx = getMeasureContext();
  if (ctx) {
    ctx.font = isCompact
      ? '600 11px Heebo, system-ui, sans-serif'
      : '600 12px Heebo, system-ui, sans-serif';
  }

  let usedWidth = 0;
  let fitCount = 0;

  for (const item of FEATURE_ITEMS) {
    const labelWidth = ctx
      ? Math.ceil(ctx.measureText(item.label).width)
      : Math.ceil(item.label.length * (isCompact ? 7.2 : 8));
    const itemWidth = labelWidth + buttonChrome;
    const nextWidth = usedWidth + (fitCount > 0 ? gap : 0) + itemWidth;

    if (nextWidth <= availableWidth) {
      usedWidth = nextWidth;
      fitCount += 1;
    } else {
      break;
    }
  }

  return Math.max(2, Math.min(FEATURE_ITEMS.length, fitCount));
}

export function scrollToFeatureSection(id: string, fallback?: (sectionId: string) => void) {
  const el = document.getElementById(id);
  if (el) {
    const headerHeight =
      typeof document !== 'undefined'
        ? document.querySelector('header')?.getBoundingClientRect().height ?? 72
        : 72;
    const y = el.getBoundingClientRect().top + window.scrollY - (headerHeight + 12);
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  } else if (fallback) {
    fallback(id);
  }
}

export function useFeatureNavigation(fallbackScroll?: (sectionId: string) => void) {
  const [activeId, setActiveId] = useState<string>(FEATURE_ITEMS[0].id);
  const [showScrollTop, setShowScrollTop] = useState<boolean>(false);
  const [bottomCount, setBottomCount] = useState<number>(() =>
    typeof window !== 'undefined' ? computeBottomFitCount(window.innerWidth) : FEATURE_ITEMS.length
  );

  useEffect(() => {
    let rafId: number | null = null;

    const updateActiveSection = () => {
      rafId = null;
      const scrollY = window.scrollY;
      setShowScrollTop(scrollY > 360);

      const headerHeight = document.querySelector('header')?.getBoundingClientRect().height ?? 72;
      const viewportAnchor = scrollY + headerHeight + 110;
      let currentId = FEATURE_ITEMS[0].id;

      for (const item of FEATURE_ITEMS) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top + scrollY;
        if (top <= viewportAnchor) {
          currentId = item.id;
        }
      }

      setActiveId(currentId);
    };

    const updateSplit = () => {
      setBottomCount(computeBottomFitCount(window.innerWidth));
    };

    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateActiveSection);
    };

    const handleResize = () => {
      updateSplit();
      handleScroll();
    };

    updateSplit();
    updateActiveSection();

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) updateSplit();
      });
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });

    return () => {
      cancelled = true;
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  const bottomItems = useMemo(() => FEATURE_ITEMS.slice(0, bottomCount), [bottomCount]);
  const topItems = useMemo(() => FEATURE_ITEMS.slice(bottomCount), [bottomCount]);

  const handleSelectFeature = useCallback(
    (id: string) => {
      setActiveId(id);
      scrollToFeatureSection(id, fallbackScroll);
    },
    [fallbackScroll]
  );

  return {
    activeId,
    showScrollTop,
    bottomItems,
    topItems,
    handleSelectFeature,
  };
}

interface TopFeatureButtonsProps {
  items: DockItem[];
  activeId: string;
  onSelectSection: (sectionId: string) => void;
  variant?: 'inline' | 'bar';
}

export const TopFeatureButtons: React.FC<TopFeatureButtonsProps> = ({
  items,
  activeId,
  onSelectSection,
  variant = 'inline',
}) => {
  if (items.length === 0) return null;

  return (
    <div
      className={
        variant === 'inline'
          ? 'flex items-center gap-0.5 rounded-xl border border-[#DCE6E1] bg-[#F5FAF7] p-1 dark:border-[#243630] dark:bg-[#131E1B]'
          : 'no-scrollbar flex items-center justify-center gap-1.5 overflow-x-auto py-1.5'
      }
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectSection(item.id)}
            title={item.fullTitle}
            aria-current={isActive ? 'location' : undefined}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-all ${
              variant === 'bar' ? 'min-h-[36px] border text-xs' : ''
            } ${
              isActive
                ? `${item.activeBg} shadow-xs`
                : variant === 'bar'
                  ? 'border-[#E2E4DF] bg-white text-[#2F3633] hover:border-[#0F7A5C] hover:bg-[#ECF9F3] dark:border-[#283933] dark:bg-[#16221E] dark:text-[#D8E5DF] dark:hover:border-[#34D399] dark:hover:bg-[#1D2E28]'
                  : 'text-[#3F4643] hover:bg-white hover:text-[#1F2422] dark:text-[#C5D4CD] dark:hover:bg-[#1B2A25] dark:hover:text-white'
            }`}
          >
            <Icon className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-white' : item.iconTint}`} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
};

interface BottomFeatureDockProps {
  items: DockItem[];
  activeId: string;
  showScrollTop: boolean;
  onSelectSection: (sectionId: string) => void;
}

export const BottomFeatureDock: React.FC<BottomFeatureDockProps> = ({
  items,
  activeId,
  showScrollTop,
  onSelectSection,
}) => {
  if (items.length === 0) return null;

  return (
    <nav
      aria-label="ניווט מהיר בין פונקציות האפליקציה"
      className="pointer-events-none fixed inset-x-0 bottom-2 z-30 flex justify-center px-2 pb-[env(safe-area-inset-bottom)] sm:bottom-3 sm:px-3"
    >
      <div className="pointer-events-auto flex max-w-full items-center gap-1 rounded-2xl border border-[#D4E2DC] bg-white/95 px-1.5 py-1.5 shadow-[0_12px_32px_rgba(15,122,92,0.16)] backdrop-blur-md sm:px-2 dark:border-[#283B35] dark:bg-[#121C19]/95 dark:shadow-[0_14px_34px_rgba(0,0,0,0.55)]">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              title={item.fullTitle}
              aria-current={isActive ? 'location' : undefined}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-transparent px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-all sm:min-h-0 sm:gap-1.5 sm:px-2.5 sm:text-xs ${
                isActive
                  ? `${item.activeBg} shadow-xs`
                  : 'text-[#3F4643] hover:bg-[#F2F8F5] hover:text-[#1F2422] dark:text-[#C9D8D1] dark:hover:bg-[#1B2A25] dark:hover:text-white'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-white' : item.iconTint}`} />
              <span>{item.label}</span>
            </button>
          );
        })}

        {showScrollTop && (
          <>
            <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-[#E0E7E3] dark:bg-[#2A3D36]" />
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              title="חזרה לראש העמוד"
              aria-label="חזרה לראש העמוד"
              className="inline-flex min-h-[40px] min-w-[36px] shrink-0 items-center justify-center rounded-xl p-1.5 text-[#0F7A5C] transition-colors hover:bg-[#ECF9F3] sm:min-h-0 sm:min-w-0 dark:text-[#34D399] dark:hover:bg-[#1A2D26]"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </nav>
  );
};
