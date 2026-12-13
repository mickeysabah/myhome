import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Heart,
  Sparkles,
} from 'lucide-react';
import type {
  AuthUser,
  DesignSet,
  DesignStyleAttribute,
  Product,
} from '../types';
import { DESIGN_STYLE_OPTIONS, preFilterStudioCatalog } from '../utils/designProfile';

import styleModernImg from '../assets/images/style_modern_minimalist_1797161936925.jpg';
import styleBohemianImg from '../assets/images/style_bohemian_1797161940896.jpg';
import styleIndustrialImg from '../assets/images/style_industrial_1797161939464.jpg';
import styleScandinavianImg from '../assets/images/style_scandinavian_1797161940354.jpg';
import styleMediterraneanImg from '../assets/images/style_mediterranean_1797161940632.jpg';
import styleWarmContemporaryImg from '../assets/images/style_warm_contemporary_1797161941047.jpg';

interface DesignStylesCarouselProps {
  designSets: DesignSet[];
  products: Product[];
  authUser: AuthUser | null;
  onApplyStyleInStudio: (styleId: DesignStyleAttribute, matchingSetId?: string) => void;
  onToggleStyleInProfile: (styleId: DesignStyleAttribute) => Promise<void> | void;
}

interface StyleVisualMeta {
  image: string;
  accentHex: string;
  accentSoftBg: string;
  accentBorder: string;
  materialsLine: string;
  atmosphereLabel: string;
  fallbackGradient: string;
}

const STYLE_VISUAL_META: Record<DesignStyleAttribute, StyleVisualMeta> = {
  modern_minimalist: {
    image: styleModernImg,
    accentHex: '#0F7A5C',
    accentSoftBg: 'bg-[#ECF9F3]',
    accentBorder: 'border-[#A7E0C8]',
    materialsLine: 'חזיתות קו-אפס · אבן טבעית · תאורה לינארית',
    atmosphereLabel: 'שקט אדריכלי מאוזן',
    fallbackGradient: 'from-[#E5EFEA] via-[#F2F5F3] to-[#D4DDD8]',
  },
  bohemian: {
    image: styleBohemianImg,
    accentHex: '#C2561A',
    accentSoftBg: 'bg-[#FFF3EB]',
    accentBorder: 'border-[#F3C5A2]',
    materialsLine: 'במבוק ארוג · שטיח יוטה · פשתן וטיח חם',
    atmosphereLabel: 'חמימות אורגנית חופשית',
    fallbackGradient: 'from-[#F6E4D2] via-[#FBF1E6] to-[#E6C5A4]',
  },
  industrial: {
    image: styleIndustrialImg,
    accentHex: '#0E7490',
    accentSoftBg: 'bg-[#ECFAFE]',
    accentBorder: 'border-[#A5DCEB]',
    materialsLine: 'פרופיל בלגי שחור · מיקרוצמנט · עץ אלון מעושן',
    atmosphereLabel: 'לופט עירוני עוצמתי',
    fallbackGradient: 'from-[#DDE6EA] via-[#EDF2F4] to-[#C6D2D8]',
  },
  scandinavian: {
    image: styleScandinavianImg,
    accentHex: '#0D8A7B',
    accentSoftBg: 'bg-[#ECFAF7]',
    accentBorder: 'border-[#A6DFD5]',
    materialsLine: 'אלון בהיר · כורסת בוקלה · אור יום וירוק מרווה',
    atmosphereLabel: 'בהירות נורדית רעננה',
    fallbackGradient: 'from-[#E6F4EF] via-[#F6FAF8] to-[#D2E6DC]',
  },
  mediterranean: {
    image: styleMediterraneanImg,
    accentHex: '#B45309',
    accentSoftBg: 'bg-[#FFF6E8]',
    accentBorder: 'border-[#F2CFA0]',
    materialsLine: 'אבן גיר · שולחן טרוורטין · פליז ופשתן טבעי',
    atmosphereLabel: 'אור ים-תיכוני טבעי',
    fallbackGradient: 'from-[#F4E8D6] via-[#FBF6EE] to-[#E5D0B1]',
  },
  warm_contemporary: {
    image: styleWarmContemporaryImg,
    accentHex: '#BE3455',
    accentSoftBg: 'bg-[#FFF0F3]',
    accentBorder: 'border-[#F4B9C6]',
    materialsLine: 'חיפוי עץ אגוז · קוורץ חם · פליז מוברש ואופל',
    atmosphereLabel: 'יוקרה משפחתית חמה',
    fallbackGradient: 'from-[#F5E0D8] via-[#FCF4F0] to-[#E4C2B8]',
  },
};

