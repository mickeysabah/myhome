import React, { useState } from 'react';
import { Bell, Heart, TrendingDown, PackageCheck, CheckCheck, X, Trash2 } from 'lucide-react';
import type { DesignSet, FavoriteEntry, Product, ResidentNotification } from '../types';

interface FavoritesAndNotificationsProps {
  isOpen: boolean;
  onClose: () => void;
  favorites: FavoriteEntry[];
  notifications: ResidentNotification[];
  products: Product[];
  designSets: DesignSet[];
  onToggleFavorite: (kind: 'product' | 'set', itemId: string) => Promise<void>;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onNavigateToSection: (sectionId: string) => void;
}

export const FavoritesAndNotifications: React.FC<FavoritesAndNotificationsProps> = ({
  isOpen,
  onClose,
  favorites,
  notifications,
  products,
  designSets,
  onToggleFavorite,
  onMarkRead,
  onMarkAllRead,
  onNavigateToSection,
}) => {
  const [activeTab, setActiveTab] = useState<'notifications' | 'favorites'>('notifications');

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="התראות וסטים אהובים"
    >
      <div className="flex h-full w-full max-w-md flex-col border-r border-[#D6D1C7] bg-[#F7F4ED] shadow-2xl">
        {/* Minimalist Header */}
        <div className="flex items-center justify-between border-b border-[#E6E5E0] bg-white px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-medium text-[#222222]">התראות ומועדפים</h2>
            <p className="mt-0.5 text-xs text-[#595959]">
              מעקב ירידות מחיר וחזרה למלאי בסטים האהובים
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary h-9 w-9 p-0"
            aria-label="סגור מרכז התראות"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="grid grid-cols-2 gap-1 border-b border-[#E6E5E0] bg-[#EAE5DA] p-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium whitespace-nowrap transition-all ${
              activeTab === 'notifications'
                ? 'bg-white text-[#1E6B4F] shadow-xs'
                : 'text-[#595959] hover:text-[#222222]'
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            <span>התראות ({unreadCount > 0 ? `${unreadCount} חדשות` : notifications.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('favorites')}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium whitespace-nowrap transition-all ${
              activeTab === 'favorites'
                ? 'bg-white text-[#1E6B4F] shadow-xs'
                : 'text-[#595959] hover:text-[#222222]'
            }`}
          >
            <Heart className="h-3.5 w-3.5" />
            <span>סטים ופריטים אהובים ({favorites.length})</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'notifications' ? (
            <div className="space-y-3">
              {unreadCount > 0 && (
                <div className="flex items-center justify-between border-b border-[#E6E5E0] pb-3">
                  <span className="text-xs font-medium text-[#1E6B4F]">
                    {unreadCount} התראות ממתינות לקריאה
                  </span>
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#2D6A4F] transition-colors hover:bg-[#EEF6F1]"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>סמן הכל כנקרא</span>
                  </button>
                </div>
              )}

              {notifications.length === 0 ? (
                <div className="rounded-xl border border-[#E6E5E0] bg-white p-8 text-center shadow-2xs">
                  <Bell className="mx-auto h-6 w-6 text-[#1E6B4F]/60" />
                  <p className="mt-3 text-sm font-medium text-[#222222]">אין התראות עדיין</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#595959]">
                    סמן סטים או פריטים בלב כדי לקבל התראה אוטומטית כאשר מחיר יורד או פריט חוזר למלאי.
                  </p>
                </div>
              ) : (
                notifications.map((notif) => {
                  const isPriceDrop = notif.type === 'price_drop';
                  return (
                    <div
                      key={notif.id}
                      className={`rounded-xl border p-4 shadow-2xs transition-colors ${
                        notif.isRead
                          ? 'border-[#E6E5E0] bg-white/80'
                          : isPriceDrop
                            ? 'border-[#D9A760] bg-[#FDF7ED]'
                            : 'border-[#7FB395] bg-[#EEF6F1]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          {isPriceDrop ? (
                            <TrendingDown className="h-4 w-4 text-[#B45309]" />
                          ) : (
                            <PackageCheck className="h-4 w-4 text-[#2D6A4F]" />
                          )}
                          <span className={isPriceDrop ? 'text-[#B45309]' : 'text-[#2D6A4F]'}>
                            {isPriceDrop ? 'ירידת מחיר' : 'חזרה למלאי'}
                          </span>
                          <span className="text-[#8B969C]" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-normal text-[#595959]">{notif.storeName}</span>
                        </div>

                        {!notif.isRead && (
                          <button
                            type="button"
                            onClick={() => onMarkRead(notif.id)}
                            className="text-[11px] font-medium text-[#1E6B4F] hover:underline whitespace-nowrap"
                          >
                            סמן כנקרא
                          </button>
                        )}
                      </div>

                      <p className="mt-2 text-sm leading-relaxed text-[#222222]">{notif.message}</p>

                      <div className="mt-3 flex items-center justify-between border-t border-black/5 pt-2.5 text-xs text-[#595959]">
                        <span>{new Date(notif.createdAt).toLocaleString('he-IL')}</span>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateToSection('mall-stores');
                          }}
                          className="font-medium text-[#1E6B4F] hover:underline"
                        >
                          עבור לפריט בחנות
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {favorites.length === 0 ? (
                <div className="rounded-xl border border-[#E6E5E0] bg-white p-8 text-center shadow-2xs">
                  <Heart className="mx-auto h-6 w-6 text-[#B45309]/70" />
                  <p className="mt-3 text-sm font-medium text-[#222222]">רשימת המועדפים ריקה</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#595959]">
                    שמור סטים מומלצים או פריטים מהקניון למעקב אוטומטי אחר ירידות מחיר ומלאי.
                  </p>
                </div>
              ) : (
                favorites.map((fav) => {
                  const currentSet =
                    fav.kind === 'set' ? designSets.find((s) => s.id === fav.itemId) : undefined;
                  const currentProd =
                    fav.kind === 'product' ? products.find((p) => p.id === fav.itemId) : undefined;

                  const currentPrice = currentSet
                    ? currentSet.totalPrice
                    : currentProd
                      ? currentProd.price
                      : fav.savedPrice;
                  const priceDropped = currentPrice < fav.savedPrice;

                  const currentStock = currentSet
                    ? Math.min(
                        ...currentSet.items.map(
                          (it) => products.find((p) => p.id === it.productId)?.stock ?? 1
                        )
                      )
                    : currentProd
                      ? currentProd.stock
                      : fav.savedStock;

                  return (
                    <div key={fav.id} className="rounded-xl border border-[#E6E5E0] bg-white p-4 shadow-2xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-[#1E6B4F]">
                            {fav.kind === 'set' ? 'סט ריהוט וחומרים' : 'פריט מהקניון'}
                          </div>
                          <div className="mt-0.5 text-sm font-semibold text-[#222222]">
                            {fav.itemName}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(fav.kind, fav.itemId)}
                          className="rounded-lg p-1.5 text-[#8B969C] transition-colors hover:bg-[#FFF4F1] hover:text-[#9A3412]"
                          aria-label={`הסר את ${fav.itemName} מהמועדפים`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0ECE4] pt-2.5 text-xs">
                        <div>
                          <span className="text-[#595959]">מחיר נוכחי: </span>
                          <span className="font-mono-nums font-semibold text-[#222222]">
                            ₪{currentPrice.toLocaleString('he-IL')}
                          </span>
                          {priceDropped && (
                            <span className="mr-2 font-mono-nums text-[#B45309]">
                              (ירד מ-₪{fav.savedPrice.toLocaleString('he-IL')})
                            </span>
                          )}
                        </div>

                        <span
                          className={`font-medium ${
                            currentStock > 0 ? 'text-[#2D6A4F]' : 'text-[#B45309]'
                          }`}
                        >
                          {currentStock > 0 ? `במלאי (${currentStock})` : 'אזל זמנית · במעקב'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
