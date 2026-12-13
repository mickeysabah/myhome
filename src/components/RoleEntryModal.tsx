import React, { useState } from 'react';
import { ArrowLeft, ShoppingBag, Store as StoreIcon } from 'lucide-react';

interface RoleEntryModalProps {
  isOpen: boolean;
  onSelectBuyer: (openLogin?: boolean) => void;
  onSelectSupplier: () => void;
}

export const RoleEntryModal: React.FC<RoleEntryModalProps> = ({
  isOpen,
  onSelectBuyer,
  onSelectSupplier,
}) => {
  const [selectedRole, setSelectedRole] = useState<'buyer' | 'supplier'>('buyer');

  if (!isOpen) return null;

  const isBuyer = selectedRole === 'buyer';

  function handleContinue() {
    if (isBuyer) {
      onSelectBuyer(false);
    } else {
      onSelectSupplier();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181C1A]/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-entry-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E2E0D8] bg-[#FCFBF8] p-5 shadow-2xl sm:p-8">
        <div className="text-center">
          <div className="text-xs font-semibold tracking-wide text-[#1E6B4F]">
            myhome · קניון עיצוב הבית
          </div>
          <h2
            id="role-entry-title"
            className="font-display mt-2 text-2xl font-medium text-[#222222] text-balance"
          >
            ברוכים הבאים ל-myhome
          </h2>
        </div>

        {/* Smart Segmented Role Selector Button */}
        <div className="mt-6">
          <div
            role="radiogroup"
            aria-label="בחירת סוג משתמש: רוכש או ספק"
            className="relative grid grid-cols-2 rounded-xl border border-[#D8D6CE] bg-[#F1EFE9] p-1.5"
          >
            {/* Sliding Active Pill Indicator */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute top-1.5 bottom-1.5 w-[calc(50%-6px)] rounded-lg bg-[#1E6B4F] shadow-sm transition-transform duration-200 ease-out ${
                isBuyer ? 'right-1.5 translate-x-0' : 'right-1.5 -translate-x-full'
              }`}
            />

            <button
              type="button"
              role="radio"
              aria-checked={isBuyer}
              onClick={() => setSelectedRole('buyer')}
              className={`relative z-10 flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold whitespace-nowrap transition-colors duration-200 ${
                isBuyer ? 'text-white' : 'text-[#444440] hover:text-[#222222]'
              }`}
            >
              <ShoppingBag className="h-4 w-4 shrink-0" />
              <span>רוכש</span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={!isBuyer}
              onClick={() => setSelectedRole('supplier')}
              className={`relative z-10 flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold whitespace-nowrap transition-colors duration-200 ${
                !isBuyer ? 'text-white' : 'text-[#444440] hover:text-[#222222]'
              }`}
            >
              <StoreIcon className="h-4 w-4 shrink-0" />
              <span>ספק</span>
            </button>
          </div>

          {/* Dynamic Contextual Description for Selected Mode */}
          <div className="mt-4 rounded-xl border border-[#E6E4DC] bg-white px-5 py-4 text-right">
            <div className="text-sm font-semibold text-[#222222]">
              {isBuyer ? 'חוויית עיצוב ורכישה לבית' : 'פורטל ניהול לחנויות וספקים'}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#595959]">
              {isBuyer
                ? 'עיינו בקטלוג החנויות, התאימו ריהוט לתמונת החדר בסטודיו, תכננו חדרים והזמינו פריטים וסטים לפי תקציב.'
                : 'נהלו את קטלוג החנות, העלו קבצי מלאי (CSV), בצעו עריכה קבוצתית של מחירים ומלאי ועקבו אחר דשבורד הביצועים.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleContinue}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E6B4F] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#16533D]"
          >
            <span>{isBuyer ? 'כניסה כרוכש' : 'כניסה כספק'}</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex items-center justify-center border-t border-[#EAE8E1] pt-4 text-xs text-[#595959]">
          <button
            type="button"
            onClick={() => onSelectBuyer(true)}
            className="font-medium text-[#222222] underline-offset-4 hover:text-[#1E6B4F] hover:underline"
          >
            כבר יש לי חשבון דייר או קבלן · התחברות
          </button>
        </div>
      </div>
    </div>
  );
};