export const DesignStylesCarousel: React.FC<DesignStylesCarouselProps> = ({
  designSets,
  products,
  authUser,
  onApplyStyleInStudio,
  onToggleStyleInProfile,
}) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [sectionInView, setSectionInView] = useState(false);
  const [visibleCards, setVisibleCards] = useState<Record<number, boolean>>({ 0: true, 1: true });
  const [hasInteractedScroll, setHasInteractedScroll] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [savingStyleId, setSavingStyleId] = useState<DesignStyleAttribute | null>(null);

  const savedStyles = authUser?.designProfile?.styles ?? [];

  const enrichedStyles = useMemo(() => {
    return DESIGN_STYLE_OPTIONS.map((opt) => {
      const preview = preFilterStudioCatalog(designSets, products, {
        styles: [opt.id],
        preferredMaterials: [],
        updatedAt: '',
      });
      return {
        ...opt,
        visual: STYLE_VISUAL_META[opt.id],
        matchedSetsCount: preview.matchedSets.length,
        matchedProductsCount: preview.matchedProducts.length,
        topSetId: preview.matchedSets[0]?.set.id,
      };
    });
  }, [designSets, products]);

  // Track which card is currently centered as the user scrolls
  useEffect(() => {
    const container = scrollerRef.current;
    if (!container) return;

    let rafId: number | null = null;

    const updateCenteredCard = () => {
      rafId = null;
      const containerRect = container.getBoundingClientRect();
      const centerX = containerRect.left + containerRect.width / 2;
      let closestIdx = 0;
      let closestDistance = Number.POSITIVE_INFINITY;

      cardRefs.current.forEach((card, idx) => {
        if (!card) return;
        const rect = card.getBoundingClientRect();
        const cardCenterX = rect.left + rect.width / 2;
        const dist = Math.abs(cardCenterX - centerX);
        if (dist < closestDistance) {
          closestDistance = dist;
          closestIdx = idx;
        }
      });

      setActiveIndex(closestIdx);
    };

    const handleScroll = () => {
      setHasInteractedScroll(true);
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateCenteredCard);
    };

    updateCenteredCard();
    container.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });

    return () => {
      container.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Trigger smooth fade-in when the gallery section enters the viewport
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === 'undefined') {
      setSectionInView(true);
      return;
    }

    const sectionObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSectionInView(true);
          sectionObserver.disconnect();
        }
      },
      { threshold: 0.12 }
    );

    sectionObserver.observe(section);
    return () => sectionObserver.disconnect();
  }, []);

  // Smoothly fade in each style card as it enters the horizontal gallery viewport while scrolling
  useEffect(() => {
    const container = scrollerRef.current;
    if (!container || typeof IntersectionObserver === 'undefined') {
      const allVisible: Record<number, boolean> = {};
      enrichedStyles.forEach((_, idx) => {
        allVisible[idx] = true;
      });
      setVisibleCards(allVisible);
      return;
    }

    const cardObserver = new IntersectionObserver(
      (entries) => {
        setVisibleCards((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const entry of entries) {
            const idxAttr = (entry.target as HTMLElement).dataset.cardIndex;
            if (idxAttr === undefined) continue;
            const idx = Number(idxAttr);
            const shouldBeVisible = entry.isIntersecting && entry.intersectionRatio >= 0.22;
            if (Boolean(next[idx]) !== shouldBeVisible) {
              next[idx] = shouldBeVisible;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      {
        root: container,
        threshold: [0, 0.22, 0.5],
        rootMargin: '0px -2% 0px -2%',
      }
    );

    cardRefs.current.forEach((card) => {
      if (card) cardObserver.observe(card);
    });

    return () => cardObserver.disconnect();
  }, [enrichedStyles.length]);

  function scrollToStyleIndex(index: number) {
    const clamped = Math.max(0, Math.min(enrichedStyles.length - 1, index));
    const card = cardRefs.current[clamped];
    if (card) {
      card.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
      setActiveIndex(clamped);
    }
  }

  async function handleSaveStyle(styleId: DesignStyleAttribute) {
    setSavingStyleId(styleId);
    try {
      await onToggleStyleInProfile(styleId);
    } finally {
      setSavingStyleId(null);
    }
  }

  const activeStyle = enrichedStyles[activeIndex] ?? enrichedStyles[0];

  return (
    <section
      ref={sectionRef}
      id="design-styles"
      className="bg-styles-gallery border-b border-[#EADFD2] py-10 transition-colors sm:py-14 lg:py-16 dark:border-[#24322D]"
    >
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6">
        {/* Section Header */}
        <div className="flex flex-col justify-between gap-4 border-b border-[#E8DDD0] pb-5 sm:flex-row sm:items-end sm:pb-6 dark:border-[#25332E]">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#C2561A] dark:text-[#FB923C]">
              <Compass className="h-4 w-4 shrink-0" />
              <span>גלריית סגנונות עיצוב · גללו או החליקו למעבר חלק בין הסגנונות</span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-medium text-[#1F2422] text-balance sm:text-3xl dark:text-[#EDF4F0]">
              בחרו את סגנון העיצוב של הבית בגלילה
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#555B58] dark:text-[#A3B5AE]">
              עברו בגלילה בין 6 סגנונות עיצוב מובילים עם צילומי השראה מלאים, פלטת צבעים והתאמה ישירה לסטים ולריהוט בסטודיו.
            </p>
          </div>

          {/* Active Counter & Scroll Arrows */}
          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <div className="flex items-center gap-2 text-xs text-[#555B58] dark:text-[#A3B5AE]">
              <span
                className="font-mono-nums text-base font-bold transition-colors"
                style={{ color: activeStyle.visual.accentHex }}
              >
                0{activeIndex + 1}
              </span>
              <span aria-hidden="true">/</span>
              <span className="font-mono-nums">0{enrichedStyles.length}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#1F2422] dark:text-[#EDF4F0]">
                {activeStyle.labelHebrew}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollToStyleIndex(activeIndex - 1)}
                disabled={activeIndex === 0}
                aria-label="הסגנון הקודם"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#DFD5C8] bg-white text-[#1F2422] transition-all hover:border-[#0F7A5C] hover:bg-[#ECF9F3] hover:text-[#0F7A5C] disabled:opacity-40 dark:border-[#2C3E38] dark:bg-[#17231F] dark:text-[#EDF4F0] dark:hover:border-[#34D399] dark:hover:bg-[#1F312B]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollToStyleIndex(activeIndex + 1)}
                disabled={activeIndex === enrichedStyles.length - 1}
                aria-label="הסגנון הבא"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#DFD5C8] bg-white text-[#1F2422] transition-all hover:border-[#0F7A5C] hover:bg-[#ECF9F3] hover:text-[#0F7A5C] disabled:opacity-40 dark:border-[#2C3E38] dark:bg-[#17231F] dark:text-[#EDF4F0] dark:hover:border-[#34D399] dark:hover:bg-[#1F312B]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Quick Style Selector Strip synced with scroll */}
        <div className="no-scrollbar mt-4 flex items-center gap-2 overflow-x-auto pb-1">
          {enrichedStyles.map((style, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => scrollToStyleIndex(idx)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                  isCurrent
                    ? 'border-transparent text-white shadow-xs'
                    : 'border-[#E3D9CC] bg-white/90 text-[#3F4542] hover:border-[#0F7A5C]/50 hover:text-[#1F2422] dark:border-[#2A3B35] dark:bg-[#16211D] dark:text-[#CBD9D3] dark:hover:border-[#34D399]/60 dark:hover:text-white'
                }`}
                style={isCurrent ? { backgroundColor: style.visual.accentHex } : undefined}
              >
                <span className="flex items-center gap-0.5" aria-hidden="true">
                  {style.swatches.map((hex, sIdx) => (
                    <span
                      key={`${style.id}-mini-${sIdx}`}
                      className="h-2.5 w-2.5 rounded-full border border-black/20"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </span>
                <span>{style.labelHebrew}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Horizontal Scroll-Snap Visual Gallery */}
      <div className="mx-auto mt-4 max-w-[1360px]">
        <div
          ref={scrollerRef}
          aria-label="גלריית סגנונות עיצוב בגלילה"
          className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-4 pt-1 sm:gap-6 sm:px-6 lg:px-10"
        >
          {enrichedStyles.map((style, idx) => {
            const isCurrent = idx === activeIndex;
            const isCardVisible = sectionInView && (Boolean(visibleCards[idx]) || isCurrent);
            const isSaved = savedStyles.includes(style.id);
            const hasImgError = brokenImages[style.id];
            const entryDelayClass =
              !hasInteractedScroll && isCardVisible
                ? idx === 0
                  ? 'delay-0'
                  : idx === 1
                    ? 'delay-75'
                    : idx === 2
                      ? 'delay-150'
                      : 'delay-200'
                : 'delay-0';

            return (
              <article
                key={style.id}
                data-card-index={idx}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                onClick={() => {
                  if (idx !== activeIndex) scrollToStyleIndex(idx);
                }}
                className={`group flex w-[86vw] max-w-[540px] shrink-0 snap-center flex-col overflow-hidden rounded-2xl border bg-white transition-[opacity,transform,box-shadow,border-color] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[opacity,transform] motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:opacity-100 motion-reduce:transition-none sm:w-[440px] lg:w-[500px] dark:bg-[#151F1C] ${entryDelayClass} ${
                  !isCardVisible
                    ? 'translate-y-4 scale-[0.96] border-[#E6DDD1] opacity-0 shadow-none dark:border-[#24342F]'
                    : isCurrent
                      ? 'translate-y-0 scale-100 border-[#0F7A5C]/45 opacity-100 shadow-[0_18px_38px_-14px_rgba(15,122,92,0.24)] dark:border-[#34D399]/50 dark:shadow-[0_20px_42px_-14px_rgba(0,0,0,0.65)]'
                      : 'translate-y-0 scale-[0.985] border-[#E6DDD1] opacity-85 shadow-xs hover:opacity-100 dark:border-[#24342F]'
                }`}
              >
                {/* 4:3 Architectural Interior Photo */}
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFEAE2] dark:bg-[#1D2824]">
                  {!hasImgError ? (
                    <img
                      src={style.visual.image}
                      alt={`סלון מעוצב בסגנון ${style.labelHebrew} (${style.labelEnglish})`}
                      referrerPolicy="no-referrer"
                      loading={idx < 2 ? 'eager' : 'lazy'}
                      onError={() =>
                        setBrokenImages((prev) => ({ ...prev, [style.id]: true }))
                      }
                      className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div
                      className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br p-6 text-center ${style.visual.fallbackGradient}`}
                    >
                      <Sparkles className="h-8 w-8 text-[#1F2422]/40" />
                      <div className="mt-2 font-display text-lg font-medium text-[#1F2422]">
                        {style.labelHebrew}
                      </div>
                    </div>
                  )}

                  {/* Measured Bottom Contrast Scrim */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 pt-14 text-white sm:p-5">
                    <div className="flex items-center gap-2 text-[11px] font-medium text-white/85">
                      <span className="font-mono-nums font-semibold">0{idx + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span>{style.labelEnglish}</span>
                      <span aria-hidden="true">·</span>
                      <span>{style.visual.atmosphereLabel}</span>
                    </div>
                    <h3 className="mt-1 font-display text-xl font-medium leading-tight text-white sm:text-2xl">
                      {style.labelHebrew}
                    </h3>
                    <div className="mt-1 text-xs text-white/85">
                      {style.visual.materialsLine}
                    </div>
                  </div>
                </div>

                {/* Card Details & Live Actions */}
                <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                  <div>
                    {/* Palette Swatches + Live Catalog Count (Unboxed Clean Metadata) */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-medium text-[#555B58] dark:text-[#9EB2AA]">
                          פלטת הסגנון:
                        </span>
                        <div className="flex items-center gap-1">
                          {style.swatches.map((hex, sIdx) => (
                            <span
                              key={`${style.id}-sw-${sIdx}`}
                              title={hex}
                              className="h-4 w-6 rounded-sm border border-black/15 dark:border-white/20"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                          <span
                            title="גוון הדגש"
                            className="h-4 w-4 rounded-sm border border-black/15 dark:border-white/20"
                            style={{ backgroundColor: style.visual.accentHex }}
                          />
                        </div>
                      </div>

                      <div className="font-mono-nums text-[11px] text-[#555B58] dark:text-[#9EB2AA]">
                        {style.matchedSetsCount} סטים · {style.matchedProductsCount} פריטים בקניון
                      </div>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-[#4A504D] sm:text-sm dark:text-[#C5D5CE]">
                      {style.descriptionHebrew}
                    </p>
                  </div>

                  {/* Interactive CTA Footer */}
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#EFEAE2] pt-3.5 dark:border-[#24342F]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onApplyStyleInStudio(style.id, style.topSetId);
                      }}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shadow-xs transition-all hover:brightness-95"
                      style={{ backgroundColor: style.visual.accentHex }}
                    >
                      <span>הדמיה בסגנון זה בסטודיו</span>
                      <ArrowUpLeft className="h-3.5 w-3.5 shrink-0" />
                    </button>

                    <button
                      type="button"
                      disabled={savingStyleId === style.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleSaveStyle(style.id);
                      }}
                      className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                        isSaved
                          ? `${style.visual.accentSoftBg} ${style.visual.accentBorder} text-[#1F2422] dark:border-[#34D399]/50 dark:bg-[#173028] dark:text-[#A7F3D0]`
                          : 'border-[#DCDAD3] bg-white text-[#3F4542] hover:border-[#0F7A5C] hover:text-[#0F7A5C] dark:border-[#2C3E38] dark:bg-[#1A2723] dark:text-[#D5E3DD] dark:hover:border-[#34D399] dark:hover:text-[#34D399]'
                      }`}
                    >
                      {isSaved ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#0F7A5C] dark:text-[#34D399]" />
                          <span>בפרופיל שלי</span>
                        </>
                      ) : (
                        <>
                          <Heart className="h-3.5 w-3.5" />
                          <span>{savingStyleId === style.id ? 'שומר...' : 'שמור סגנון'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Scroll Progress Indicator Bar */}
        <div className="mt-1 flex items-center justify-center gap-2 px-4">
          {enrichedStyles.map((style, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <button
                key={`dot-${style.id}`}
                type="button"
                onClick={() => scrollToStyleIndex(idx)}
                aria-label={`עבור לסגנון ${style.labelHebrew}`}
                className={`h-2 rounded-full transition-all duration-300 ${
                  isCurrent ? 'w-8' : 'w-2 bg-[#D6CEC2] hover:bg-[#B8AEA0] dark:bg-[#2F403A] dark:hover:bg-[#455C54]'
                }`}
                style={isCurrent ? { backgroundColor: style.visual.accentHex } : undefined}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
};
