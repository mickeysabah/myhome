import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  Building2,
  Home,
  ArrowLeftRight,
  LogOut,
  Store as StoreIcon,
  ShoppingBag,
  KeyRound,
} from 'lucide-react';
import type { Apartment, AuthUser, Store, UserRole } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  apartments: Apartment[];
  stores: Store[];
  onAuthenticated: (token: string, user: AuthUser) => void;
  currentUser?: AuthUser | null;
  recentAccounts?: AuthUser[];
  onLogout?: () => void;
  initialTab?: 'login' | 'register' | 'contractor_admin';
  initialRole?: UserRole;
}

export function getRoleLabelHebrew(role: UserRole): string {
  if (role === 'contractor') return 'קבלן';
  if (role === 'supplier') return 'ספק / בעל חנות';
  if (role === 'guest_shopper') return 'לקוח מזדמן';
  return 'דייר';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  apartments,
  stores,
  onAuthenticated,
  currentUser = null,
  recentAccounts = [],
  onLogout,
  initialTab,
  initialRole,
}) => {
  const [tab, setTab] = useState<'login' | 'register' | 'contractor_admin'>(initialTab ?? 'login');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>(initialRole ?? 'resident');
  const [apartmentId, setApartmentId] = useState(apartments[0]?.id ?? 'apt-12b');
  const [companyName, setCompanyName] = useState('אביב בנייה ויזמות');
  const [supplierKind, setSupplierKind] = useState<'store_owner' | 'professional'>('store_owner');
  const [selectedStoreId, setSelectedStoreId] = useState(stores[0]?.id ?? 'store-furniture');
  const [profession, setProfession] = useState('מעצב פנים / נגר');
  const [guestName, setGuestName] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminName, setAdminName] = useState('');
  const [contractorStatus, setContractorStatus] = useState<{
    contractorAdminClaimed: boolean;
    envPasscodeConfigured: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setPassword('');
    setAdminPasscode('');
    if (initialTab) setTab(initialTab);
    if (initialRole) setRole(initialRole);
    if (currentUser) {
      setIdentifier('');
      setEmail('');
    }
    if (stores.length > 0 && !stores.some((s) => s.id === selectedStoreId)) {
      setSelectedStoreId(stores[0].id);
    }
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((data) => setContractorStatus(data))
      .catch(() => {});
  }, [isOpen, currentUser, stores, selectedStoreId, initialTab, initialRole]);

  if (!isOpen) return null;

  const otherRecentAccounts = recentAccounts.filter((acc) => acc.id !== currentUser?.id);

  const needsFirstRunClaim =
    contractorStatus !== null &&
    !contractorStatus.contractorAdminClaimed &&
    !contractorStatus.envPasscodeConfigured;

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, email: identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'שגיאה בהתחברות');
      onAuthenticated(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בהתחברות');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickGuestEntry() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/guest-shopper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: guestName.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'שגיאה בכניסה לקניון הווירטואלי');
      onAuthenticated(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בכניסה לקניון הווירטואלי');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          password,
          role,
          apartmentId: role === 'resident' ? apartmentId : undefined,
          companyName: role === 'contractor' || role === 'supplier' ? companyName : undefined,
          storeId: role === 'supplier' && supplierKind === 'store_owner' ? selectedStoreId : undefined,
          profession:
            role === 'supplier'
              ? supplierKind === 'store_owner'
                ? 'בעל חנות בקניון'
                : profession
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'שגיאה ביצירת חשבון');
      onAuthenticated(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה ביצירת חשבון');
    } finally {
      setLoading(false);
    }
  }

  async function handleContractorAdminSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = needsFirstRunClaim
        ? '/api/auth/claim-contractor-admin'
        : '/api/auth/contractor-admin-login';
      const body = needsFirstRunClaim
        ? { name: adminName, companyName, passcode: adminPasscode }
        : { passcode: adminPasscode };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'שגיאה בכניסת קבלן');
      onAuthenticated(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בכניסת קבלן');
    } finally {
      setLoading(false);
    }
  }

  function handleSelectRecentAccount(acc: AuthUser) {
    setError(null);
    setPassword('');
    setAdminPasscode('');
    if (acc.email === 'contractor-admin@myhome.local') {
      setTab('contractor_admin');
    } else if (acc.role === 'guest_shopper') {
      setGuestName(acc.name);
    } else {
      setTab('login');
      setIdentifier(acc.email.endsWith('@resident.myhome.local') ? acc.name : acc.email);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="כניסה והחלפת משתמש ב-myhome"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-[#DCD5C8] bg-[#FCFBF8] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E6E0D4] pb-4">
          <div>
            <h2 className="font-display text-xl font-medium text-[#222222]">
              {currentUser ? 'החלפת משתמש במערכת' : 'כניסה למערכת myhome'}
            </h2>
            <p className="mt-0.5 text-xs text-[#595959]">
              גישה מותאמת לדיירים (בזיהוי מהקבלן), ספקים ובעלי חנויות, לקוחות מזדמנים וקבלנים
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary h-10 w-10 p-0"
            aria-label="סגור חלון התחברות"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {currentUser && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#C9D8DC] bg-[#EDF5F1] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-[#222222]">
              <ArrowLeftRight className="h-4 w-4 text-[#0D4A59]" />
              <span>
                מחובר כעת: <strong>{currentUser.name}</strong> ({getRoleLabelHebrew(currentUser.role)}
                {currentUser.storeName ? ` · ${currentUser.storeName}` : ''})
              </span>
            </div>
            {onLogout && (
              <button
                type="button"
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-medium text-[#9A3412] transition-colors hover:border-[#9A3412] hover:bg-[#FFF4F1]"
              >
                <LogOut className="h-3 w-3" />
                <span>התנתק לחלוטין</span>
              </button>
            )}
          </div>
        )}

        {/* Quick 1-click Casual Virtual Mall Shopper Entry */}
        <div className="mt-4 rounded-xl border border-[#DFC7A0] bg-gradient-to-l from-[#FDF7ED] to-[#FAF4E8] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#B45309]/12 text-[#92400E]">
                <ShoppingBag className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-[#222222]">לקוח מזדמן לקניון הווירטואלי?</div>
                <p className="text-[11px] text-[#595959]">
                  סייר בחנויות, גרור רהיטים מאיקאה ובצע הזמנות ללא שיוך לפרויקט קבלן
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="שמך (אופציונלי)"
                className="w-32 rounded-lg border border-[#D9C7A7] bg-white px-2.5 py-1.5 text-xs text-[#222222] outline-none focus:border-[#B45309]"
              />
              <button
                type="button"
                disabled={loading}
                onClick={handleQuickGuestEntry}
                className="btn-warm px-3.5 py-1.5 text-xs whitespace-nowrap"
              >
                כניסה מהירה לקניון
              </button>
            </div>
          </div>
        </div>

        {otherRecentAccounts.length > 0 && (
          <div className="mt-4 rounded-lg border border-[#E6E0D4] bg-white p-3">
            <div className="mb-2 text-[11px] font-semibold text-[#595959]">
              חשבונות מהשימוש האחרון (לבחירה מהירה):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {otherRecentAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => handleSelectRecentAccount(acc)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F7] px-2.5 py-1.5 text-xs font-medium text-[#222222] transition-colors hover:border-[#0D4A59] hover:bg-[#EDF5F1] hover:text-[#0D4A59]"
                >
                  <span>{acc.name}</span>
                  <span className="text-[11px] text-[#595959]">({getRoleLabelHebrew(acc.role)})</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 grid grid-cols-3 gap-1 rounded-lg border border-[#E2DCD0] bg-[#EFECE4] p-1">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError(null);
            }}
            className={`rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-all ${
              tab === 'login' ? 'bg-white text-[#0D4A59] shadow-xs' : 'text-[#595959] hover:text-[#222222]'
            }`}
          >
            כניסת דייר / משתמש
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError(null);
            }}
            className={`rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-all ${
              tab === 'register' ? 'bg-white text-[#0D4A59] shadow-xs' : 'text-[#595959] hover:text-[#222222]'
            }`}
          >
            הרשמה חדשה
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('contractor_admin');
              setError(null);
            }}
            className={`rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-all ${
              tab === 'contractor_admin'
                ? 'bg-white text-[#0D4A59] shadow-xs'
                : 'text-[#595959] hover:text-[#222222]'
            }`}
          >
            קבלן ראשי
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-[#E5A99C] bg-[#FFF4F1] px-4 py-3 text-sm text-[#9A3412]">
            {error}
          </div>
        )}

        {tab === 'login' && (
          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-[#D4E2E6] bg-[#F4FAF7] px-3.5 py-2.5 text-xs text-[#333333]">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#0D4A59]" />
              <span>
                <strong>דיירים בפרויקט קבלן:</strong> הזינו את <strong>שם הדייר</strong> (או האימייל) ואת <strong>הסיסמה שנמסרה מהקבלן</strong> כדי להיכנס ישירות לדירה ולתוכנית שלכם.
              </span>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#333333]">
                שם דייר (מהקבלן) או אימייל
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="לדוגמה: משפחת כהן או name@example.com"
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-sm text-[#222222] outline-none transition-colors focus:border-[#0D4A59]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#333333]">סיסמה</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="הסיסמה שנמסרה מהקבלן או סיסמת החשבון"
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-sm text-[#222222] outline-none transition-colors focus:border-[#0D4A59]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full px-4 py-2.5 text-sm"
            >
              {loading ? 'מזהה משתמש ומתחבר...' : 'כניסה למערכת'}
            </button>
          </form>
        )}

        {tab === 'register' && (
          <form onSubmit={handleRegister} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRole('resident')}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-all ${
                  role === 'resident'
                    ? 'border-[#0D4A59] bg-[#0D4A59]/8 text-[#0D4A59] shadow-xs'
                    : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#0D4A59]'
                }`}
              >
                <Home className="h-4 w-4" />
                <span>דייר / רוכש דירה</span>
              </button>
              <button
                type="button"
                onClick={() => setRole('supplier')}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-all ${
                  role === 'supplier'
                    ? 'border-[#0D4A59] bg-[#0D4A59]/8 text-[#0D4A59] shadow-xs'
                    : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#0D4A59]'
                }`}
              >
                <StoreIcon className="h-4 w-4" />
                <span>ספק / בעל חנות / בעל מקצוע</span>
              </button>
              <button
                type="button"
                onClick={() => setRole('guest_shopper')}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-all ${
                  role === 'guest_shopper'
                    ? 'border-[#0D4A59] bg-[#0D4A59]/8 text-[#0D4A59] shadow-xs'
                    : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#0D4A59]'
                }`}
              >
                <ShoppingBag className="h-4 w-4" />
                <span>לקוח מזדמן לקניון</span>
              </button>
              <button
                type="button"
                onClick={() => setRole('contractor')}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-all ${
                  role === 'contractor'
                    ? 'border-[#0D4A59] bg-[#0D4A59]/8 text-[#0D4A59] shadow-xs'
                    : 'border-[#DCDAD3] bg-white text-[#595959] hover:border-[#0D4A59]'
                }`}
              >
                <Building2 className="h-4 w-4" />
                <span>קבלן / מנהל שינויים</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#333333]">שם מלא</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="לדוגמה: דנה כהן"
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#333333]">אימייל</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
                />
              </div>
            </div>

            {role === 'resident' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#333333]">שיוך לדירה בפרויקט</label>
                <select
                  value={apartmentId}
                  onChange={(e) => setApartmentId(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
                >
                  {apartments.map((apt) => (
                    <option key={apt.id} value={apt.id}>
                      {apt.title} ({apt.type === 'contractor' ? 'מקבלן' : 'שיפוץ'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {role === 'supplier' && (
              <div className="space-y-3 rounded-lg border border-[#E2DCD0] bg-[#FAF9F7] p-3.5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSupplierKind('store_owner')}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                      supplierKind === 'store_owner'
                        ? 'border-[#0D4A59] bg-white text-[#0D4A59]'
                        : 'border-[#DCDAD3] text-[#595959]'
                    }`}
                  >
                    בעל חנות בקניון
                  </button>
                  <button
                    type="button"
                    onClick={() => setSupplierKind('professional')}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                      supplierKind === 'professional'
                        ? 'border-[#0D4A59] bg-white text-[#0D4A59]'
                        : 'border-[#DCDAD3] text-[#595959]'
                    }`}
                  >
                    בעל מקצוע עצמאי
                  </button>
                </div>

                {supplierKind === 'store_owner' ? (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#333333]">בחר את החנות לניהול</label>
                    <select
                      value={selectedStoreId}
                      onChange={(e) => setSelectedStoreId(e.target.value)}
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
                    >
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.category})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#333333]">תחום התמחות</label>
                      <input
                        type="text"
                        required
                        value={profession}
                        onChange={(e) => setProfession(e.target.value)}
                        placeholder="נגר / חשמלאי / רצף / מעצב פנים"
                        className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#333333]">שם העסק</label>
                      <input
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="שם הסטודיו / העסק"
                        className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {role === 'contractor' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#333333]">שם חברת הביצוע / קבלן</label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#333333]">סיסמה (לפחות 6 תווים)</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full px-4 py-2.5 text-sm"
            >
              {loading ? 'יוצר חשבון...' : 'צור חשבון והתחבר'}
            </button>
          </form>
        )}

        {tab === 'contractor_admin' && (
          <form onSubmit={handleContractorAdminSubmit} className="mt-5 space-y-4">
            <div className="rounded-lg border border-[#D5E2E5] bg-[#EDF5F1] p-3.5 text-xs leading-relaxed text-[#333333]">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#222222]">
                <ShieldCheck className="h-4 w-4 text-[#0D4A59]" />
                <span>
                  {needsFirstRunClaim
                    ? 'הגדרה ראשונית של חשבון הקבלן הראשי'
                    : 'גישת קבלן ראשי ומנהל שינויי דיירים'}
                </span>
              </div>
              {needsFirstRunClaim
                ? 'טרם הוגדרה סיסמת מנהל קבלן בשרת. הגדר כעת סיסמה ראשונית כדי לטעון תוכניות דירות, להקצות גישה לרוכשים ולנהל תקציבים.'
                : 'הזן את סיסמת הקבלן הראשי כדי לטעון תוכניות דירות, להנפיק שם וסיסמה לרוכשים ולאשר רכש.'}
            </div>

            {needsFirstRunClaim && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#333333]">שם מנהל הפרויקט</label>
                  <input
                    type="text"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="אביב כהן"
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#333333]">שם חברת הקבלן</label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#333333]">
                {needsFirstRunClaim ? 'בחר סיסמת קבלן ראשי (לפחות 6 תווים)' : 'סיסמת קבלן ראשי'}
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={adminPasscode}
                onChange={(e) => setAdminPasscode(e.target.value)}
                placeholder="הזן סיסמה מאובטחת"
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-sm text-[#222222] outline-none focus:border-[#0D4A59]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full px-4 py-2.5 text-sm"
            >
              {loading
                ? 'מאמת...'
                : needsFirstRunClaim
                  ? 'הגדר סיסמה והיכנס כקבלן ראשי'
                  : 'כניסה לפורטל הקבלנים'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
