import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { readDb, mutateDb } from './server/db.ts';
import {
  hashPassword,
  verifyPassword,
  verifyPasscodeAgainstEnv,
  signAuthToken,
  verifyAuthToken,
  toPublicUser,
  requireAuth,
  requireContractor,
  requireSupplierOrContractor,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  analyzeRoomForStyleMatch,
  analyzeRoomForVisualization,
  auditRoomLayoutSpatial,
  detectFloorPlanStyleAndSuggestions,
  discoverRealStoreProducts,
  generateFloorPlanFromImage,
  measureFloorPlanImage,
  runGoogleSearchGroundedInsight,
} from './server/gemini.ts';
import type {
  AnnotationPresenceUser,
  Apartment,
  ChangeStatus,
  DesignProfile,
  DesignSet,
  DesignStyleAttribute,
  ElectricalAnnotationKind,
  FavoriteEntry,
  FloorPlanAnnotation,
  FloorPlanOpening,
  FloorPlanPlacedItem,
  FloorPlanSpec,
  GuestOrder,
  HomeInventoryItem,
  InventoryPerformanceActivityItem,
  InventoryPerformanceReport,
  InventoryPerformanceTrendPoint,
  InventoryStatus,
  JsonImportSummary,
  LightingPreset,
  MaterialPreference,
  PalettePreference,
  PlannerPlacementEvent,
  ProcurementStatus,
  Product,
  ProjectMilestone,
  ProjectMilestoneAudience,
  ProjectMilestoneCategory,
  ProjectMilestoneStatus,
  ProjectMode,
  ResidentAccessMode,
  ResidentNotification,
  RoomType,
  Store,
  StoreCategory,
  SupplierProductPerformance,
  UserRole,
  VisualizationResult,
} from './src/types.ts';
import {
  ALLOWED_DESIGN_STYLES,
  ALLOWED_MATERIAL_PREFERENCES,
  ALLOWED_PALETTE_PREFERENCES,
  isDesignProfileActive,
  preFilterStudioCatalog,
} from './src/utils/designProfile.ts';

function sanitizeDesignProfile(raw: unknown): DesignProfile | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;

  const styles = Array.isArray(obj.styles)
    ? Array.from(
        new Set(
          obj.styles.filter(
            (s): s is DesignStyleAttribute =>
              typeof s === 'string' && ALLOWED_DESIGN_STYLES.includes(s as DesignStyleAttribute)
          )
        )
      ).slice(0, 4)
    : [];

  const palettePreference =
    typeof obj.palettePreference === 'string' &&
    ALLOWED_PALETTE_PREFERENCES.includes(obj.palettePreference as PalettePreference)
      ? (obj.palettePreference as PalettePreference)
      : undefined;

  const preferredMaterials = Array.isArray(obj.preferredMaterials)
    ? Array.from(
        new Set(
          obj.preferredMaterials.filter(
            (m): m is MaterialPreference =>
              typeof m === 'string' &&
              ALLOWED_MATERIAL_PREFERENCES.includes(m as MaterialPreference)
          )
        )
      ).slice(0, 5)
    : [];

  const preferredRoomType =
    obj.preferredRoomType === 'living' ||
    obj.preferredRoomType === 'kitchen' ||
    obj.preferredRoomType === 'bedroom' ||
    obj.preferredRoomType === 'bathroom'
      ? (obj.preferredRoomType as RoomType)
      : undefined;

  const preferredLighting =
    obj.preferredLighting === 'morning_east' ||
    obj.preferredLighting === 'noon_south' ||
    obj.preferredLighting === 'sunset_west' ||
    obj.preferredLighting === 'warm_evening'
      ? (obj.preferredLighting as LightingPreset)
      : undefined;

  const notes =
    typeof obj.notes === 'string' && obj.notes.trim()
      ? obj.notes.trim().slice(0, 240)
      : undefined;

  const candidate: DesignProfile = {
    styles,
    palettePreference,
    preferredMaterials,
    preferredRoomType,
    preferredLighting,
    notes,
    updatedAt: new Date().toISOString(),
  };

  if (
    styles.length === 0 &&
    !palettePreference &&
    preferredMaterials.length === 0 &&
    !notes &&
    !preferredRoomType &&
    !preferredLighting
  ) {
    return undefined;
  }

  return candidate;
}

const ALLOWED_MILESTONE_CATEGORIES: ProjectMilestoneCategory[] = [
  'construction',
  'tenant_deadline',
  'delivery',
  'inspection',
  'handover',
];
const ALLOWED_MILESTONE_AUDIENCES: ProjectMilestoneAudience[] = ['both', 'resident', 'contractor'];
const ALLOWED_MILESTONE_STATUSES: ProjectMilestoneStatus[] = ['scheduled', 'in_progress', 'completed', 'delayed'];

function escapeIcsText(input: string): string {
  return String(input ?? '')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .slice(0, 1000);
}

function formatIcsLocalStamp(dateStr: string, timeStr?: string): string {
  const cleanDate = dateStr.replace(/-/g, '');
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) {
    return `${cleanDate}T090000`;
  }
  const [hh, mm] = timeStr.split(':');
  return `${cleanDate}T${hh}${mm}00`;
}

function buildIcsFeedForApartment(
  apartment: Apartment,
  milestones: ProjectMilestone[],
  audienceFilter?: string
): string {
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const categoryLabelHe: Record<ProjectMilestoneCategory, string> = {
    construction: 'אבן דרך בבנייה',
    tenant_deadline: 'מועד הגשה לדייר',
    delivery: 'אספקה והתקנה',
    inspection: 'ביקורת שטח',
    handover: 'מסירת דירה',
  };

  const filtered = milestones.filter((m) => {
    if (m.apartmentId !== apartment.id) return false;
    if (audienceFilter === 'resident') return m.audience === 'resident' || m.audience === 'both';
    if (audienceFilter === 'contractor') return m.audience === 'contractor' || m.audience === 'both';
    return true;
  });

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//myhome//Integrated Project Calendar//HE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`myhome · ${apartment.title}`)}`,
    'X-WR-TIMEZONE:Asia/Jerusalem',
  ];

  for (const m of filtered) {
    const startClock = m.startTime && /^\d{2}:\d{2}$/.test(m.startTime) ? m.startTime : '09:00';
    const [sh, sm] = startClock.split(':').map(Number);
    const defaultEndClock = `${String(Math.min(23, sh + 1)).padStart(2, '0')}:${String(sm).padStart(2, '0')}`;
    const dtStart = formatIcsLocalStamp(m.date, startClock);
    const dtEnd = formatIcsLocalStamp(m.date, m.endTime || defaultEndClock);
    const statusIcs =
      m.status === 'completed' ? 'CONFIRMED' : m.status === 'delayed' ? 'TENTATIVE' : 'CONFIRMED';
    const descParts = [
      m.description,
      `קטגוריה: ${categoryLabelHe[m.category] ?? m.category}`,
      `פרויקט: ${apartment.projectName} (${apartment.title})`,
      m.residentConfirmed ? 'סטטוס דייר: מאושר ומוכן' : '',
    ].filter(Boolean);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${escapeIcsText(`${m.id}@myhome.app`)}`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;TZID=Asia/Jerusalem:${dtStart}`);
    lines.push(`DTEND;TZID=Asia/Jerusalem:${dtEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(`[${categoryLabelHe[m.category]}] ${m.title}`)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    if (m.location) {
      lines.push(`LOCATION:${escapeIcsText(m.location)}`);
    }
    lines.push(`CATEGORIES:${escapeIcsText(categoryLabelHe[m.category])}`);
    lines.push(`STATUS:${statusIcs}`);
    const reminderHrs = Number.isFinite(m.reminderHours) && m.reminderHours > 0 ? Math.min(168, Math.round(m.reminderHours)) : 24;
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`TRIGGER:-PT${reminderHrs}H`);
    lines.push(`DESCRIPTION:${escapeIcsText(`תזכורת myhome: ${m.title}`)}`);
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

const ALLOWED_STORE_CATEGORIES: StoreCategory[] = [
  'ריהוט וחדרי שינה',
  'מטבחים ונגרות',
  'ריצוף וחיפוי',
  'תאורה',
  'דלתות וחלונות',
  'רשתות וכל-בו לבית',
];

function sanitizeSafeUrl(value: unknown, allowDataImage = false): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/src/assets/images/')) return trimmed.slice(0, 300);
  if (allowDataImage && /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    if (trimmed.length <= 8 * 1024 * 1024) return trimmed;
    return undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function resolveServerPort(): number {
  const portFlagIdx = process.argv.findIndex((arg) => arg === '--port' || arg === '-p');
  if (portFlagIdx >= 0 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  const portEqArg = process.argv.find((arg) => arg.startsWith('--port='));
  if (portEqArg) {
    const cliPort = Number(portEqArg.slice('--port='.length));
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number(process.env.PORT);
  if (process.env.NODE_ENV === 'production') {
    return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
  }
  // In AI Studio dev containers, nginx listens on 8080 and proxies to the dev server on 3000.
  if (Number.isFinite(envPort) && envPort > 0 && envPort !== 8080) {
    return envPort;
  }
  return 3000;
}

function resolveServerHost(): string {
  const hostFlagIdx = process.argv.findIndex((arg) => arg === '--host');
  if (hostFlagIdx >= 0 && process.argv[hostFlagIdx + 1]) {
    return process.argv[hostFlagIdx + 1];
  }
  const hostEqArg = process.argv.find((arg) => arg.startsWith('--host='));
  if (hostEqArg) {
    return hostEqArg.slice('--host='.length);
  }
  return '0.0.0.0';
}

const PORT = resolveServerPort();
const HOST = resolveServerHost();
const ASSETS_IMAGES_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');

async function loadImageInput(
  imageDataUrl?: string,
  sampleImagePath?: string
): Promise<{ base64: string; mimeType: string }> {
  if (typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/')) {
    const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(imageDataUrl);
    if (!match) {
      throw new Error('פורמט התמונה אינו נתמך. אנא העלה קובץ PNG, JPG או WEBP.');
    }
    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const base64 = match[2];
    if (base64.length > 10 * 1024 * 1024) {
      throw new Error('התמונה גדולה מדי (מעל 7MB). אנא הקטן את הקובץ ונסה שוב.');
    }
    return { base64, mimeType };
  }

  if (typeof sampleImagePath === 'string' && sampleImagePath.startsWith('/src/assets/images/')) {
    const fileName = path.basename(sampleImagePath);
    const resolved = path.resolve(ASSETS_IMAGES_DIR, fileName);
    if (!resolved.startsWith(ASSETS_IMAGES_DIR + path.sep)) {
      throw new Error('נתיב תמונת הדוגמה אינו תקין.');
    }
    const buf = await fs.readFile(resolved);
    const ext = path.extname(fileName).toLowerCase();
    const mimeType = ext === '.png' ? 'image/png' : 'image/jpeg';
    return { base64: buf.toString('base64'), mimeType };
  }

  throw new Error('יש לבחור סקיצה/תמונה לדוגמה או להעלות קובץ תמונה של הדירה.');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  // Ensure DB is initialized on boot
  await readDb();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'myhome' });
  });

  app.get('/api/mall', async (_req, res) => {
    try {
      const db = await readDb();
      res.json({
        stores: db.stores,
        products: db.products,
        designSets: db.designSets,
        apartments: db.apartments,
        homeInventory: db.homeInventory,
        changeRequests: db.changeRequests,
        visualizations: db.visualizations,
        milestones: db.milestones,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בטעינת נתוני הקניון.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/auth/status', async (_req, res) => {
    const db = await readDb();
    const envPasscodeConfigured = Boolean(
      process.env.CONTRACTOR_ADMIN_PASSCODE && process.env.CONTRACTOR_ADMIN_PASSCODE.trim().length > 0
    );
    res.json({
      contractorAdminClaimed: Boolean(db.contractorAdminClaimedHash),
      envPasscodeConfigured,
    });
  });

  app.post('/api/auth/claim-contractor-admin', async (req, res) => {
    try {
      const { name, companyName, passcode } = req.body ?? {};
      if (typeof passcode !== 'string' || passcode.trim().length < 6) {
        res.status(400).json({ error: 'סיסמת מנהל קבלן חייבת להכיל לפחות 6 תווים.' });
        return;
      }
      if (process.env.CONTRACTOR_ADMIN_PASSCODE && process.env.CONTRACTOR_ADMIN_PASSCODE.trim().length > 0) {
        res.status(409).json({ error: 'סיסמת הקבלן מוגדרת בהגדרות השרת. יש להתחבר באמצעותה.' });
        return;
      }

      const result = await mutateDb((db) => {
        if (db.contractorAdminClaimedHash) {
          return { conflict: true as const };
        }
        db.contractorAdminClaimedHash = hashPassword(passcode.trim());
        const adminEmail = 'contractor-admin@myhome.local';
        let adminUser = db.users.find((u) => u.email === adminEmail);
        if (!adminUser) {
          adminUser = {
            id: `usr-${crypto.randomUUID().slice(0, 8)}`,
            name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : 'מנהל פרויקט ראשי',
            email: adminEmail,
            role: 'contractor',
            companyName:
              typeof companyName === 'string' && companyName.trim()
                ? companyName.trim().slice(0, 80)
                : 'אביב בנייה ויזמות',
            passwordHash: db.contractorAdminClaimedHash,
            createdAt: new Date().toISOString(),
          };
          db.users.push(adminUser);
        }
        return { conflict: false as const, user: toPublicUser(adminUser) };
      });

      if (result.conflict) {
        res.status(409).json({ error: 'חשבון הקבלן הראשי כבר הוגדר. אנא התחבר עם הסיסמה שנקבעה.' });
        return;
      }

      const token = signAuthToken(result.user);
      res.status(201).json({ token, user: result.user });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בהגדרת חשבון הקבלן.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/contractor-admin-login', async (req, res) => {
    try {
      const { passcode } = req.body ?? {};
      if (typeof passcode !== 'string' || !passcode.trim()) {
        res.status(400).json({ error: 'יש להזין סיסמת קבלן ראשי.' });
        return;
      }
      const db = await readDb();
      const envPasscode = process.env.CONTRACTOR_ADMIN_PASSCODE?.trim();
      let authorized = false;

      if (envPasscode && envPasscode.length > 0) {
        authorized = verifyPasscodeAgainstEnv(passcode.trim(), envPasscode);
      } else if (db.contractorAdminClaimedHash) {
        authorized = verifyPassword(passcode.trim(), db.contractorAdminClaimedHash);
      } else {
        res.status(400).json({ error: 'חשבון הקבלן הראשי טרם הוגדר.' });
        return;
      }

      if (!authorized) {
        res.status(401).json({ error: 'סיסמת קבלן שגויה.' });
        return;
      }

      const existing = db.users.find((u) => u.email === 'contractor-admin@myhome.local');
      const user = existing
        ? toPublicUser(existing)
        : {
            id: 'usr-contractor-admin',
            name: 'מנהל פרויקט ראשי',
            email: 'contractor-admin@myhome.local',
            role: 'contractor' as const,
            companyName: 'אביב בנייה ויזמות',
          };
      const token = signAuthToken(user);
      res.json({ token, user });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בהתחברות הקבלן.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const { name, email, password, role, apartmentId, companyName, storeId, profession } = req.body ?? {};
      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'יש להזין שם מלא (לפחות 2 תווים).' });
        return;
      }
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        res.status(400).json({ error: 'כתובת האימייל אינה תקינה.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 6) {
        res.status(400).json({ error: 'הסיסמה חייבת להכיל לפחות 6 תווים.' });
        return;
      }
      const allowedRoles: UserRole[] = ['resident', 'contractor', 'supplier', 'guest_shopper'];
      const normalizedRole: UserRole = allowedRoles.includes(role) ? role : 'resident';
      const normalizedEmail = email.trim().toLowerCase();

      const outcome = await mutateDb((db) => {
        if (db.users.some((u) => u.email === normalizedEmail)) {
          return { status: 409, error: 'כתובת האימייל כבר רשומה במערכת.' as const };
        }

        let chosenApartment: string | undefined;
        if (normalizedRole === 'resident') {
          // If contractor pre-assigned an apartment to this buyer email, link directly to it
          const assignedByEmail = db.apartments.find(
            (a) => a.assignedBuyerEmail && a.assignedBuyerEmail.toLowerCase() === normalizedEmail
          );
          if (assignedByEmail) {
            chosenApartment = assignedByEmail.id;
          } else {
            const requested = db.apartments.find((a) => a.id === apartmentId) ?? db.apartments[0];
            if (
              requested?.assignedBuyerEmail &&
              requested.assignedBuyerEmail.toLowerCase() !== normalizedEmail
            ) {
              return {
                status: 403,
                error: 'דירה זו משויכת לרוכש אחר על ידי הקבלן. יש להתחבר עם הפרטים שנמסרו מהקבלן או לבחור דירה פנויה.',
              };
            }
            chosenApartment = requested?.id;
          }
        }

        let resolvedStoreId: string | undefined;
        let resolvedStoreName: string | undefined;
        let resolvedProfession: string | undefined;
        if (normalizedRole === 'supplier') {
          if (typeof storeId === 'string' && storeId.trim()) {
            const matchedStore = db.stores.find((s) => s.id === storeId.trim());
            if (matchedStore) {
              resolvedStoreId = matchedStore.id;
              resolvedStoreName = matchedStore.name;
            }
          }
          if (typeof profession === 'string' && profession.trim()) {
            resolvedProfession = profession.trim().slice(0, 60);
          } else if (resolvedStoreName) {
            resolvedProfession = 'בעל חנות בקניון';
          } else {
            resolvedProfession = 'בעל מקצוע';
          }
        }

        const record = {
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          name: name.trim().slice(0, 60),
          email: normalizedEmail,
          role: normalizedRole,
          apartmentId: chosenApartment,
          companyName:
            (normalizedRole === 'contractor' || normalizedRole === 'supplier') &&
            typeof companyName === 'string' &&
            companyName.trim()
              ? companyName.trim().slice(0, 80)
              : undefined,
          storeId: resolvedStoreId,
          storeName: resolvedStoreName,
          profession: resolvedProfession,
          passwordHash: hashPassword(password),
          createdAt: new Date().toISOString(),
        };
        db.users.push(record);
        return { status: 201, user: toPublicUser(record) };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      const token = signAuthToken(outcome.user);
      res.status(201).json({ token, user: outcome.user });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה ברישום המשתמש.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/guest-shopper', async (req, res) => {
    try {
      const { name } = req.body ?? {};
      const displayName =
        typeof name === 'string' && name.trim().length >= 2
          ? name.trim().slice(0, 40)
          : 'לקוח אורח בקניון';
      const guestId = `guest-${crypto.randomUUID().slice(0, 8)}`;
      const guestUser = {
        id: guestId,
        name: displayName,
        email: `${guestId}@mall.myhome.local`,
        role: 'guest_shopper' as const,
      };
      const token = signAuthToken(guestUser);
      res.status(201).json({ token, user: guestUser });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בכניסה לקניון הווירטואלי.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, identifier, password } = req.body ?? {};
      const rawLookup = typeof identifier === 'string' && identifier.trim() ? identifier : email;
      if (typeof rawLookup !== 'string' || !rawLookup.trim() || typeof password !== 'string') {
        res.status(400).json({ error: 'יש להזין שם דייר / אימייל וסיסמה.' });
        return;
      }
      const normalizedLookup = rawLookup.trim().toLowerCase();
      const db = await readDb();
      // Support login by email OR by contractor-assigned resident name
      const candidates = db.users.filter(
        (u) =>
          u.email.toLowerCase() === normalizedLookup ||
          u.name.trim().toLowerCase() === normalizedLookup
      );
      const userRecord = candidates.find((u) => verifyPassword(password, u.passwordHash));
      if (!userRecord) {
        res.status(401).json({ error: 'שם הדייר/אימייל או הסיסמה אינם נכונים.' });
        return;
      }
      const publicUser = toPublicUser(userRecord);
      const token = signAuthToken(publicUser);
      res.json({ token, user: publicUser });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בהתחברות.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const db = await readDb();
      const stored = db.users.find((u) => u.id === req.authUser?.id);
      if (stored) {
        res.json({ user: toPublicUser(stored) });
        return;
      }
      res.json({ user: req.authUser });
    } catch {
      res.json({ user: req.authUser });
    }
  });

  app.patch('/api/auth/design-profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const actor = req.authUser!;
      const body = req.body ?? {};
      const shouldClear = body.clear === true;
      const sanitizedProfile = shouldClear
        ? undefined
        : sanitizeDesignProfile(body.designProfile ?? body);

      if (!shouldClear && !sanitizedProfile) {
        res.status(400).json({
          error: 'יש לבחור לפחות סגנון חדר, פלטת צבעים, חומר או ברירת מחדל אחת לשמירה בפרופיל העיצוב.',
        });
        return;
      }

      const updatedUser = await mutateDb((db) => {
        let record = db.users.find((u) => u.id === actor.id);
        if (!record) {
          record = {
            id: actor.id,
            name: actor.name,
            email: actor.email,
            role: actor.role,
            apartmentId: actor.apartmentId,
            companyName: actor.companyName,
            storeId: actor.storeId,
            storeName: actor.storeName,
            profession: actor.profession,
            passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
            createdAt: new Date().toISOString(),
          };
          db.users.push(record);
        }
        record.designProfile = sanitizedProfile;
        return toPublicUser(record);
      });

      res.json({
        ok: true,
        user: updatedUser,
        designProfile: updatedUser.designProfile ?? null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בשמירת פרופיל העיצוב בחשבון.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/visualize', async (req, res) => {
    try {
      const {
        imageDataUrl,
        sampleImagePath,
        projectMode,
        roomType,
        lightingPreset,
        selectedSetId,
        customNotes,
        title,
        apartmentId,
        applyDesignProfile,
      } = req.body ?? {};

      const validMode: ProjectMode = projectMode === 'renovation' ? 'renovation' : 'contractor';
      const validRoom: RoomType =
        roomType === 'kitchen' || roomType === 'bedroom' || roomType === 'bathroom' ? roomType : 'living';
      const validLighting: LightingPreset =
        lightingPreset === 'noon_south' ||
        lightingPreset === 'sunset_west' ||
        lightingPreset === 'warm_evening'
          ? lightingPreset
          : 'morning_east';

      const img = await loadImageInput(imageDataUrl, sampleImagePath);
      const db = await readDb();
      const selectedSet = db.designSets.find((s) => s.id === selectedSetId);

      const authHeader = req.headers.authorization;
      const authUser =
        authHeader && authHeader.startsWith('Bearer ')
          ? verifyAuthToken(authHeader.slice('Bearer '.length).trim())
          : null;
      const storedUser = authUser ? db.users.find((u) => u.id === authUser.id) : undefined;
      const activeDesignProfile =
        applyDesignProfile === false ? undefined : storedUser?.designProfile;

      const analysis = await analyzeRoomForVisualization({
        imageBase64: img.base64,
        mimeType: img.mimeType,
        projectMode: validMode,
        roomType: validRoom,
        lightingPreset: validLighting,
        setName: selectedSet?.name,
        setMaterials: selectedSet?.floorMaterial,
        customNotes: typeof customNotes === 'string' ? customNotes.slice(0, 400) : undefined,
        designProfile: activeDesignProfile,
      });

      const visualization: VisualizationResult = {
        id: `vis-${crypto.randomUUID().slice(0, 8)}`,
        apartmentId: typeof apartmentId === 'string' ? apartmentId : authUser?.apartmentId,
        title:
          typeof title === 'string' && title.trim()
            ? title.trim().slice(0, 80)
            : `הדמיית ${selectedSet ? selectedSet.name : 'חלל מותאם'}`,
        sourceImageUrl: typeof sampleImagePath === 'string' ? sampleImagePath : undefined,
        selectedSetId: selectedSet?.id,
        createdAt: new Date().toISOString(),
        ...analysis,
      };

      if (authUser) {
        await mutateDb((draft) => {
          draft.visualizations.unshift(visualization);
          draft.visualizations = draft.visualizations.slice(0, 30);
        });
      }

      res.json({ visualization, saved: Boolean(authUser) });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה ביצירת ההדמיה.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/style-match', async (req, res) => {
    try {
      const {
        imageDataUrl,
        sampleImagePath,
        projectMode,
        roomType,
        maxBudget,
        applyDesignProfile,
      } = req.body ?? {};
      const validMode: ProjectMode = projectMode === 'renovation' ? 'renovation' : 'contractor';
      const validRoom: RoomType | undefined =
        roomType === 'living' || roomType === 'kitchen' || roomType === 'bedroom' || roomType === 'bathroom'
          ? roomType
          : undefined;
      const parsedBudget =
        typeof maxBudget === 'number' && Number.isFinite(maxBudget) && maxBudget > 0 && maxBudget <= 5000000
          ? Math.round(maxBudget)
          : undefined;

      const img = await loadImageInput(imageDataUrl, sampleImagePath);
      const db = await readDb();

      const authHeader = req.headers.authorization;
      const authUser =
        authHeader && authHeader.startsWith('Bearer ')
          ? verifyAuthToken(authHeader.slice('Bearer '.length).trim())
          : null;
      const storedUser = authUser ? db.users.find((u) => u.id === authUser.id) : undefined;
      const activeDesignProfile =
        applyDesignProfile === false ? undefined : storedUser?.designProfile;

      let candidateSets = db.designSets;
      let candidateProducts = db.products;
      if (isDesignProfileActive(activeDesignProfile)) {
        const preFiltered = preFilterStudioCatalog(db.designSets, db.products, activeDesignProfile);
        if (preFiltered.matchedSets.length >= 3) {
          candidateSets = preFiltered.matchedSets.map((e) => e.set);
        } else if (preFiltered.matchedSets.length > 0) {
          candidateSets = [...preFiltered.matchedSets.map((e) => e.set), ...preFiltered.otherSets];
        }
        if (preFiltered.matchedProducts.length >= 6) {
          candidateProducts = preFiltered.matchedProducts.map((e) => e.product);
        }
      }

      const styleMatch = await analyzeRoomForStyleMatch({
        imageBase64: img.base64,
        mimeType: img.mimeType,
        projectMode: validMode,
        roomType: validRoom,
        maxBudget: parsedBudget,
        designProfile: activeDesignProfile,
        designSets: candidateSets,
        products: candidateProducts,
      });

      res.json({ styleMatch, appliedDesignProfile: activeDesignProfile ?? null });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בהתאמת הסגנון לתמונה.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/search-grounding', async (req, res) => {
    try {
      const { mode, query, contextHebrew } = req.body ?? {};
      const validMode = mode === 'market_price' ? 'market_price' : 'style_trends';
      if (typeof query !== 'string' || query.trim().length < 2) {
        res.status(400).json({ error: 'יש להזין נושא או מוצר לחיפוש עדכני ברשת.' });
        return;
      }

      const insight = await runGoogleSearchGroundedInsight({
        mode: validMode,
        query: query.trim().slice(0, 220),
        contextHebrew:
          typeof contextHebrew === 'string' && contextHebrew.trim()
            ? contextHebrew.trim().slice(0, 500)
            : undefined,
      });

      res.json({ insight });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בשליפת מידע עדכני מ-Google Search.';
      res.status(500).json({ error: message });
    }
  });

  // Discover real store products live via Gemini + Google Search Grounding
  app.post('/api/mall/discover-real-products', async (req, res) => {
    try {
      const { query, storeBrand, category } = req.body ?? {};
      if (typeof query !== 'string' || query.trim().length < 2) {
        res.status(400).json({ error: 'יש להזין שם מוצר או קטגוריה לחיפוש בחנויות אמיתיות.' });
        return;
      }

      const discovery = await discoverRealStoreProducts({
        query: query.trim().slice(0, 160),
        storeBrand: typeof storeBrand === 'string' ? storeBrand.trim().slice(0, 80) : undefined,
        category: typeof category === 'string' ? category.trim().slice(0, 40) : undefined,
      });

      res.json({ discovery });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בחיפוש פריטים אמיתיים מחנויות.';
      res.status(500).json({ error: message });
    }
  });

  // Import a discovered real store product into the live mall catalog
  app.post('/api/mall/import-real-product', requireSupplierOrContractor, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const {
        targetStoreId,
        name,
        storeName,
        category,
        price,
        unit,
        stock,
        dimensions,
        material,
        colorHex,
        sku,
        description,
        externalUrl,
      } = req.body ?? {};

      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'יש להזין שם מוצר תקין.' });
        return;
      }
      const parsedPrice = Math.round(Number(price));
      const parsedStock = Math.max(1, Math.min(5000, Math.round(Number(stock) || 12)));
      if (!Number.isFinite(parsedPrice) || parsedPrice < 10 || parsedPrice > 500000) {
        res.status(400).json({ error: 'המחיר חייב להיות בין 10 ל-500,000 ש״ח.' });
        return;
      }

      const safeExtUrl = sanitizeSafeUrl(externalUrl, false);
      const validCat =
        typeof category === 'string' &&
        ['ריהוט', 'ריצוף וחיפוי', 'מטבח ונגרות', 'תאורה', 'דלתות וחלונות'].includes(category.trim())
          ? category.trim()
          : 'ריהוט';

      const imageByCategory: Record<string, string> = {
        'ריהוט': '/src/assets/images/houzz_scandi_ikea_living_1796125342966.jpg',
        'ריצוף וחיפוי': '/src/assets/images/mall_materials_palette_1796111897463.jpg',
        'מטבח ונגרות': '/src/assets/images/mall_kitchen_showcase_1796111896886.jpg',
        'תאורה': '/src/assets/images/houzz_lighting_gallery_1796125341633.jpg',
        'דלתות וחלונות': '/src/assets/images/houzz_doors_windows_1796125342118.jpg',
      };

      const storeCatByProductCat: Record<string, Store['category']> = {
        'ריהוט': 'ריהוט וחדרי שינה',
        'ריצוף וחיפוי': 'ריצוף וחיפוי',
        'מטבח ונגרות': 'מטבחים ונגרות',
        'תאורה': 'תאורה',
        'דלתות וחלונות': 'דלתות וחלונות',
      };

      const outcome = await mutateDb((db) => {
        let store: Store | undefined;
        let createdStore = false;

        if (user.role === 'supplier') {
          if (!user.storeId) {
            return { ok: false as const, status: 400, error: 'לחשבון הספק שלך אין חנות משויכת עדיין.' };
          }
          store = db.stores.find((s) => s.id === user.storeId);
          if (!store) {
            return { ok: false as const, status: 404, error: 'החנות המשויכת לספק לא נמצאה.' };
          }
        } else {
          // Contractor: attach to explicit storeId OR auto-match/create the real store brand
          if (typeof targetStoreId === 'string' && targetStoreId && targetStoreId !== '__auto_real_store__') {
            store = db.stores.find((s) => s.id === targetStoreId);
          }

          if (!store) {
            const cleanBrand =
              typeof storeName === 'string' && storeName.trim().length >= 2
                ? storeName.trim().slice(0, 60)
                : 'חנות עיצוב ברשת';
            const brandKey = cleanBrand.toLowerCase();

            store = db.stores.find((s) => {
              const sLow = s.name.toLowerCase();
              return (
                sLow === brandKey ||
                (brandKey.includes('ikea') && s.id === 'store-ikea') ||
                (brandKey.includes('איקאה') && s.id === 'store-ikea') ||
                sLow.includes(brandKey) ||
                brandKey.includes(sLow)
              );
            });

            if (!store) {
              const newStoreId = `store-real-${crypto.randomUUID().slice(0, 6)}`;
              const newStore: Store = {
                id: newStoreId,
                name: cleanBrand,
                category: storeCatByProductCat[validCat] ?? 'רשתות וכל-בו לבית',
                specialty: `${validCat} · ייבוא קטלוג אמיתי מהרשת`,
                floorZone: 'אגף מותגים אמיתיים · אונליין',
                leadDesigner: 'קטלוג רשמי מאומת',
                description: `מוצרים אמיתיים שיובאו מהאתר הרשמי של ${cleanBrand} באמצעות Google Search.`,
              };
              db.stores.push(newStore);
              store = newStore;
              createdStore = true;
            }
          }
        }

        if (!store) {
          return { ok: false as const, status: 404, error: 'לא נמצאה חנות יעד להוספת המוצר.' };
        }

        const newProd: Product = {
          id: `prod-real-${crypto.randomUUID().slice(0, 7)}`,
          sku:
            typeof sku === 'string' && sku.trim()
              ? sku.trim().slice(0, 28)
              : `WEB-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
          name: name.trim().slice(0, 100),
          storeId: store.id,
          storeName: store.name,
          category: validCat,
          price: parsedPrice,
          unit: typeof unit === 'string' && unit.trim() ? unit.trim().slice(0, 20) : 'יחידה',
          stock: parsedStock,
          leadTimeDays: 7,
          dimensions:
            typeof dimensions === 'string' && dimensions.trim()
              ? dimensions.trim().slice(0, 60)
              : 'לפי מפרט היצרן',
          material:
            typeof material === 'string' && material.trim()
              ? material.trim().slice(0, 80)
              : 'חומר גימור מקורי',
          colorHex:
            typeof colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(colorHex.trim())
              ? colorHex.trim().toUpperCase()
              : '#D8D2C8',
          suitableFor: ['contractor', 'renovation'],
          imageUrl: imageByCategory[validCat] ?? '/src/assets/images/houzz_scandi_ikea_living_1796125342966.jpg',
          description:
            typeof description === 'string' && description.trim()
              ? description.trim().slice(0, 260)
              : `${name.trim()} מבית ${store.name}.`,
          externalUrl: safeExtUrl,
        };

        db.products.unshift(newProd);
        return { ok: true as const, status: 201, product: newProd, store, createdStore };
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }

      res.status(201).json({
        product: outcome.product,
        store: outcome.store,
        createdStore: outcome.createdStore,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בהוספת המוצר האמיתי לקניון.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/floor-plan', async (req, res) => {
    try {
      const { imageDataUrl, sampleImagePath, projectMode, roomType } = req.body ?? {};
      const validMode: ProjectMode = projectMode === 'renovation' ? 'renovation' : 'contractor';
      const validRoom: RoomType =
        roomType === 'kitchen' || roomType === 'bedroom' || roomType === 'bathroom' ? roomType : 'living';

      const img = await loadImageInput(imageDataUrl, sampleImagePath);
      const spec = await generateFloorPlanFromImage({
        imageBase64: img.base64,
        mimeType: img.mimeType,
        projectMode: validMode,
        roomType: validRoom,
      });

      res.json({
        floorPlan: {
          id: `fp-${crypto.randomUUID().slice(0, 8)}`,
          ...spec,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה ביצירת תוכנית הקומה מהתמונה.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/room-planner/design-suggestions', async (req, res) => {
    try {
      const {
        imageDataUrl,
        sampleImagePath,
        projectMode,
        roomType,
        roomWidthCm,
        roomDepthCm,
        sourceLabelHebrew,
      } = req.body ?? {};

      const validMode: ProjectMode = projectMode === 'renovation' ? 'renovation' : 'contractor';
      const validRoom: RoomType =
        roomType === 'kitchen' || roomType === 'bedroom' || roomType === 'bathroom' ? roomType : 'living';
      const safeWidthCm =
        typeof roomWidthCm === 'number' && Number.isFinite(roomWidthCm)
          ? Math.max(250, Math.min(900, Math.round(roomWidthCm)))
          : 540;
      const safeDepthCm =
        typeof roomDepthCm === 'number' && Number.isFinite(roomDepthCm)
          ? Math.max(240, Math.min(800, Math.round(roomDepthCm)))
          : 440;

      const img = await loadImageInput(imageDataUrl, sampleImagePath);
      const db = await readDb();

      // Hydrate user's saved Design Profile if authenticated
      let userDesignProfile: DesignProfile | null = null;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const tokenUser = verifyAuthToken(authHeader.slice('Bearer '.length).trim());
        if (tokenUser) {
          const dbUser = db.users.find((u) => u.id === tokenUser.id);
          userDesignProfile = dbUser?.designProfile ?? null;
        }
      }

      // Compute real live trending counts from mall favorites, planner placements & orders
      const placeableProducts = db.products.filter(
        (p) => p.category === 'ריהוט' || p.category === 'מטבח ונגרות' || p.category === 'תאורה'
      );
      const productIdSet = new Set(placeableProducts.map((p) => p.id));
      const setMap = new Map(db.designSets.map((s) => [s.id, s]));

      const wishlistCounts = new Map<string, number>();
      const plannerCounts = new Map<string, number>();
      const orderCounts = new Map<string, number>();

      for (const fav of db.favorites) {
        if (fav.kind === 'product' && productIdSet.has(fav.itemId)) {
          wishlistCounts.set(fav.itemId, (wishlistCounts.get(fav.itemId) ?? 0) + 1);
        } else if (fav.kind === 'set') {
          const set = setMap.get(fav.itemId);
          if (set) {
            for (const setItem of set.items) {
              if (productIdSet.has(setItem.productId)) {
                wishlistCounts.set(setItem.productId, (wishlistCounts.get(setItem.productId) ?? 0) + 1);
              }
            }
          }
        }
      }

      for (const pl of db.plannerPlacements) {
        if (productIdSet.has(pl.productId)) {
          plannerCounts.set(pl.productId, (plannerCounts.get(pl.productId) ?? 0) + 1);
        }
      }

      for (const inv of db.homeInventory) {
        if (productIdSet.has(inv.productId)) {
          orderCounts.set(inv.productId, (orderCounts.get(inv.productId) ?? 0) + 1);
        }
      }

      const candidates = placeableProducts
        .map((product) => {
          const wishlistCount = wishlistCounts.get(product.id) ?? 0;
          const plannerCount = plannerCounts.get(product.id) ?? 0;
          const ordersCount = orderCounts.get(product.id) ?? 0;
          const trendScore = wishlistCount * 3 + plannerCount * 2 + ordersCount * 2 + (product.stock > 0 ? 1 : 0);
          return {
            product,
            wishlistCount,
            plannerCount,
            ordersCount,
            trendScore,
          };
        })
        .sort((a, b) => b.trendScore - a.trendScore);

      const aiResult = await detectFloorPlanStyleAndSuggestions({
        imageBase64: img.base64,
        mimeType: img.mimeType,
        roomType: validRoom,
        projectMode: validMode,
        roomWidthCm: safeWidthCm,
        roomDepthCm: safeDepthCm,
        candidates,
        designProfile: userDesignProfile,
      });

      res.json({
        detectedStyle: aiResult.detectedStyle,
        suggestions: aiResult.suggestions,
        analyzedAt: new Date().toISOString(),
        sourceLabelHebrew:
          typeof sourceLabelHebrew === 'string' && sourceLabelHebrew.trim()
            ? sourceLabelHebrew.trim().slice(0, 80)
            : imageDataUrl
              ? 'תוכנית קומה שהועלתה'
              : 'תמונת תוכנית פעילה',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'שגיאה בזיהוי הסגנון האדריכלי והצעת ריהוט טרנדי.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/smart-measure', async (req, res) => {
    try {
      const { imageDataUrl, sampleImagePath, projectMode, roomType } = req.body ?? {};
      const validMode: ProjectMode = projectMode === 'renovation' ? 'renovation' : 'contractor';
      const validRoom: RoomType =
        roomType === 'kitchen' || roomType === 'bedroom' || roomType === 'bathroom' ? roomType : 'living';

      const img = await loadImageInput(imageDataUrl, sampleImagePath);
      const measurement = await measureFloorPlanImage({
        imageBase64: img.base64,
        mimeType: img.mimeType,
        projectMode: validMode,
        roomType: validRoom,
      });

      res.json({
        measurement: {
          id: `sm-${crypto.randomUUID().slice(0, 8)}`,
          ...measurement,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה במדידת אורכי הקירות והשטחים.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/room-planner/spatial-audit', async (req, res) => {
    try {
      const { floorPlan, placedItems, roomType, projectMode } = req.body ?? {};
      if (!floorPlan || typeof floorPlan !== 'object') {
        res.status(400).json({ error: 'חסרים נתוני תוכנית החדר לביצוע הביקורת המרחבית.' });
        return;
      }

      const validMode: ProjectMode = projectMode === 'renovation' ? 'renovation' : 'contractor';
      const validRoom: RoomType =
        roomType === 'kitchen' || roomType === 'bedroom' || roomType === 'bathroom' ? roomType : 'living';

      const fpObj = floorPlan as Record<string, unknown>;
      const roomWidthCm = Math.max(200, Math.min(1800, Math.round(Number(fpObj.roomWidthCm) || 540)));
      const roomDepthCm = Math.max(200, Math.min(1800, Math.round(Number(fpObj.roomDepthCm) || 440)));
      const validWalls = ['north', 'south', 'east', 'west'] as const;
      const naturalLightWall = validWalls.includes(fpObj.naturalLightWall as (typeof validWalls)[number])
        ? (fpObj.naturalLightWall as FloorPlanSpec['naturalLightWall'])
        : 'north';

      const rawOpenings = Array.isArray(fpObj.openings) ? fpObj.openings : [];
      const sanitizedOpenings: FloorPlanOpening[] = rawOpenings.slice(0, 12).map((op, idx) => {
        const o = (op && typeof op === 'object' ? op : {}) as Record<string, unknown>;
        const wall = validWalls.includes(o.wall as (typeof validWalls)[number])
          ? (o.wall as FloorPlanOpening['wall'])
          : 'north';
        const maxAlongWall = wall === 'north' || wall === 'south' ? roomWidthCm : roomDepthCm;
        const widthCm = Math.max(40, Math.min(maxAlongWall, Math.round(Number(o.widthCm) || 90)));
        const offsetCm = Math.max(0, Math.min(maxAlongWall - widthCm, Math.round(Number(o.offsetCm) || 0)));
        return {
          id: typeof o.id === 'string' && o.id.trim() ? o.id.trim().slice(0, 40) : `op-${idx + 1}`,
          type: o.type === 'door' ? 'door' : 'window',
          wall,
          offsetCm,
          widthCm,
          swingInside: Boolean(o.swingInside),
          labelHebrew:
            typeof o.labelHebrew === 'string' && o.labelHebrew.trim()
              ? o.labelHebrew.trim().slice(0, 80)
              : o.type === 'door'
                ? 'דלת'
                : 'חלון',
        };
      });

      const sanitizedFloorPlan: FloorPlanSpec = {
        id: typeof fpObj.id === 'string' && fpObj.id.trim() ? fpObj.id.trim().slice(0, 40) : 'fp-audit',
        roomTitleHebrew:
          typeof fpObj.roomTitleHebrew === 'string' && fpObj.roomTitleHebrew.trim()
            ? fpObj.roomTitleHebrew.trim().slice(0, 120)
            : 'תוכנית חדר',
        roomWidthCm,
        roomDepthCm,
        naturalLightWall,
        scaleNoteHebrew:
          typeof fpObj.scaleNoteHebrew === 'string' ? fpObj.scaleNoteHebrew.slice(0, 200) : '',
        openings: sanitizedOpenings,
      };

      const rawItems = Array.isArray(placedItems) ? placedItems : [];
      if (rawItems.length === 0) {
        res.status(400).json({
          error: 'יש להציב לפחות פריט ריהוט אחד בתוכנית החדר כדי להריץ ביקורת זרימה וארגונומיה.',
        });
        return;
      }

      const sanitizedItems: FloorPlanPlacedItem[] = rawItems.slice(0, 30).map((it, idx) => {
        const item = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>;
        const widthCm = Math.max(25, Math.min(500, Math.round(Number(item.widthCm) || 120)));
        const depthCm = Math.max(25, Math.min(500, Math.round(Number(item.depthCm) || 80)));
        const rotationDeg: 0 | 90 = Number(item.rotationDeg) === 90 ? 90 : 0;
        const effW = rotationDeg === 90 ? depthCm : widthCm;
        const effH = rotationDeg === 90 ? widthCm : depthCm;
        return {
          instanceId:
            typeof item.instanceId === 'string' && item.instanceId.trim()
              ? item.instanceId.trim().slice(0, 60)
              : `item-${idx + 1}`,
          productId:
            typeof item.productId === 'string' && item.productId.trim()
              ? item.productId.trim().slice(0, 60)
              : `prod-${idx + 1}`,
          name:
            typeof item.name === 'string' && item.name.trim()
              ? item.name.trim().slice(0, 120)
              : 'פריט ריהוט',
          storeName:
            typeof item.storeName === 'string' ? item.storeName.trim().slice(0, 80) : 'קניון myhome',
          price: Math.max(0, Math.round(Number(item.price) || 0)),
          unit: typeof item.unit === 'string' ? item.unit.trim().slice(0, 20) : 'יחידה',
          widthCm,
          depthCm,
          xCm: Math.max(0, Math.min(roomWidthCm - effW, Math.round(Number(item.xCm) || 0))),
          yCm: Math.max(0, Math.min(roomDepthCm - effH, Math.round(Number(item.yCm) || 0))),
          rotationDeg,
          colorHex:
            typeof item.colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(item.colorHex.trim())
              ? item.colorHex.trim().toUpperCase()
              : '#D8D2C8',
        };
      });

      const audit = await auditRoomLayoutSpatial({
        floorPlan: sanitizedFloorPlan,
        placedItems: sanitizedItems,
        roomType: validRoom,
        projectMode: validMode,
      });

      res.json({ audit });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בהפעלת ביקורת הזרימה המרחבית.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const { productId, setId, quantity, apartmentId, room, overrideBudget } = req.body ?? {};
      const roomLabel = typeof room === 'string' && room.trim() ? room.trim().slice(0, 40) : 'סלון';
      const now = new Date().toISOString();

      // Casual virtual mall shopper or supplier placing a personal direct order (does not touch contractor apartments)
      if (user.role === 'guest_shopper' || (user.role === 'supplier' && !apartmentId)) {
        const guestOutcome = await mutateDb((db) => {
          if (typeof setId === 'string' && setId) {
            const set = db.designSets.find((s) => s.id === setId);
            if (!set) return { status: 404, error: 'הסט המבוקש לא נמצא.' };
            for (const item of set.items) {
              const prod = db.products.find((p) => p.id === item.productId);
              if (prod) prod.stock = Math.max(0, prod.stock - 1);
            }
            const guestOrder: GuestOrder = {
              id: `go-${crypto.randomUUID().slice(0, 8)}`,
              userId: user.id,
              customerName: user.name,
              room: roomLabel,
              itemName: set.name,
              storeName: 'קניון myhome הווירטואלי',
              quantity: 1,
              totalPrice: set.totalPrice,
              createdAt: now,
            };
            db.guestOrders.unshift(guestOrder);
            return { status: 201, guestOrder };
          }

          const qty = Number(quantity);
          if (typeof productId !== 'string' || !Number.isInteger(qty) || qty < 1 || qty > 500) {
            return { status: 400, error: 'כמות המוצר אינה תקינה.' };
          }
          const product = db.products.find((p) => p.id === productId);
          if (!product) return { status: 404, error: 'המוצר לא נמצא בחנויות הקניון.' };
          if (product.stock < qty) {
            return { status: 400, error: `המלאי בחנות אינו מספיק (נותרו ${product.stock} יחידות במלאי).` };
          }
          product.stock -= qty;
          const guestOrder: GuestOrder = {
            id: `go-${crypto.randomUUID().slice(0, 8)}`,
            userId: user.id,
            customerName: user.name,
            room: roomLabel,
            itemName: product.name,
            storeName: product.storeName,
            quantity: qty,
            totalPrice: product.price * qty,
            createdAt: now,
          };
          db.guestOrders.unshift(guestOrder);
          return { status: 201, guestOrder };
        });

        if ('error' in guestOutcome) {
          res.status(guestOutcome.status).json({ error: guestOutcome.error });
          return;
        }
        res.status(201).json(guestOutcome);
        return;
      }

      const targetAptId =
        user.role === 'contractor' && typeof apartmentId === 'string'
          ? apartmentId
          : user.apartmentId ?? apartmentId;

      if (!targetAptId) {
        res.status(400).json({ error: 'לא נבחרה דירה לביצוע הרכש.' });
        return;
      }
      if (user.role === 'resident' && user.apartmentId && targetAptId !== user.apartmentId) {
        res.status(403).json({ error: 'אין הרשאה לבצע רכש עבור דירה אחרת.' });
        return;
      }

      const outcome = await mutateDb((db) => {
        const apt = db.apartments.find((a) => a.id === targetAptId);
        if (!apt) {
          return { status: 404, error: 'הדירה לא נמצאה.' };
        }
        if (user.role === 'resident') {
          const accessMode = apt.residentAccessMode ?? 'purchase_and_select';
          if (accessMode === 'view_only') {
            return {
              status: 403,
              error: 'הקבלן הגדיר הרשאת צפייה בלבד עבור דירה זו — רכישה ובחירה נעולות כעת.',
            };
          }
          if (accessMode === 'select_only') {
            return {
              status: 403,
              error: 'הקבלן הגדיר הרשאת בחירה בלבד לדירה זו — ניתן לשלוח בקשת בחירת מוצר לאישור הקבלן.',
            };
          }
        }

        const currentCommitted =
          db.homeInventory
            .filter((i) => i.apartmentId === apt.id)
            .reduce((sum, i) => sum + i.quantity * i.unitPrice, 0) +
          db.changeRequests
            .filter((c) => c.apartmentId === apt.id && c.status !== 'rejected' && c.procurementStatus === 'not_ordered')
            .reduce((sum, c) => sum + c.estimatedCost, 0);

        if (typeof setId === 'string' && setId) {
          const set = db.designSets.find((s) => s.id === setId);
          if (!set) {
            return { status: 404, error: 'הסט המבוקש לא נמצא.' };
          }
          if (currentCommitted + set.totalPrice > apt.budgetLimit && !(user.role === 'contractor' && overrideBudget)) {
            const overage = currentCommitted + set.totalPrice - apt.budgetLimit;
            return {
              status: 400,
              error: `בחירת הסט חורגת ממגבלת התקציב של ${apt.title} ב-₪${overage.toLocaleString('he-IL')}. ניתן לבקש עדכון תקציב מהקבלן.`,
            };
          }

          // Decrement product stocks where available
          for (const item of set.items) {
            const prod = db.products.find((p) => p.id === item.productId);
            if (prod) {
              prod.stock = Math.max(0, prod.stock - 1);
            }
            db.homeInventory.unshift({
              id: `inv-${crypto.randomUUID().slice(0, 8)}`,
              apartmentId: apt.id,
              room: roomLabel,
              productId: item.productId,
              productName: item.productName,
              sku: prod?.sku ?? 'SET-ITEM',
              storeName: item.storeName,
              category: prod?.category ?? 'סט ריהוט וחומרים',
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              status: user.role === 'contractor' ? 'ordered' : 'pending_approval',
              updatedAt: now,
            });
          }

          const changeReq = {
            id: `chg-${crypto.randomUUID().slice(0, 6)}`,
            apartmentId: apt.id,
            apartmentTitle: apt.title,
            residentName: apt.residentName,
            changeType: 'בחירת סט ריהוט וחומרים',
            title: `הזמנת ${set.name}`,
            description: `כולל ${set.items.length} פריטים מחנויות הקניון (${set.floorMaterial}).`,
            storeName: 'מספר חנויות בקניון myhome',
            estimatedCost: set.totalPrice,
            status: (user.role === 'contractor' ? 'approved' : 'pending') as ChangeStatus,
            procurementStatus: (user.role === 'contractor' ? 'ordered_from_store' : 'not_ordered') as ProcurementStatus,
            contractorNote:
              user.role === 'contractor'
                ? 'אושר והוזמן ישירות על ידי הקבלן.'
                : 'נשלח לבדיקת תקציב ואישור רכש של הקבלן.',
            createdAt: now,
            updatedAt: now,
          };
          db.changeRequests.unshift(changeReq);
          return { status: 201, changeRequest: changeReq };
        }

        // Single product purchase
        const qty = Number(quantity);
        if (typeof productId !== 'string' || !Number.isInteger(qty) || qty < 1 || qty > 500) {
          return { status: 400, error: 'כמות המוצר אינה תקינה.' };
        }
        const product = db.products.find((p) => p.id === productId);
        if (!product) {
          return { status: 404, error: 'המוצר לא נמצא בחנויות הקניון.' };
        }
        if (product.stock < qty) {
          return { status: 400, error: `המלאי בחנות אינו מספיק (נותרו ${product.stock} יחידות במלאי).` };
        }

        const totalCost = product.price * qty;
        if (currentCommitted + totalCost > apt.budgetLimit && !(user.role === 'contractor' && overrideBudget)) {
          const overage = currentCommitted + totalCost - apt.budgetLimit;
          return {
            status: 400,
            error: `הרכישה חורגת מתקציב הדירה ב-₪${overage.toLocaleString('he-IL')}.`,
          };
        }

        product.stock -= qty;
        const invItem = {
          id: `inv-${crypto.randomUUID().slice(0, 8)}`,
          apartmentId: apt.id,
          room: roomLabel,
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          storeName: product.storeName,
          category: product.category,
          quantity: qty,
          unitPrice: product.price,
          status: (user.role === 'contractor' ? 'ordered' : 'pending_approval') as InventoryStatus,
          updatedAt: now,
        };
        db.homeInventory.unshift(invItem);

        const changeReq = {
          id: `chg-${crypto.randomUUID().slice(0, 6)}`,
          apartmentId: apt.id,
          apartmentTitle: apt.title,
          residentName: apt.residentName,
          changeType: `רכש · ${product.category}`,
          title: `${product.name} (${qty} ${product.unit})`,
          description: `הזמנה מחנות ${product.storeName} עבור ${roomLabel}.`,
          storeName: product.storeName,
          estimatedCost: totalCost,
          status: (user.role === 'contractor' ? 'approved' : 'pending') as ChangeStatus,
          procurementStatus: (user.role === 'contractor' ? 'ordered_from_store' : 'not_ordered') as ProcurementStatus,
          contractorNote:
            user.role === 'contractor'
              ? 'אושר והופנה להזמנה מול הספק.'
              : 'ממתין לאישור קבלן ושליחת הזמנה לחנות.',
          createdAt: now,
          updatedAt: now,
        };
        db.changeRequests.unshift(changeReq);
        return { status: 201, inventoryItem: invItem, changeRequest: changeReq };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.status(201).json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בביצוע ההזמנה.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/changes', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      if (user.role === 'guest_shopper') {
        res.status(403).json({ error: 'בקשות שינויי דיירים מיועדות לדיירי פרויקט קבלן בלבד.' });
        return;
      }
      const { apartmentId, changeType, title, description, storeName, estimatedCost, visualizationId } = req.body ?? {};
      const targetAptId =
        user.role === 'contractor' && typeof apartmentId === 'string'
          ? apartmentId
          : user.apartmentId ?? apartmentId;

      if (!targetAptId || typeof title !== 'string' || title.trim().length < 3) {
        res.status(400).json({ error: 'יש להזין כותרת תקינה לבקשת השינוי.' });
        return;
      }
      if (user.role === 'resident' && user.apartmentId && targetAptId !== user.apartmentId) {
        res.status(403).json({ error: 'אין הרשאה להגיש שינויים לדירה אחרת.' });
        return;
      }

      const cost = Math.max(0, Math.round(Number(estimatedCost) || 0));

      const outcome = await mutateDb((db) => {
        const apt = db.apartments.find((a) => a.id === targetAptId);
        if (!apt) return { status: 404, error: 'הדירה לא נמצאה.' };
        if (user.role === 'resident' && apt.residentAccessMode === 'view_only') {
          return { status: 403, error: 'הקבלן נעל כרגע הגשת בחירות ושינויים עבור דירה זו.' };
        }
        const now = new Date().toISOString();
        const item = {
          id: `chg-${crypto.randomUUID().slice(0, 6)}`,
          apartmentId: apt.id,
          apartmentTitle: apt.title,
          residentName: apt.residentName,
          changeType: typeof changeType === 'string' && changeType.trim() ? changeType.trim().slice(0, 50) : 'שינוי דיירים',
          title: title.trim().slice(0, 120),
          description: typeof description === 'string' ? description.trim().slice(0, 500) : '',
          storeName: typeof storeName === 'string' && storeName.trim() ? storeName.trim().slice(0, 60) : 'קניון myhome',
          estimatedCost: cost,
          status: (user.role === 'contractor' ? 'approved' : 'pending') as ChangeStatus,
          procurementStatus: 'not_ordered' as ProcurementStatus,
          contractorNote: user.role === 'contractor' ? 'נרשם ע"י הקבלן.' : 'ממתין לבדיקת קבלן.',
          visualizationId: typeof visualizationId === 'string' ? visualizationId : undefined,
          createdAt: now,
          updatedAt: now,
        };
        db.changeRequests.unshift(item);
        return { status: 201, changeRequest: item };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.status(201).json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה ביצירת בקשת השינוי.';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/changes/:id', requireContractor, async (req, res) => {
    try {
      const { id } = req.params;
      const { status, procurementStatus, contractorNote } = req.body ?? {};
      const validStatuses: ChangeStatus[] = ['pending', 'approved', 'revision_requested', 'rejected'];
      const validProc: ProcurementStatus[] = ['not_ordered', 'ordered_from_store', 'delivered_to_site', 'installed'];

      const outcome = await mutateDb((db) => {
        const chg = db.changeRequests.find((c) => c.id === id);
        if (!chg) return { status: 404, error: 'בקשת השינוי לא נמצאה.' };

        if (validStatuses.includes(status)) chg.status = status;
        if (validProc.includes(procurementStatus)) chg.procurementStatus = procurementStatus;
        if (typeof contractorNote === 'string') chg.contractorNote = contractorNote.trim().slice(0, 400);
        chg.updatedAt = new Date().toISOString();

        return { status: 200, changeRequest: chg };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בעדכון הבקשה.';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/apartments/:id/budget', requireContractor, async (req, res) => {
    try {
      const { id } = req.params;
      const { budgetLimit, cutoffDate, type, residentAccessMode } = req.body ?? {};
      const validAccessModes: ResidentAccessMode[] = ['purchase_and_select', 'select_only', 'view_only'];
      const outcome = await mutateDb((db) => {
        const apt = db.apartments.find((a) => a.id === id);
        if (!apt) return { status: 404, error: 'הדירה לא נמצאה.' };
        if (budgetLimit !== undefined) {
          const parsed = Math.round(Number(budgetLimit));
          if (!Number.isFinite(parsed) || parsed < 5000 || parsed > 2000000) {
            return { status: 400, error: 'מגבלת התקציב חייבת להיות בין 5,000 ל-2,000,000 ש"ח.' };
          }
          apt.budgetLimit = parsed;
        }
        if (typeof cutoffDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cutoffDate)) {
          apt.cutoffDate = cutoffDate;
        }
        if (type === 'contractor' || type === 'renovation') {
          apt.type = type;
        }
        if (validAccessModes.includes(residentAccessMode)) {
          apt.residentAccessMode = residentAccessMode;
        }
        return { status: 200, apartment: apt };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בעדכון התקציב.';
      res.status(500).json({ error: message });
    }
  });

  // Contractor creates a new apartment with uploaded floor plan & dedicated buyer credentials
  app.post('/api/apartments', requireContractor, async (req: AuthenticatedRequest, res) => {
    try {
      const contractor = req.authUser!;
      const {
        title,
        projectName,
        type,
        residentName,
        assignedBuyerEmail,
        residentPassword,
        budgetLimit,
        cutoffDate,
        areaSqm,
        roomsCount,
        residentAccessMode,
        floorPlanImageUrl,
        floorPlanFileName,
        floorPlanNotes,
      } = req.body ?? {};

      if (typeof title !== 'string' || title.trim().length < 2) {
        res.status(400).json({ error: 'יש להזין שם/מספר דירה.' });
        return;
      }
      if (typeof residentName !== 'string' || residentName.trim().length < 2) {
        res.status(400).json({ error: 'יש להזין את שם רוכש הדירה (הדייר).' });
        return;
      }
      if (residentPassword !== undefined && (typeof residentPassword !== 'string' || residentPassword.trim().length < 4)) {
        res.status(400).json({ error: 'סיסמת הדייר חייבת להכיל לפחות 4 תווים.' });
        return;
      }

      const validAccessModes: ResidentAccessMode[] = ['purchase_and_select', 'select_only', 'view_only'];
      const safePlanImg = sanitizeSafeUrl(floorPlanImageUrl, true);
      const normalizedBuyerEmail =
        typeof assignedBuyerEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(assignedBuyerEmail.trim())
          ? assignedBuyerEmail.trim().toLowerCase()
          : undefined;

      const outcome = await mutateDb((db) => {
        const aptId = `apt-${crypto.randomUUID().slice(0, 6)}`;
        const newApt: Apartment = {
          id: aptId,
          title: title.trim().slice(0, 80),
          projectName:
            typeof projectName === 'string' && projectName.trim()
              ? projectName.trim().slice(0, 80)
              : contractor.companyName ?? 'פרויקט מגורים חדש',
          type: type === 'renovation' ? 'renovation' : 'contractor',
          residentName: residentName.trim().slice(0, 60),
          contractorName: contractor.companyName ?? contractor.name,
          budgetLimit: Math.min(2000000, Math.max(5000, Math.round(Number(budgetLimit) || 75000))),
          cutoffDate:
            typeof cutoffDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cutoffDate)
              ? cutoffDate
              : '2027-03-31',
          areaSqm: Math.min(600, Math.max(25, Math.round(Number(areaSqm) || 110))),
          roomsCount: Math.min(12, Math.max(1, Number(roomsCount) || 4)),
          residentAccessMode: validAccessModes.includes(residentAccessMode)
            ? residentAccessMode
            : 'purchase_and_select',
          assignedBuyerEmail: normalizedBuyerEmail,
          floorPlanImageUrl: safePlanImg,
          floorPlanFileName:
            typeof floorPlanFileName === 'string' && floorPlanFileName.trim()
              ? floorPlanFileName.trim().slice(0, 100)
              : undefined,
          floorPlanNotes:
            typeof floorPlanNotes === 'string' && floorPlanNotes.trim()
              ? floorPlanNotes.trim().slice(0, 300)
              : undefined,
        };
        db.apartments.push(newApt);

        // If contractor provided a resident password, create/provision the buyer's login account immediately
        let buyerAccountCreated = false;
        if (typeof residentPassword === 'string' && residentPassword.trim().length >= 4) {
          const buyerEmail = normalizedBuyerEmail ?? `${aptId}@resident.myhome.local`;
          const existingIdx = db.users.findIndex(
            (u) => u.email.toLowerCase() === buyerEmail || (u.role === 'resident' && u.apartmentId === aptId)
          );
          const pwdHash = hashPassword(residentPassword.trim());
          if (existingIdx >= 0) {
            db.users[existingIdx].name = newApt.residentName;
            db.users[existingIdx].email = buyerEmail;
            db.users[existingIdx].apartmentId = aptId;
            db.users[existingIdx].passwordHash = pwdHash;
          } else {
            db.users.push({
              id: `usr-${crypto.randomUUID().slice(0, 8)}`,
              name: newApt.residentName,
              email: buyerEmail,
              role: 'resident',
              apartmentId: aptId,
              passwordHash: pwdHash,
              createdAt: new Date().toISOString(),
            });
          }
          buyerAccountCreated = true;
        }

        return { status: 201, apartment: newApt, buyerAccountCreated };
      });

      res.status(201).json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה ביצירת הדירה והעלאת התוכנית.';
      res.status(500).json({ error: message });
    }
  });

  // Contractor updates an existing apartment's floor plan, buyer assignment, and contractor-issued resident password
  app.patch('/api/apartments/:id/plan', requireContractor, async (req, res) => {
    try {
      const { id } = req.params;
      const {
        residentName,
        assignedBuyerEmail,
        residentPassword,
        residentAccessMode,
        floorPlanImageUrl,
        floorPlanFileName,
        floorPlanNotes,
      } = req.body ?? {};
      const validAccessModes: ResidentAccessMode[] = ['purchase_and_select', 'select_only', 'view_only'];

      if (residentPassword !== undefined && residentPassword !== '' && (typeof residentPassword !== 'string' || residentPassword.trim().length < 4)) {
        res.status(400).json({ error: 'סיסמת הדייר חייבת להכיל לפחות 4 תווים.' });
        return;
      }

      const safePlanImg = floorPlanImageUrl !== undefined ? sanitizeSafeUrl(floorPlanImageUrl, true) : undefined;

      const outcome = await mutateDb((db) => {
        const apt = db.apartments.find((a) => a.id === id);
        if (!apt) return { status: 404, error: 'הדירה לא נמצאה.' };

        if (typeof residentName === 'string' && residentName.trim().length >= 2) {
          apt.residentName = residentName.trim().slice(0, 60);
        }
        if (typeof assignedBuyerEmail === 'string') {
          const trimmed = assignedBuyerEmail.trim().toLowerCase();
          if (!trimmed) {
            apt.assignedBuyerEmail = undefined;
          } else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
            apt.assignedBuyerEmail = trimmed;
          } else {
            return { status: 400, error: 'כתובת האימייל של רוכש הדירה אינה תקינה.' };
          }
        }
        if (validAccessModes.includes(residentAccessMode)) {
          apt.residentAccessMode = residentAccessMode;
        }
        if (safePlanImg) {
          apt.floorPlanImageUrl = safePlanImg;
        }
        if (typeof floorPlanFileName === 'string' && floorPlanFileName.trim()) {
          apt.floorPlanFileName = floorPlanFileName.trim().slice(0, 100);
        }
        if (typeof floorPlanNotes === 'string') {
          apt.floorPlanNotes = floorPlanNotes.trim().slice(0, 300);
        }

        let credentialsUpdated = false;
        if (typeof residentPassword === 'string' && residentPassword.trim().length >= 4) {
          const buyerEmail = apt.assignedBuyerEmail ?? `${apt.id}@resident.myhome.local`;
          const existingIdx = db.users.findIndex(
            (u) =>
              (u.role === 'resident' && u.apartmentId === apt.id) ||
              (apt.assignedBuyerEmail && u.email.toLowerCase() === apt.assignedBuyerEmail)
          );
          const pwdHash = hashPassword(residentPassword.trim());
          if (existingIdx >= 0) {
            db.users[existingIdx].name = apt.residentName;
            db.users[existingIdx].email = buyerEmail;
            db.users[existingIdx].apartmentId = apt.id;
            db.users[existingIdx].passwordHash = pwdHash;
          } else {
            db.users.push({
              id: `usr-${crypto.randomUUID().slice(0, 8)}`,
              name: apt.residentName,
              email: buyerEmail,
              role: 'resident',
              apartmentId: apt.id,
              passwordHash: pwdHash,
              createdAt: new Date().toISOString(),
            });
          }
          credentialsUpdated = true;
        } else if (apt.assignedBuyerEmail) {
          // Link any existing registered resident matching that email to this apartment
          const existingResident = db.users.find(
            (u) => u.role === 'resident' && u.email.toLowerCase() === apt.assignedBuyerEmail
          );
          if (existingResident) {
            existingResident.apartmentId = apt.id;
          }
        }

        return { status: 200, apartment: apt, credentialsUpdated };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בעדכון תוכנית הדירה והרשאות הרוכש.';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/home-inventory/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const { id } = req.params;
      const { status, room } = req.body ?? {};
      const validInvStatuses: InventoryStatus[] = ['installed', 'in_transit', 'ordered', 'pending_approval'];

      const outcome = await mutateDb((db) => {
        const item = db.homeInventory.find((i) => i.id === id);
        if (!item) return { status: 404, error: 'הפריט לא נמצא במלאי הדירה.' };
        if (user.role === 'resident' && user.apartmentId && item.apartmentId !== user.apartmentId) {
          return { status: 403, error: 'אין הרשאה לעדכן מלאי של דירה אחרת.' };
        }
        if (status && validInvStatuses.includes(status)) {
          if (user.role !== 'contractor' && status === 'installed') {
            return { status: 403, error: 'רק הקבלן או מנהל האתר רשאי לאשר התקנה סופית בדירה.' };
          }
          item.status = status;
        }
        if (typeof room === 'string' && room.trim()) {
          item.room = room.trim().slice(0, 40);
        }
        item.updatedAt = new Date().toISOString();
        return { status: 200, item };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בעדכון מלאי הבית.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/favorites', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const db = await readDb();
      const favorites = db.favorites.filter((f) => f.userId === user.id);
      const notifications = db.notifications.filter((n) => n.userId === user.id);
      res.json({ favorites, notifications });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בטעינת מועדפים והתראות.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/favorites/toggle', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const { kind, itemId } = req.body ?? {};
      if ((kind !== 'product' && kind !== 'set') || typeof itemId !== 'string' || !itemId) {
        res.status(400).json({ error: 'פרטי הפריט למועדפים אינם תקינים.' });
        return;
      }

      const outcome = await mutateDb((db) => {
        const existingIdx = db.favorites.findIndex(
          (f) => f.userId === user.id && f.kind === kind && f.itemId === itemId
        );
        if (existingIdx >= 0) {
          db.favorites.splice(existingIdx, 1);
          return {
            status: 200,
            added: false,
            favorites: db.favorites.filter((f) => f.userId === user.id),
          };
        }

        let itemName = '';
        let savedPrice = 0;
        let savedStock = 1;

        if (kind === 'set') {
          const set = db.designSets.find((s) => s.id === itemId);
          if (!set) return { status: 404, error: 'הסט המבוקש לא נמצא.' };
          itemName = set.name;
          savedPrice = set.totalPrice;
          const stocks = set.items.map(
            (i) => db.products.find((p) => p.id === i.productId)?.stock ?? 1
          );
          savedStock = Math.min(...stocks);
        } else {
          const prod = db.products.find((p) => p.id === itemId);
          if (!prod) return { status: 404, error: 'המוצר המבוקש לא נמצא.' };
          itemName = prod.name;
          savedPrice = prod.price;
          savedStock = prod.stock;
        }

        const entry: FavoriteEntry = {
          id: `fav-${crypto.randomUUID().slice(0, 8)}`,
          userId: user.id,
          apartmentId: user.apartmentId,
          kind,
          itemId,
          itemName,
          savedPrice,
          savedStock,
          createdAt: new Date().toISOString(),
        };
        db.favorites.unshift(entry);
        return {
          status: 201,
          added: true,
          favorite: entry,
          favorites: db.favorites.filter((f) => f.userId === user.id),
        };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.status(outcome.status).json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בעדכון הסטים האהובים.';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const { id } = req.params;
      const outcome = await mutateDb((db) => {
        const notif = db.notifications.find((n) => n.id === id);
        if (!notif) return { status: 404, error: 'ההתראה לא נמצאה.' };
        if (notif.userId !== user.id) return { status: 403, error: 'אין הרשאה לעדכן התראה זו.' };
        notif.isRead = true;
        return { status: 200, notification: notif };
      });
      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בסימון ההתראה.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      await mutateDb((db) => {
        for (const n of db.notifications) {
          if (n.userId === user.id) n.isRead = true;
        }
      });
      res.json({ ok: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בעדכון ההתראות.';
      res.status(500).json({ error: message });
    }
  });

  async function applyProductUpdateAndNotify(
    productId: string,
    updates: { stock?: number; price?: number }
  ) {
    return mutateDb((db) => {
      const prod = db.products.find((p) => p.id === productId);
      if (!prod) return { status: 404, error: 'המוצר לא נמצא.' };

      const prevPrice = prod.price;
      const prevStock = prod.stock;

      if (updates.stock !== undefined) {
        prod.stock = updates.stock;
      }
      if (updates.price !== undefined) {
        prod.price = updates.price;
        // Recalculate affected designSets prices
        for (const set of db.designSets) {
          let touched = false;
          for (const item of set.items) {
            if (item.productId === prod.id) {
              item.unitPrice = updates.price;
              touched = true;
            }
          }
          if (touched) {
            set.totalPrice = set.items.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0);
          }
        }
      }

      const priceDropped = updates.price !== undefined && updates.price < prevPrice;
      const backInStock = updates.stock !== undefined && prevStock === 0 && updates.stock > 0;

      let notificationsCreated = 0;
      if (priceDropped || backInStock) {
        // Find all designSets containing this product
        const setsWithProd = db.designSets.filter((s) =>
          s.items.some((it) => it.productId === prod.id)
        );
        const setIdSet = new Set(setsWithProd.map((s) => s.id));

        // Group matching favorites by userId
        const userWatchMap = new Map<string, { apartmentId?: string; setNames: Set<string> }>();
        for (const fav of db.favorites) {
          if (fav.kind === 'product' && fav.itemId === prod.id) {
            const cur = userWatchMap.get(fav.userId) ?? {
              apartmentId: fav.apartmentId,
              setNames: new Set<string>(),
            };
            cur.setNames.add('רשימת הפריטים האהובים');
            userWatchMap.set(fav.userId, cur);
          } else if (fav.kind === 'set' && setIdSet.has(fav.itemId)) {
            const cur = userWatchMap.get(fav.userId) ?? {
              apartmentId: fav.apartmentId,
              setNames: new Set<string>(),
            };
            cur.setNames.add(fav.itemName);
            userWatchMap.set(fav.userId, cur);
          }
        }

        const now = new Date().toISOString();
        for (const [targetUserId, info] of userWatchMap.entries()) {
          const setNames = Array.from(info.setNames);
          if (priceDropped) {
            const notif: ResidentNotification = {
              id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
              userId: targetUserId,
              apartmentId: info.apartmentId,
              type: 'price_drop',
              productId: prod.id,
              productName: prod.name,
              storeName: prod.storeName,
              oldValue: prevPrice,
              newValue: prod.price,
              setNames,
              message: `ירידת מחיר: "${prod.name}" מתוך ${setNames.join(', ')} ירד מ-₪${prevPrice.toLocaleString('he-IL')} ל-₪${prod.price.toLocaleString('he-IL')}.`,
              isRead: false,
              createdAt: now,
            };
            db.notifications.unshift(notif);
            notificationsCreated += 1;
          }
          if (backInStock) {
            const notif: ResidentNotification = {
              id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
              userId: targetUserId,
              apartmentId: info.apartmentId,
              type: 'back_in_stock',
              productId: prod.id,
              productName: prod.name,
              storeName: prod.storeName,
              oldValue: prevStock,
              newValue: prod.stock,
              setNames,
              message: `חזר למלאי: "${prod.name}" מתוך ${setNames.join(', ')} זמין כעת לרכישה (${prod.stock} ${prod.unit}).`,
              isRead: false,
              createdAt: now,
            };
            db.notifications.unshift(notif);
            notificationsCreated += 1;
          }
        }
        db.notifications = db.notifications.slice(0, 100);
      }

      return { status: 200, product: prod, notificationsCreated };
    });
  }

  app.get('/api/products/lookup', async (req, res) => {
    try {
      const rawCode =
        typeof req.query.code === 'string'
          ? req.query.code.trim().slice(0, 1200)
          : typeof req.query.productId === 'string'
            ? req.query.productId.trim().slice(0, 200)
            : '';

      if (!rawCode) {
        res.status(400).json({ error: 'יש לספק קוד QR או מזהה מוצר לחיפוש.' });
        return;
      }

      let extractedProductId = '';
      let extractedSku = '';

      // 1. JSON QR payload
      if (rawCode.startsWith('{') && rawCode.endsWith('}')) {
        try {
          const parsed = JSON.parse(rawCode) as Record<string, unknown>;
          if (typeof parsed.productId === 'string') extractedProductId = parsed.productId.trim().slice(0, 120);
          else if (typeof parsed.id === 'string') extractedProductId = parsed.id.trim().slice(0, 120);
          if (typeof parsed.sku === 'string') extractedSku = parsed.sku.trim().slice(0, 120);
        } catch {
          // Continue with other formats
        }
      }

      // 2. MYHOME-QR pipe payload
      if (rawCode.toUpperCase().startsWith('MYHOME-QR|')) {
        for (const part of rawCode.split('|').slice(1)) {
          const idx = part.indexOf(':');
          if (idx <= 0) continue;
          const key = part.slice(0, idx).trim().toUpperCase();
          const val = part.slice(idx + 1).trim().slice(0, 120);
          if (key === 'ID' || key === 'PID' || key === 'PRODUCTID') extractedProductId = val;
          if (key === 'SKU') extractedSku = val;
        }
      }

      // 3. URL format (?productId=, ?id=, ?sku=, /products/<id>)
      let urlQueryTokens = '';
      try {
        const parsedUrl = new URL(rawCode);
        if (parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:') {
          const qpId =
            parsedUrl.searchParams.get('productId') ??
            parsedUrl.searchParams.get('product_id') ??
            parsedUrl.searchParams.get('id') ??
            '';
          const qpSku = parsedUrl.searchParams.get('sku') ?? '';
          if (qpId && !extractedProductId) extractedProductId = qpId.trim().slice(0, 120);
          if (qpSku && !extractedSku) extractedSku = qpSku.trim().slice(0, 120);

          const pathMatch = /\/(?:products?|items?|p)\/([A-Za-z0-9_-]{2,80})/i.exec(parsedUrl.pathname);
          if (pathMatch?.[1] && !extractedProductId) {
            extractedProductId = pathMatch[1].trim();
          }
          const qParam = parsedUrl.searchParams.get('q') ?? '';
          urlQueryTokens = decodeURIComponent(`${qParam} ${parsedUrl.pathname}`).toLowerCase();
        }
      } catch {
        // Not a URL
      }

      const db = await readDb();
      const normRaw = rawCode.toLowerCase();
      let matchedProduct = null as (typeof db.products)[number] | null;
      let matchSource: 'id' | 'sku' | 'url_or_name' | 'none' = 'none';

      if (extractedProductId) {
        matchedProduct =
          db.products.find((p) => p.id.toLowerCase() === extractedProductId.toLowerCase()) ?? null;
        if (matchedProduct) matchSource = 'id';
      }
      if (!matchedProduct && extractedSku) {
        matchedProduct =
          db.products.find((p) => p.sku.toLowerCase() === extractedSku.toLowerCase()) ?? null;
        if (matchedProduct) matchSource = 'sku';
      }
      if (!matchedProduct) {
        matchedProduct =
          db.products.find((p) => p.id.toLowerCase() === normRaw) ?? null;
        if (matchedProduct) {
          extractedProductId = matchedProduct.id;
          matchSource = 'id';
        }
      }
      if (!matchedProduct) {
        matchedProduct =
          db.products.find(
            (p) =>
              p.sku.toLowerCase() === normRaw ||
              (normRaw.length >= 4 && p.sku.toLowerCase().includes(normRaw))
          ) ?? null;
        if (matchedProduct) {
          extractedSku = matchedProduct.sku;
          matchSource = 'sku';
        }
      }
      if (!matchedProduct && (urlQueryTokens || normRaw.length >= 4)) {
        const searchSpace = urlQueryTokens || normRaw;
        matchedProduct =
          db.products.find((p) => {
            if (p.externalUrl && p.externalUrl.toLowerCase() === normRaw) return true;
            const nameLower = p.name.toLowerCase();
            const modelTokens = nameLower.match(/[a-z\u00c0-\u024f]{4,}/g) ?? [];
            if (modelTokens.some((tok) => searchSpace.includes(tok))) return true;
            return searchSpace.length >= 4 && nameLower.includes(searchSpace);
          }) ?? null;
        if (matchedProduct) matchSource = 'url_or_name';
      }

      res.json({
        matched: Boolean(matchedProduct),
        extractedProductId: matchedProduct?.id ?? (extractedProductId || null),
        extractedSku: matchedProduct?.sku ?? (extractedSku || null),
        matchSource,
        product: matchedProduct,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בזיהוי קוד ה-QR.';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/products/:id', requireSupplierOrContractor, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const { id } = req.params;
      const { stock, price } = req.body ?? {};
      const updates: { stock?: number; price?: number } = {};

      if (user.role === 'supplier') {
        const dbCheck = await readDb();
        const existingProd = dbCheck.products.find((p) => p.id === id);
        if (!existingProd) {
          res.status(404).json({ error: 'המוצר לא נמצא.' });
          return;
        }
        if (!user.storeId || existingProd.storeId !== user.storeId) {
          res.status(403).json({ error: 'ספק רשאי לעדכן מוצרים של החנות המשויכת אליו בלבד.' });
          return;
        }
      }

      if (stock !== undefined) {
        const nextStock = Math.round(Number(stock));
        if (!Number.isFinite(nextStock) || nextStock < 0 || nextStock > 10000) {
          res.status(400).json({ error: 'כמות המלאי אינה תקינה.' });
          return;
        }
        updates.stock = nextStock;
      }
      if (price !== undefined) {
        const nextPrice = Math.round(Number(price));
        if (!Number.isFinite(nextPrice) || nextPrice < 10 || nextPrice > 500000) {
          res.status(400).json({ error: 'המחיר ליחידה אינו תקין.' });
          return;
        }
        updates.price = nextPrice;
      }
      if (updates.stock === undefined && updates.price === undefined) {
        res.status(400).json({ error: 'יש לספק מחיר או כמות מלאי לעדכון.' });
        return;
      }

      const outcome = await applyProductUpdateAndNotify(String(id), updates);
      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בעדכון המוצר.';
      res.status(500).json({ error: message });
    }
  });

  // Supplier (own store only) or Contractor (any store) batch-updates price and/or stock for multiple products
  app.patch(
    '/api/supplier/products/batch',
    requireSupplierOrContractor,
    async (req: AuthenticatedRequest, res) => {
      try {
        const user = req.authUser!;
        const { productIds, priceUpdate, stockUpdate } = req.body ?? {};

        if (!Array.isArray(productIds) || productIds.length === 0) {
          res.status(400).json({ error: 'יש לבחור לפחות מוצר אחד לעדכון קבוצתי.' });
          return;
        }
        if (productIds.length > 250) {
          res.status(400).json({ error: 'ניתן לעדכן עד 250 מוצרים בפעולה קבוצתית אחת.' });
          return;
        }

        const uniqueIds = Array.from(
          new Set(
            productIds
              .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
              .map((id) => id.trim())
          )
        );
        if (uniqueIds.length === 0) {
          res.status(400).json({ error: 'מזהי המוצרים שנשלחו אינם תקינים.' });
          return;
        }

        const allowedPriceModes = ['set', 'percent', 'delta'] as const;
        const allowedStockModes = ['set', 'delta'] as const;

        let validPriceUpdate: { mode: 'set' | 'percent' | 'delta'; value: number } | undefined;
        if (priceUpdate !== undefined && priceUpdate !== null) {
          const mode = priceUpdate.mode;
          const value = Number(priceUpdate.value);
          if (
            !allowedPriceModes.includes(mode) ||
            !Number.isFinite(value)
          ) {
            res.status(400).json({ error: 'הגדרת עדכון המחיר אינה תקינה.' });
            return;
          }
          if (mode === 'set' && (value < 10 || value > 500000)) {
            res.status(400).json({ error: 'מחיר אחיד חייב להיות בין ₪10 ל-₪500,000.' });
            return;
          }
          if (mode === 'percent' && (value < -90 || value > 500)) {
            res.status(400).json({ error: 'שינוי אחוזי במחיר חייב להיות בין -90% ל-+500%.' });
            return;
          }
          if (mode === 'delta' && (value < -400000 || value > 400000)) {
            res.status(400).json({ error: 'הפרש המחיר חורג מהטווח המותר.' });
            return;
          }
          validPriceUpdate = { mode, value };
        }

        let validStockUpdate: { mode: 'set' | 'delta'; value: number } | undefined;
        if (stockUpdate !== undefined && stockUpdate !== null) {
          const mode = stockUpdate.mode;
          const value = Math.round(Number(stockUpdate.value));
          if (!allowedStockModes.includes(mode) || !Number.isFinite(value)) {
            res.status(400).json({ error: 'הגדרת עדכון המלאי אינה תקינה.' });
            return;
          }
          if (mode === 'set' && (value < 0 || value > 10000)) {
            res.status(400).json({ error: 'כמות מלאי אחידה חייבת להיות בין 0 ל-10,000.' });
            return;
          }
          if (mode === 'delta' && (value < -10000 || value > 10000)) {
            res.status(400).json({ error: 'שינוי המלאי חורג מהטווח המותר.' });
            return;
          }
          validStockUpdate = { mode, value };
        }

        if (!validPriceUpdate && !validStockUpdate) {
          res.status(400).json({ error: 'יש להגדיר עדכון מחיר או עדכון מלאי (או שניהם).' });
          return;
        }

        if (user.role === 'supplier' && !user.storeId) {
          res.status(403).json({ error: 'לא משויכת חנות פעילה לחשבון הספק.' });
          return;
        }

        const outcome = await mutateDb((db) => {
          const targetProducts: Product[] = [];
          for (const id of uniqueIds) {
            const prod = db.products.find((p) => p.id === id);
            if (!prod) {
              return { status: 404 as const, error: `המוצר (${id}) לא נמצא בקטלוג.` };
            }
            if (user.role === 'supplier' && prod.storeId !== user.storeId) {
              return {
                status: 403 as const,
                error: 'ספק רשאי לבצע עדכון קבוצתי רק על מוצרי החנות המשויכת אליו.',
              };
            }
            targetProducts.push(prod);
          }

          const now = new Date().toISOString();
          let notificationsCreated = 0;
          const touchedPriceMap = new Map<string, number>();

          for (const prod of targetProducts) {
            const prevPrice = prod.price;
            const prevStock = prod.stock;

            if (validPriceUpdate) {
              let computedPrice = prevPrice;
              if (validPriceUpdate.mode === 'set') {
                computedPrice = Math.round(validPriceUpdate.value);
              } else if (validPriceUpdate.mode === 'percent') {
                computedPrice = Math.round(prevPrice * (1 + validPriceUpdate.value / 100));
              } else if (validPriceUpdate.mode === 'delta') {
                computedPrice = Math.round(prevPrice + validPriceUpdate.value);
              }
              prod.price = Math.max(10, Math.min(500000, computedPrice));
              if (prod.price !== prevPrice) {
                touchedPriceMap.set(prod.id, prod.price);
              }
            }

            if (validStockUpdate) {
              let computedStock = prevStock;
              if (validStockUpdate.mode === 'set') {
                computedStock = validStockUpdate.value;
              } else if (validStockUpdate.mode === 'delta') {
                computedStock = prevStock + validStockUpdate.value;
              }
              prod.stock = Math.max(0, Math.min(10000, Math.round(computedStock)));
            }

            const priceDropped = prod.price < prevPrice;
            const backInStock = prevStock === 0 && prod.stock > 0;

            if (priceDropped || backInStock) {
              const setsWithProd = db.designSets.filter((s) =>
                s.items.some((it) => it.productId === prod.id)
              );
              const setIdSet = new Set(setsWithProd.map((s) => s.id));

              const userWatchMap = new Map<string, { apartmentId?: string; setNames: Set<string> }>();
              for (const fav of db.favorites) {
                if (fav.kind === 'product' && fav.itemId === prod.id) {
                  const cur = userWatchMap.get(fav.userId) ?? {
                    apartmentId: fav.apartmentId,
                    setNames: new Set<string>(),
                  };
                  cur.setNames.add('רשימת הפריטים האהובים');
                  userWatchMap.set(fav.userId, cur);
                } else if (fav.kind === 'set' && setIdSet.has(fav.itemId)) {
                  const cur = userWatchMap.get(fav.userId) ?? {
                    apartmentId: fav.apartmentId,
                    setNames: new Set<string>(),
                  };
                  cur.setNames.add(fav.itemName);
                  userWatchMap.set(fav.userId, cur);
                }
              }

              for (const [targetUserId, info] of userWatchMap.entries()) {
                const setNames = Array.from(info.setNames);
                if (priceDropped) {
                  db.notifications.unshift({
                    id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
                    userId: targetUserId,
                    apartmentId: info.apartmentId,
                    type: 'price_drop',
                    productId: prod.id,
                    productName: prod.name,
                    storeName: prod.storeName,
                    oldValue: prevPrice,
                    newValue: prod.price,
                    setNames,
                    message: `ירידת מחיר: "${prod.name}" מתוך ${setNames.join(', ')} ירד מ-₪${prevPrice.toLocaleString('he-IL')} ל-₪${prod.price.toLocaleString('he-IL')}.`,
                    isRead: false,
                    createdAt: now,
                  });
                  notificationsCreated += 1;
                }
                if (backInStock) {
                  db.notifications.unshift({
                    id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
                    userId: targetUserId,
                    apartmentId: info.apartmentId,
                    type: 'back_in_stock',
                    productId: prod.id,
                    productName: prod.name,
                    storeName: prod.storeName,
                    oldValue: prevStock,
                    newValue: prod.stock,
                    setNames,
                    message: `חזר למלאי: "${prod.name}" מתוך ${setNames.join(', ')} זמין כעת לרכישה (${prod.stock} ${prod.unit}).`,
                    isRead: false,
                    createdAt: now,
                  });
                  notificationsCreated += 1;
                }
              }
            }
          }

          if (touchedPriceMap.size > 0) {
            for (const set of db.designSets) {
              let touched = false;
              for (const item of set.items) {
                const updatedPrice = touchedPriceMap.get(item.productId);
                if (updatedPrice !== undefined) {
                  item.unitPrice = updatedPrice;
                  touched = true;
                }
              }
              if (touched) {
                set.totalPrice = set.items.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0);
              }
            }
          }

          if (notificationsCreated > 0) {
            db.notifications = db.notifications.slice(0, 100);
          }

          return {
            status: 200 as const,
            ok: true,
            updatedCount: targetProducts.length,
            notificationsCreated,
            updatedProducts: targetProducts,
          };
        });

        if ('error' in outcome) {
          res.status(outcome.status).json({ error: outcome.error });
          return;
        }
        res.json({
          ok: outcome.ok,
          updatedCount: outcome.updatedCount,
          notificationsCreated: outcome.notificationsCreated,
          updatedProducts: outcome.updatedProducts,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'שגיאה בעדכון הקבוצתי של המוצרים.';
        res.status(500).json({ error: message });
      }
    }
  );

  // Supplier (own store) or Contractor (any store) creates a new product in the mall
  app.post('/api/products', requireSupplierOrContractor, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const {
        storeId,
        name,
        category,
        price,
        unit,
        stock,
        dimensions,
        material,
        colorHex,
        description,
        externalUrl,
      } = req.body ?? {};

      const targetStoreId = user.role === 'supplier' ? user.storeId : storeId;
      if (typeof targetStoreId !== 'string' || !targetStoreId.trim()) {
        res.status(400).json({ error: 'יש לשייך חנות פעילה לפני הוספת מוצר.' });
        return;
      }
      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'יש להזין שם מוצר (לפחות 2 תווים).' });
        return;
      }
      const parsedPrice = Math.round(Number(price));
      const parsedStock = Math.round(Number(stock));
      if (!Number.isFinite(parsedPrice) || parsedPrice < 10 || parsedPrice > 500000) {
        res.status(400).json({ error: 'המחיר חייב להיות בין 10 ל-500,000 ש"ח.' });
        return;
      }
      if (!Number.isFinite(parsedStock) || parsedStock < 0 || parsedStock > 10000) {
        res.status(400).json({ error: 'כמות המלאי אינה תקינה.' });
        return;
      }

      const safeExtUrl = sanitizeSafeUrl(externalUrl, false);
      const outcome = await mutateDb((db) => {
        const store = db.stores.find((s) => s.id === targetStoreId);
        if (!store) return { status: 404, error: 'החנות שנבחרה לא נמצאה בקניון.' };

        const newProd: Product = {
          id: `prod-${crypto.randomUUID().slice(0, 8)}`,
          sku: `SP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
          name: name.trim().slice(0, 100),
          storeId: store.id,
          storeName: store.name,
          category: typeof category === 'string' && category.trim() ? category.trim().slice(0, 40) : 'ריהוט',
          price: parsedPrice,
          unit: typeof unit === 'string' && unit.trim() ? unit.trim().slice(0, 20) : 'יחידה',
          stock: parsedStock,
          leadTimeDays: 7,
          dimensions: typeof dimensions === 'string' && dimensions.trim() ? dimensions.trim().slice(0, 60) : '180×90×75 ס"מ',
          material: typeof material === 'string' && material.trim() ? material.trim().slice(0, 80) : 'חומר גימור איכותי',
          colorHex:
            typeof colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(colorHex.trim())
              ? colorHex.trim()
              : '#D8CFC0',
          suitableFor: ['contractor', 'renovation'],
          externalUrl: safeExtUrl,
          description:
            typeof description === 'string' && description.trim()
              ? description.trim().slice(0, 350)
              : `פריט חדש מאת ${store.name}.`,
        };
        db.products.unshift(newProd);
        return { status: 201, product: newProd };
      });

      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.status(201).json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בהוספת המוצר.';
      res.status(500).json({ error: message });
    }
  });

  // Bulk merchandise upload for Suppliers (own store only) or Contractors (chosen store)
  app.post('/api/supplier/products/import', requireSupplierOrContractor, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const {
        storeId,
        items,
        csvText,
        updateExistingBySku = true,
        markMissingOutOfStock = false,
      } = req.body ?? {};
      const targetStoreId = user.role === 'supplier' ? user.storeId : storeId;

      if (typeof targetStoreId !== 'string' || !targetStoreId.trim()) {
        res.status(400).json({ error: 'יש לשייך חנות פעילה לפני העלאת קובץ סחורה.' });
        return;
      }

      const ALLOWED_PRODUCT_CATS = ['ריהוט', 'ריצוף וחיפוי', 'מטבח ונגרות', 'תאורה', 'דלתות וחלונות'];
      const CATEGORY_FALLBACK_IMAGES: Record<string, string> = {
        'ריהוט': '/src/assets/images/houzz_scandi_ikea_living_1796125342966.jpg',
        'ריצוף וחיפוי': '/src/assets/images/mall_materials_palette_1796111897463.jpg',
        'מטבח ונגרות': '/src/assets/images/mall_kitchen_showcase_1796111896886.jpg',
        'תאורה': '/src/assets/images/houzz_lighting_gallery_1796125341633.jpg',
        'דלתות וחלונות': '/src/assets/images/houzz_doors_windows_1796125342118.jpg',
      };

      const normalizeImportCategory = (raw: unknown): string => {
        const clean = typeof raw === 'string' ? raw.trim() : '';
        if (ALLOWED_PRODUCT_CATS.includes(clean)) return clean;
        const lower = clean.toLowerCase();
        if (lower.includes('מטבח') || lower.includes('נגר') || lower.includes('kitchen')) return 'מטבח ונגרות';
        if (lower.includes('ריצוף') || lower.includes('חיפוי') || lower.includes('אריח') || lower.includes('פרקט') || lower.includes('tile')) {
          return 'ריצוף וחיפוי';
        }
        if (lower.includes('תאור') || lower.includes('מנור') || lower.includes('light') || lower.includes('lamp')) return 'תאורה';
        if (lower.includes('דלת') || lower.includes('חלון') || lower.includes('door') || lower.includes('window')) return 'דלתות וחלונות';
        return 'ריהוט';
      };

      const normalizeTags = (raw: unknown): string[] => {
        const list = Array.isArray(raw)
          ? raw.map((v) => String(v ?? ''))
          : typeof raw === 'string'
            ? raw.split(/[|,;]+/)
            : [];
        const seen = new Set<string>();
        const result: string[] = [];
        for (const t of list) {
          const clean = t.trim().slice(0, 24);
          if (clean.length >= 2 && !seen.has(clean.toLowerCase())) {
            seen.add(clean.toLowerCase());
            result.push(clean);
            if (result.length >= 6) break;
          }
        }
        return result;
      };

      // Optional server-side RFC-4180 CSV parsing if caller uploads raw csvText directly
      const parseServerCsv = (rawCsv: string): Array<Record<string, unknown>> => {
        const cleanText = rawCsv.replace(/^\uFEFF/, '').slice(0, 2 * 1024 * 1024);
        const firstLine = cleanText.split(/\r?\n/)[0] ?? '';
        const delimiter = (firstLine.match(/;/g) ?? []).length > (firstLine.match(/,/g) ?? []).length ? ';' : ',';
        const rows: string[][] = [];
        let row: string[] = [];
        let cell = '';
        let inQuotes = false;

        for (let i = 0; i < cleanText.length; i++) {
          const ch = cleanText[i];
          const next = cleanText[i + 1];
          if (inQuotes) {
            if (ch === '"' && next === '"') {
              cell += '"';
              i++;
            } else if (ch === '"') {
              inQuotes = false;
            } else {
              cell += ch;
            }
          } else if (ch === '"') {
            inQuotes = true;
          } else if (ch === delimiter) {
            row.push(cell.trim());
            cell = '';
          } else if (ch === '\r' && next === '\n') {
            row.push(cell.trim());
            if (row.some((c) => c.length > 0)) rows.push(row);
            row = [];
            cell = '';
            i++;
          } else if (ch === '\n' || ch === '\r') {
            row.push(cell.trim());
            if (row.some((c) => c.length > 0)) rows.push(row);
            row = [];
            cell = '';
          } else {
            cell += ch;
          }
        }
        row.push(cell.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        if (rows.length < 2) return [];

        const mapCol = (hRaw: string): string => {
          const h = hRaw.trim().toLowerCase().replace(/["״׳']/g, '');
          if (['name', 'title', 'product', 'שם', 'שם מוצר', 'שם המוצר', 'פריט', 'שם פריט'].includes(h)) return 'name';
          if (['sku', 'code', 'מקט', 'קוד', 'קוד מוצר'].includes(h)) return 'sku';
          if (['category', 'קטגוריה', 'מחלקה', 'סוג'].includes(h)) return 'category';
          if (['tags', 'categorytags', 'category_tags', 'תגיות', 'תגיות קטגוריה', 'תגים'].includes(h)) return 'tags';
          if (['price', 'cost', 'מחיר', 'מחיר ליחידה', 'עלות'].includes(h)) return 'price';
          if (['unit', 'יחידה', 'יחידת מידה'].includes(h)) return 'unit';
          if (['stock', 'qty', 'quantity', 'מלאי', 'כמות', 'זמינות'].includes(h)) return 'stock';
          if (['leadtimedays', 'leadtime', 'delivery', 'ימי אספקה', 'אספקה', 'זמן אספקה'].includes(h)) return 'leadTimeDays';
          if (['dimensions', 'size', 'מידות', 'גודל'].includes(h)) return 'dimensions';
          if (['material', 'חומר', 'חומר גימור', 'גימור'].includes(h)) return 'material';
          if (['description', 'desc', 'תיאור', 'פירוט'].includes(h)) return 'description';
          if (['imageurl', 'image', 'תמונה', 'קישור תמונה'].includes(h)) return 'imageUrl';
          if (['externalurl', 'url', 'link', 'קישור', 'קישור מוצר', 'אתר'].includes(h)) return 'externalUrl';
          return h;
        };

        const headers = rows[0].map(mapCol);
        return rows.slice(1).map((r) => {
          const obj: Record<string, unknown> = {};
          r.forEach((val, idx) => {
            const k = headers[idx];
            if (k) obj[k] = val;
          });
          return obj;
        });
      };

      const sourceItems: unknown[] =
        Array.isArray(items) && items.length > 0
          ? items
          : typeof csvText === 'string' && csvText.trim().length > 0
            ? parseServerCsv(csvText)
            : [];

      if (sourceItems.length === 0) {
        res.status(400).json({ error: 'לא נמצאו פריטים תקינים בקובץ להעלאה.' });
        return;
      }

      const boundedItems = sourceItems.slice(0, 500);

      const outcome = await mutateDb((db) => {
        const store = db.stores.find((s) => s.id === targetStoreId);
        if (!store) return { ok: false as const, status: 404, error: 'החנות שנבחרה לא נמצאה בקניון.' };

        let createdCount = 0;
        let updatedCount = 0;
        let skippedCount = 0;
        let outOfStockMarkedCount = 0;
        let notificationsCreated = 0;
        const touchedProductIds = new Set<string>();
        const now = new Date().toISOString();

        for (const raw of boundedItems) {
          if (!raw || typeof raw !== 'object') {
            skippedCount++;
            continue;
          }
          const rec = raw as Record<string, unknown>;
          const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 120) : '';
          const parsedPrice = Math.round(
            typeof rec.price === 'string'
              ? Number(rec.price.replace(/[₪,\s]/g, '').trim())
              : Number(rec.price)
          );
          if (name.length < 2 || !Number.isFinite(parsedPrice) || parsedPrice < 10 || parsedPrice > 500000) {
            skippedCount++;
            continue;
          }

          const rawSku = typeof rec.sku === 'string' ? rec.sku.trim().slice(0, 40) : '';
          const sku = rawSku || `SP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
          const category = normalizeImportCategory(rec.category);
          const tags = normalizeTags(rec.tags);
          const parsedStock = Math.round(
            typeof rec.stock === 'string'
              ? Number(rec.stock.replace(/[,\s]/g, '').trim())
              : Number(rec.stock ?? 10)
          );
          const stock = Number.isFinite(parsedStock) ? Math.min(50000, Math.max(0, parsedStock)) : 10;
          const parsedLead = Math.round(Number(rec.leadTimeDays ?? 7));
          const leadTimeDays = Number.isFinite(parsedLead) ? Math.min(120, Math.max(1, parsedLead)) : 7;
          const unit = typeof rec.unit === 'string' && rec.unit.trim() ? rec.unit.trim().slice(0, 20) : 'יחידה';
          const dimensions =
            typeof rec.dimensions === 'string' && rec.dimensions.trim()
              ? rec.dimensions.trim().slice(0, 60)
              : '180×90×75 ס"מ';
          const material =
            typeof rec.material === 'string' && rec.material.trim()
              ? rec.material.trim().slice(0, 80)
              : 'חומר גימור איכותי';
          const description =
            typeof rec.description === 'string' && rec.description.trim()
              ? rec.description.trim().slice(0, 350)
              : `פריט סחורה מאת ${store.name}.`;
          const colorHex =
            typeof rec.colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(rec.colorHex.trim())
              ? rec.colorHex.trim()
              : '#D8CFC0';
          const imageUrl = sanitizeSafeUrl(rec.imageUrl, false);
          const externalUrl = sanitizeSafeUrl(rec.externalUrl, false);

          const existing =
            Boolean(updateExistingBySku) && rawSku
              ? db.products.find((p) => p.storeId === store.id && p.sku.toLowerCase() === rawSku.toLowerCase())
              : undefined;

          if (existing) {
            const prevPrice = existing.price;
            const prevStock = existing.stock;

            existing.name = name;
            existing.category = category;
            if (tags.length > 0) existing.tags = tags;
            existing.price = parsedPrice;
            existing.unit = unit;
            existing.stock = stock;
            existing.leadTimeDays = leadTimeDays;
            existing.dimensions = dimensions;
            existing.material = material;
            existing.description = description;
            if (imageUrl) existing.imageUrl = imageUrl;
            if (externalUrl) existing.externalUrl = externalUrl;
            touchedProductIds.add(existing.id);
            updatedCount++;

            // Recalculate affected designSets totals when price changed
            if (parsedPrice !== prevPrice) {
              for (const set of db.designSets) {
                let touched = false;
                for (const it of set.items) {
                  if (it.productId === existing.id) {
                    it.unitPrice = parsedPrice;
                    touched = true;
                  }
                }
                if (touched) {
                  set.totalPrice = set.items.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0);
                }
              }
            }

            // Trigger resident Wishlist alerts on price drops or back-in-stock updates
            const priceDropped = parsedPrice < prevPrice;
            const backInStock = prevStock === 0 && stock > 0;
            if (priceDropped || backInStock) {
              const setsWithProd = db.designSets.filter((s) =>
                s.items.some((it) => it.productId === existing.id)
              );
              const setIdSet = new Set(setsWithProd.map((s) => s.id));
              const userWatchMap = new Map<string, { apartmentId?: string; setNames: Set<string> }>();
              for (const fav of db.favorites) {
                if (fav.kind === 'product' && fav.itemId === existing.id) {
                  const cur = userWatchMap.get(fav.userId) ?? {
                    apartmentId: fav.apartmentId,
                    setNames: new Set<string>(),
                  };
                  cur.setNames.add('רשימת הפריטים האהובים');
                  userWatchMap.set(fav.userId, cur);
                } else if (fav.kind === 'set' && setIdSet.has(fav.itemId)) {
                  const cur = userWatchMap.get(fav.userId) ?? {
                    apartmentId: fav.apartmentId,
                    setNames: new Set<string>(),
                  };
                  cur.setNames.add(fav.itemName);
                  userWatchMap.set(fav.userId, cur);
                }
              }

              for (const [targetUserId, info] of userWatchMap.entries()) {
                const setNames = Array.from(info.setNames);
                if (priceDropped) {
                  db.notifications.unshift({
                    id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
                    userId: targetUserId,
                    apartmentId: info.apartmentId,
                    type: 'price_drop',
                    productId: existing.id,
                    productName: existing.name,
                    storeName: existing.storeName,
                    oldValue: prevPrice,
                    newValue: existing.price,
                    setNames,
                    message: `ירידת מחיר (עדכון מלאי CSV): "${existing.name}" ירד מ-₪${prevPrice.toLocaleString('he-IL')} ל-₪${existing.price.toLocaleString('he-IL')}.`,
                    isRead: false,
                    createdAt: now,
                  });
                  notificationsCreated++;
                }
                if (backInStock) {
                  db.notifications.unshift({
                    id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
                    userId: targetUserId,
                    apartmentId: info.apartmentId,
                    type: 'back_in_stock',
                    productId: existing.id,
                    productName: existing.name,
                    storeName: existing.storeName,
                    oldValue: prevStock,
                    newValue: existing.stock,
                    setNames,
                    message: `חזר למלאי (עדכון מלאי CSV): "${existing.name}" זמין כעת לרכישה (${existing.stock} ${existing.unit}).`,
                    isRead: false,
                    createdAt: now,
                  });
                  notificationsCreated++;
                }
              }
            }
          } else {
            const newProd: Product = {
              id: `prod-${crypto.randomUUID().slice(0, 8)}`,
              sku,
              name,
              storeId: store.id,
              storeName: store.name,
              category,
              tags: tags.length > 0 ? tags : [category],
              price: parsedPrice,
              unit,
              stock,
              leadTimeDays,
              dimensions,
              material,
              colorHex,
              suitableFor: ['contractor', 'renovation'],
              imageUrl: imageUrl ?? CATEGORY_FALLBACK_IMAGES[category] ?? CATEGORY_FALLBACK_IMAGES['ריהוט'],
              externalUrl,
              description,
            };
            db.products.unshift(newProd);
            touchedProductIds.add(newProd.id);
            createdCount++;
          }
        }

        // Full-inventory CSV sync: optionally mark untouched SKUs in this store as out of stock
        if (Boolean(markMissingOutOfStock) && (createdCount > 0 || updatedCount > 0)) {
          for (const p of db.products) {
            if (p.storeId === store.id && !touchedProductIds.has(p.id) && p.stock > 0) {
              p.stock = 0;
              outOfStockMarkedCount++;
            }
          }
        }

        if (notificationsCreated > 0) {
          db.notifications = db.notifications.slice(0, 100);
        }

        const totalInStore = db.products.filter((p) => p.storeId === store.id).length;
        return {
          ok: true as const,
          status: 200,
          storeName: store.name,
          createdCount,
          updatedCount,
          skippedCount,
          outOfStockMarkedCount,
          notificationsCreated,
          totalInStore,
        };
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בטעינת קובץ הסחורה.';
      res.status(500).json({ error: message });
    }
  });

  // Safe, role-scoped JSON file import endpoint (stores, products, designSets, apartments, homeInventory)
  app.post('/api/import/json', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const payload = req.body;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        res.status(400).json({ error: 'קובץ ה-JSON חייב להכיל אובייקט תקין (לדוגמה: { "products": [...], "stores": [...] }).' });
        return;
      }
      if (user.role === 'guest_shopper') {
        res.status(403).json({ error: 'ייבוא נתונים לקטלוג או לפרויקט זמין לדיירים, ספקים וקבלנים מחוברים.' });
        return;
      }

      const rawStores = Array.isArray(payload.stores) ? payload.stores.slice(0, 100) : [];
      const rawProducts = Array.isArray(payload.products) ? payload.products.slice(0, 200) : [];
      const rawSets = Array.isArray(payload.designSets)
        ? payload.designSets.slice(0, 50)
        : Array.isArray(payload.sets)
          ? payload.sets.slice(0, 50)
          : [];
      const rawApartments = Array.isArray(payload.apartments) ? payload.apartments.slice(0, 50) : [];
      const rawInventory = Array.isArray(payload.homeInventory) ? payload.homeInventory.slice(0, 200) : [];

      if (
        rawStores.length === 0 &&
        rawProducts.length === 0 &&
        rawSets.length === 0 &&
        rawApartments.length === 0 &&
        rawInventory.length === 0
      ) {
        res.status(400).json({
          error: 'לא נמצאו רשומות תואמות בקובץ (נתמכים: stores, products, designSets, apartments, homeInventory).',
        });
        return;
      }

      const outcome = await mutateDb((db) => {
        let importedStores = 0;
        let importedProducts = 0;
        let importedSets = 0;
        let importedApartments = 0;
        let importedInventory = 0;
        let skipped = 0;

        // 1. Stores (contractor only)
        if (user.role === 'contractor') {
          for (const raw of rawStores) {
            if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string' || raw.name.trim().length < 2) {
              skipped += 1;
              continue;
            }
            const id =
              typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{3,50}$/.test(raw.id)
                ? raw.id
                : `store-imp-${crypto.randomUUID().slice(0, 6)}`;
            const category: StoreCategory = ALLOWED_STORE_CATEGORIES.includes(raw.category)
              ? raw.category
              : 'ריהוט וחדרי שינה';
            const cleanStore: Store = {
              id,
              name: raw.name.trim().slice(0, 80),
              category,
              specialty: typeof raw.specialty === 'string' && raw.specialty.trim() ? raw.specialty.trim().slice(0, 120) : 'עיצוב הבית',
              floorZone: typeof raw.floorZone === 'string' && raw.floorZone.trim() ? raw.floorZone.trim().slice(0, 60) : 'מתחם מיובא · קומה 1',
              leadDesigner: typeof raw.leadDesigner === 'string' && raw.leadDesigner.trim() ? raw.leadDesigner.trim().slice(0, 60) : 'צוות החנות',
              description: typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim().slice(0, 300) : 'חנות שיובאה מקובץ JSON.',
            };
            const idx = db.stores.findIndex((s) => s.id === id);
            if (idx >= 0) db.stores[idx] = cleanStore;
            else db.stores.push(cleanStore);
            importedStores += 1;
          }
        } else {
          skipped += rawStores.length;
        }

        // 2. Products (contractor any store; supplier own storeId only)
        if (user.role === 'contractor' || (user.role === 'supplier' && user.storeId)) {
          for (const raw of rawProducts) {
            if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string' || raw.name.trim().length < 2) {
              skipped += 1;
              continue;
            }
            const price = Math.round(Number(raw.price));
            if (!Number.isFinite(price) || price < 1 || price > 1000000) {
              skipped += 1;
              continue;
            }
            const targetStoreId =
              user.role === 'supplier'
                ? user.storeId!
                : typeof raw.storeId === 'string' && db.stores.some((s) => s.id === raw.storeId)
                  ? raw.storeId
                  : db.stores[0]?.id;
            const store = db.stores.find((s) => s.id === targetStoreId);
            if (!store) {
              skipped += 1;
              continue;
            }
            const id =
              typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{3,60}$/.test(raw.id)
                ? raw.id
                : `prod-imp-${crypto.randomUUID().slice(0, 6)}`;
            const cleanProd: Product = {
              id,
              sku: typeof raw.sku === 'string' && raw.sku.trim() ? raw.sku.trim().slice(0, 30) : `IMP-${crypto.randomUUID().slice(0, 5).toUpperCase()}`,
              name: raw.name.trim().slice(0, 110),
              storeId: store.id,
              storeName: store.name,
              category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 40) : 'ריהוט',
              price,
              unit: typeof raw.unit === 'string' && raw.unit.trim() ? raw.unit.trim().slice(0, 20) : 'יחידה',
              stock: Math.min(10000, Math.max(0, Math.round(Number(raw.stock ?? 10)))),
              leadTimeDays: Math.min(120, Math.max(1, Math.round(Number(raw.leadTimeDays ?? 7)))),
              dimensions: typeof raw.dimensions === 'string' && raw.dimensions.trim() ? raw.dimensions.trim().slice(0, 60) : '180×90×75 ס"מ',
              material: typeof raw.material === 'string' && raw.material.trim() ? raw.material.trim().slice(0, 90) : 'חומר תקני',
              colorHex: typeof raw.colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(raw.colorHex) ? raw.colorHex : '#D9D2C5',
              suitableFor: ['contractor', 'renovation'],
              imageUrl: sanitizeSafeUrl(raw.imageUrl, false),
              externalUrl: sanitizeSafeUrl(raw.externalUrl, false),
              description: typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim().slice(0, 350) : 'מוצר שיובא מקובץ JSON.',
            };
            const idx = db.products.findIndex((p) => p.id === id);
            if (idx >= 0) db.products[idx] = cleanProd;
            else db.products.unshift(cleanProd);
            importedProducts += 1;
          }
        } else {
          skipped += rawProducts.length;
        }

        // 3. Design Sets (contractor only)
        if (user.role === 'contractor') {
          for (const raw of rawSets) {
            if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string' || raw.name.trim().length < 2) {
              skipped += 1;
              continue;
            }
            const id =
              typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{3,60}$/.test(raw.id)
                ? raw.id
                : `set-imp-${crypto.randomUUID().slice(0, 6)}`;
            const cleanItems = Array.isArray(raw.items)
              ? raw.items.slice(0, 20).map((it: Record<string, unknown>) => ({
                  productId: typeof it?.productId === 'string' ? it.productId.slice(0, 60) : 'prod-custom',
                  productName: typeof it?.productName === 'string' ? it.productName.slice(0, 100) : 'פריט סט',
                  storeName: typeof it?.storeName === 'string' ? it.storeName.slice(0, 60) : 'קניון myhome',
                  quantity: Math.max(1, Math.min(200, Math.round(Number(it?.quantity ?? 1)))),
                  unitPrice: Math.max(0, Math.min(500000, Math.round(Number(it?.unitPrice ?? 0)))),
                }))
              : [];
            const computedTotal =
              cleanItems.length > 0
                ? cleanItems.reduce((s: number, it: { quantity: number; unitPrice: number }) => s + it.quantity * it.unitPrice, 0)
                : Math.max(0, Math.round(Number(raw.totalPrice ?? 0)));
            const cleanSet: DesignSet = {
              id,
              name: raw.name.trim().slice(0, 100),
              subtitle: typeof raw.subtitle === 'string' ? raw.subtitle.trim().slice(0, 180) : 'סט שיובא מקובץ JSON',
              styleLabel: typeof raw.styleLabel === 'string' ? raw.styleLabel.trim().slice(0, 40) : 'מותאם אישית',
              totalPrice: computedTotal,
              imageUrl: sanitizeSafeUrl(raw.imageUrl, false) ?? '/src/assets/images/hero_interior_living_1796111896146.jpg',
              suitableFor: ['contractor', 'renovation'],
              roomFocus: typeof raw.roomFocus === 'string' ? raw.roomFocus.trim().slice(0, 60) : 'סלון ומטבח',
              wallColorHex: typeof raw.wallColorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(raw.wallColorHex) ? raw.wallColorHex : '#F2EFEA',
              floorMaterial: typeof raw.floorMaterial === 'string' ? raw.floorMaterial.trim().slice(0, 80) : 'אבן טבעית מט',
              items: cleanItems,
            };
            const idx = db.designSets.findIndex((ds) => ds.id === id);
            if (idx >= 0) db.designSets[idx] = cleanSet;
            else db.designSets.unshift(cleanSet);
            importedSets += 1;
          }
        } else {
          skipped += rawSets.length;
        }

        // 4. Apartments (contractor only)
        if (user.role === 'contractor') {
          const validAccessModes: ResidentAccessMode[] = ['purchase_and_select', 'select_only', 'view_only'];
          for (const raw of rawApartments) {
            if (!raw || typeof raw !== 'object' || typeof raw.title !== 'string' || raw.title.trim().length < 2) {
              skipped += 1;
              continue;
            }
            const id =
              typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{3,50}$/.test(raw.id)
                ? raw.id
                : `apt-imp-${crypto.randomUUID().slice(0, 6)}`;
            const cleanApt: Apartment = {
              id,
              title: raw.title.trim().slice(0, 80),
              projectName: typeof raw.projectName === 'string' && raw.projectName.trim() ? raw.projectName.trim().slice(0, 80) : 'פרויקט מיובא',
              type: raw.type === 'renovation' ? 'renovation' : 'contractor',
              residentName: typeof raw.residentName === 'string' && raw.residentName.trim() ? raw.residentName.trim().slice(0, 60) : 'רוכש דירה',
              contractorName: user.companyName ?? user.name,
              budgetLimit: Math.min(2000000, Math.max(5000, Math.round(Number(raw.budgetLimit ?? 75000)))),
              cutoffDate: typeof raw.cutoffDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.cutoffDate) ? raw.cutoffDate : '2027-03-31',
              areaSqm: Math.min(600, Math.max(25, Math.round(Number(raw.areaSqm ?? 110)))),
              roomsCount: Math.min(12, Math.max(1, Number(raw.roomsCount ?? 4))),
              residentAccessMode: validAccessModes.includes(raw.residentAccessMode) ? raw.residentAccessMode : 'purchase_and_select',
              assignedBuyerEmail:
                typeof raw.assignedBuyerEmail === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.assignedBuyerEmail.trim())
                  ? raw.assignedBuyerEmail.trim().toLowerCase()
                  : undefined,
              floorPlanImageUrl: sanitizeSafeUrl(raw.floorPlanImageUrl, true),
              floorPlanNotes: typeof raw.floorPlanNotes === 'string' ? raw.floorPlanNotes.trim().slice(0, 300) : undefined,
            };
            const idx = db.apartments.findIndex((a) => a.id === id);
            if (idx >= 0) db.apartments[idx] = cleanApt;
            else db.apartments.push(cleanApt);
            importedApartments += 1;
          }
        } else {
          skipped += rawApartments.length;
        }

        // 5. Home Inventory (contractor any apartment; resident own apartment unless view_only)
        if (user.role === 'contractor' || user.role === 'resident') {
          const residentApt = user.role === 'resident' ? db.apartments.find((a) => a.id === user.apartmentId) : undefined;
          const residentAllowed = user.role === 'contractor' || (residentApt && residentApt.residentAccessMode !== 'view_only');
          if (residentAllowed) {
            const now = new Date().toISOString();
            for (const raw of rawInventory) {
              if (!raw || typeof raw !== 'object' || typeof raw.productName !== 'string' || raw.productName.trim().length < 2) {
                skipped += 1;
                continue;
              }
              const targetAptId =
                user.role === 'resident'
                  ? user.apartmentId!
                  : typeof raw.apartmentId === 'string' && db.apartments.some((a) => a.id === raw.apartmentId)
                    ? raw.apartmentId
                    : db.apartments[0]?.id;
              if (!targetAptId) {
                skipped += 1;
                continue;
              }
              const cleanInv: HomeInventoryItem = {
                id: `inv-imp-${crypto.randomUUID().slice(0, 8)}`,
                apartmentId: targetAptId,
                room: typeof raw.room === 'string' && raw.room.trim() ? raw.room.trim().slice(0, 40) : 'סלון',
                productId: typeof raw.productId === 'string' ? raw.productId.slice(0, 60) : 'prod-imported',
                productName: raw.productName.trim().slice(0, 100),
                sku: typeof raw.sku === 'string' ? raw.sku.trim().slice(0, 30) : 'JSON-IMP',
                storeName: typeof raw.storeName === 'string' && raw.storeName.trim() ? raw.storeName.trim().slice(0, 60) : 'קניון myhome',
                category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 40) : 'ריהוט',
                quantity: Math.min(500, Math.max(1, Math.round(Number(raw.quantity ?? 1)))),
                unitPrice: Math.min(500000, Math.max(0, Math.round(Number(raw.unitPrice ?? 0)))),
                status: user.role === 'contractor' ? 'ordered' : 'pending_approval',
                updatedAt: now,
              };
              db.homeInventory.unshift(cleanInv);
              importedInventory += 1;
            }
          } else {
            skipped += rawInventory.length;
          }
        } else {
          skipped += rawInventory.length;
        }

        const totalImported = importedStores + importedProducts + importedSets + importedApartments + importedInventory;
        const summary: JsonImportSummary = {
          importedStores,
          importedProducts,
          importedSets,
          importedApartments,
          importedInventory,
          skipped,
          message:
            totalImported > 0
              ? `ייבוא JSON הושלם בהצלחה (${totalImported} רשומות נוספו/עודכנו${skipped > 0 ? `, ${skipped} דולגו לפי הרשאות או תקינות` : ''}).`
              : 'לא יובאו רשומות חדשות (בדוק את מבנה הקובץ והרשאות המשתמש).',
        };
        return summary;
      });

      res.status(200).json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בייבוא קובץ ה-JSON.';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/products/:id/stock', requireContractor, async (req, res) => {
    try {
      const { id } = req.params;
      const { stock } = req.body ?? {};
      const nextStock = Math.round(Number(stock));
      if (!Number.isFinite(nextStock) || nextStock < 0 || nextStock > 10000) {
        res.status(400).json({ error: 'כמות המלאי אינה תקינה.' });
        return;
      }
      const outcome = await applyProductUpdateAndNotify(String(id), { stock: nextStock });
      if ('error' in outcome) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בעדכון מלאי החנות.';
      res.status(500).json({ error: message });
    }
  });

  // Annotation REST endpoints + WebSocket room broadcast helper
  interface RoomClient {
    ws: WebSocket;
    presence: AnnotationPresenceUser;
  }
  const annotationRooms = new Map<string, Map<string, RoomClient>>();
  const PRESENCE_COLORS = ['#0F4C5C', '#B45309', '#2D6A4F', '#475569'];

  function broadcastToAnnotationRoom(apartmentId: string, payload: unknown, excludeClientId?: string) {
    const room = annotationRooms.get(apartmentId);
    if (!room) return;
    const encoded = JSON.stringify(payload);
    for (const [cid, client] of room.entries()) {
      if (excludeClientId && cid === excludeClientId) continue;
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(encoded);
      }
    }
  }

  function getRoomPresence(apartmentId: string): AnnotationPresenceUser[] {
    const room = annotationRooms.get(apartmentId);
    if (!room) return [];
    return Array.from(room.values()).map((c) => c.presence);
  }

  function sanitizeKind(raw: unknown): ElectricalAnnotationKind {
    if (raw === 'switch' || raw === 'lighting') return raw;
    return 'outlet';
  }

  app.get('/api/apartments/:id/annotations', async (req, res) => {
    try {
      const db = await readDb();
      const apartmentId = String(req.params.id);
      const annotations = db.annotations.filter((a) => a.apartmentId === apartmentId);
      res.json({ annotations });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בטעינת תוויות החשמל והתאורה.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/apartments/:id/annotations', async (req, res) => {
    try {
      const apartmentId = String(req.params.id);
      const body = req.body ?? {};
      const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim().slice(0, 48) : `ann-${crypto.randomUUID().slice(0, 8)}`;
      const annotation: FloorPlanAnnotation = {
        id,
        apartmentId,
        kind: sanitizeKind(body.kind),
        subtype: typeof body.subtype === 'string' ? body.subtype.slice(0, 40) : 'standard_outlet',
        label: typeof body.label === 'string' && body.label.trim() ? body.label.trim().slice(0, 80) : 'נקודת חשמל',
        xCm: Math.max(0, Math.min(2000, Math.round(Number(body.xCm) || 0))),
        yCm: Math.max(0, Math.min(2000, Math.round(Number(body.yCm) || 0))),
        heightCm: Math.max(0, Math.min(350, Math.round(Number(body.heightCm) || 30))),
        circuitCode: typeof body.circuitCode === 'string' ? body.circuitCode.trim().slice(0, 16) : undefined,
        updatedByName: typeof body.updatedByName === 'string' && body.updatedByName.trim() ? body.updatedByName.trim().slice(0, 60) : 'מתכנן אורח',
        updatedByRole: body.updatedByRole === 'contractor' || body.updatedByRole === 'resident' ? body.updatedByRole : 'guest',
        updatedAt: new Date().toISOString(),
      };

      const saved = await mutateDb((db) => {
        const existing = db.annotations.find((a) => a.id === annotation.id);
        if (existing) return existing;
        db.annotations.push(annotation);
        return annotation;
      });

      broadcastToAnnotationRoom(apartmentId, {
        type: 'annotation:created',
        annotation: saved,
      });

      res.status(201).json({ annotation: saved });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בשמירת נקודת החשמל.';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/annotations/:id', async (req, res) => {
    try {
      const id = String(req.params.id);
      const body = req.body ?? {};
      const updated = await mutateDb((db) => {
        const target = db.annotations.find((a) => a.id === id);
        if (!target) return null;
        if (body.xCm !== undefined) target.xCm = Math.max(0, Math.min(2000, Math.round(Number(body.xCm) || 0)));
        if (body.yCm !== undefined) target.yCm = Math.max(0, Math.min(2000, Math.round(Number(body.yCm) || 0)));
        if (body.heightCm !== undefined) target.heightCm = Math.max(0, Math.min(350, Math.round(Number(body.heightCm) || 0)));
        if (typeof body.label === 'string' && body.label.trim()) target.label = body.label.trim().slice(0, 80);
        if (typeof body.circuitCode === 'string') target.circuitCode = body.circuitCode.trim().slice(0, 16);
        if (typeof body.updatedByName === 'string' && body.updatedByName.trim()) target.updatedByName = body.updatedByName.trim().slice(0, 60);
        if (body.updatedByRole === 'contractor' || body.updatedByRole === 'resident' || body.updatedByRole === 'guest') {
          target.updatedByRole = body.updatedByRole;
        }
        target.updatedAt = new Date().toISOString();
        return target;
      });

      if (!updated) {
        res.status(404).json({ error: 'התווית לא נמצאה.' });
        return;
      }

      broadcastToAnnotationRoom(updated.apartmentId, {
        type: 'annotation:updated',
        annotation: updated,
      });

      res.json({ annotation: updated });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בעדכון נקודת החשמל.';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/annotations/:id', async (req, res) => {
    try {
      const id = String(req.params.id);
      const removed = await mutateDb((db) => {
        const idx = db.annotations.findIndex((a) => a.id === id);
        if (idx < 0) return null;
        const [item] = db.annotations.splice(idx, 1);
        return item;
      });

      if (removed) {
        broadcastToAnnotationRoom(removed.apartmentId, {
          type: 'annotation:deleted',
          id: removed.id,
          apartmentId: removed.apartmentId,
        });
      }

      res.json({ ok: true, id });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה במחיקת נקודת החשמל.';
      res.status(500).json({ error: message });
    }
  });

  // Integrated Project Calendar: Live RFC 5545 iCal (.ics) feed for Outlook / Apple Calendar / iCal
  app.get('/api/calendar/:apartmentId/feed.ics', async (req, res) => {
    try {
      const apartmentId = String(req.params.apartmentId ?? '').trim();
      const audience = typeof req.query.audience === 'string' ? req.query.audience.trim() : undefined;
      const db = await readDb();
      const apartment = db.apartments.find((a) => a.id === apartmentId);
      if (!apartment) {
        return res.status(404).json({ error: 'הדירה המבוקשת לא נמצאה.' });
      }
      const icsBody = buildIcsFeedForApartment(apartment, db.milestones, audience);
      const safeFilePart = apartment.id.replace(/[^a-zA-Z0-9_-]/g, '');
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="myhome-${safeFilePart}.ics"`);
      res.setHeader('Cache-Control', 'no-cache');
      return res.send(icsBody);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בהפקת פיד היומן.';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/calendar/milestones', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      if (user.role !== 'contractor' && user.role !== 'resident') {
        return res.status(403).json({ error: 'רק דיירים וקבלנים מורשים להוסיף אבני דרך ליומן הפרויקט.' });
      }

      const {
        apartmentId,
        title,
        description,
        category,
        audience,
        status,
        date,
        startTime,
        endTime,
        location,
        reminderHours,
      } = req.body ?? {};

      const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 140) : '';
      const cleanDate = typeof date === 'string' ? date.trim() : '';
      if (!cleanTitle || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
        return res.status(400).json({ error: 'יש להזין כותרת ותאריך תקין (YYYY-MM-DD).' });
      }

      const cleanStart = typeof startTime === 'string' && /^\d{2}:\d{2}$/.test(startTime.trim()) ? startTime.trim() : '09:00';
      const cleanEnd = typeof endTime === 'string' && /^\d{2}:\d{2}$/.test(endTime.trim()) ? endTime.trim() : '10:30';
      const cleanDesc = typeof description === 'string' ? description.trim().slice(0, 600) : '';
      const cleanLoc = typeof location === 'string' ? location.trim().slice(0, 180) : '';
      const parsedReminder = Number(reminderHours);
      const cleanReminder = Number.isFinite(parsedReminder) ? Math.min(168, Math.max(1, Math.round(parsedReminder))) : 24;

      const requestedCategory: ProjectMilestoneCategory = ALLOWED_MILESTONE_CATEGORIES.includes(category)
        ? category
        : 'delivery';
      // Residents can schedule delivery or site inspection appointments on their own apartment
      const finalCategory: ProjectMilestoneCategory =
        user.role === 'resident' && (requestedCategory === 'construction' || requestedCategory === 'handover')
          ? 'delivery'
          : requestedCategory;

      const requestedAudience: ProjectMilestoneAudience = ALLOWED_MILESTONE_AUDIENCES.includes(audience)
        ? audience
        : 'both';
      const finalAudience: ProjectMilestoneAudience =
        user.role === 'resident' ? 'both' : requestedAudience;

      const finalStatus: ProjectMilestoneStatus =
        user.role === 'contractor' && ALLOWED_MILESTONE_STATUSES.includes(status) ? status : 'scheduled';

      const created = await mutateDb((db) => {
        const targetAptId =
          user.role === 'resident'
            ? user.apartmentId
            : typeof apartmentId === 'string' && db.apartments.some((a) => a.id === apartmentId)
              ? apartmentId
              : db.apartments[0]?.id;

        if (!targetAptId || !db.apartments.some((a) => a.id === targetAptId)) {
          throw new Error('לא נמצאה דירה תקינה לשיוך אבן הדרך.');
        }

        const now = new Date().toISOString();
        const milestone: ProjectMilestone = {
          id: `ms-${crypto.randomUUID().slice(0, 8)}`,
          apartmentId: targetAptId,
          title: cleanTitle,
          description: cleanDesc,
          category: finalCategory,
          audience: finalAudience,
          status: finalStatus,
          date: cleanDate,
          startTime: cleanStart,
          endTime: cleanEnd,
          location: cleanLoc || undefined,
          reminderHours: cleanReminder,
          residentConfirmed: user.role === 'resident',
          createdByName: user.name,
          createdByRole: user.role,
          createdAt: now,
          updatedAt: now,
        };
        db.milestones.push(milestone);
        return milestone;
      });

      return res.status(201).json({ milestone: created });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה ביצירת אבן דרך ביומן.';
      return res.status(400).json({ error: message });
    }
  });

  app.patch('/api/calendar/milestones/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const id = String(req.params.id ?? '').trim();
      const { status, date, startTime, endTime, title, description, location, residentConfirmed } = req.body ?? {};

      const updated = await mutateDb((db) => {
        const item = db.milestones.find((m) => m.id === id);
        if (!item) return { ok: false as const, error: 'אבן הדרך לא נמצאה.', code: 404 };

        if (user.role === 'resident') {
          if (item.apartmentId !== user.apartmentId) {
            return { ok: false as const, error: 'אין הרשאה לעדכן אירוע של דירה אחרת.', code: 403 };
          }
          if (typeof residentConfirmed === 'boolean') {
            item.residentConfirmed = residentConfirmed;
          }
          // Resident can also update status/date of appointments they created
          if (item.createdByRole === 'resident') {
            if (ALLOWED_MILESTONE_STATUSES.includes(status)) item.status = status;
            if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())) item.date = date.trim();
            if (typeof title === 'string' && title.trim()) item.title = title.trim().slice(0, 140);
          }
          item.updatedAt = new Date().toISOString();
          return { ok: true as const, milestone: item };
        }

        if (user.role !== 'contractor') {
          return { ok: false as const, error: 'אין הרשאה לעדכן את יומן הפרויקט.', code: 403 };
        }

        if (ALLOWED_MILESTONE_STATUSES.includes(status)) item.status = status;
        if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())) item.date = date.trim();
        if (typeof startTime === 'string' && /^\d{2}:\d{2}$/.test(startTime.trim())) item.startTime = startTime.trim();
        if (typeof endTime === 'string' && /^\d{2}:\d{2}$/.test(endTime.trim())) item.endTime = endTime.trim();
        if (typeof title === 'string' && title.trim()) item.title = title.trim().slice(0, 140);
        if (typeof description === 'string') item.description = description.trim().slice(0, 600);
        if (typeof location === 'string') item.location = location.trim().slice(0, 180) || undefined;
        if (typeof residentConfirmed === 'boolean') item.residentConfirmed = residentConfirmed;
        item.updatedAt = new Date().toISOString();
        return { ok: true as const, milestone: item };
      });

      if (!updated.ok) {
        return res.status(updated.code).json({ error: updated.error });
      }
      return res.json({ milestone: updated.milestone });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בעדכון אבן הדרך.';
      return res.status(500).json({ error: message });
    }
  });

  app.delete('/api/calendar/milestones/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const id = String(req.params.id ?? '').trim();

      const result = await mutateDb((db) => {
        const idx = db.milestones.findIndex((m) => m.id === id);
        if (idx < 0) return { ok: false as const, error: 'אבן הדרך לא נמצאה.', code: 404 };
        const target = db.milestones[idx];
        const canDelete =
          user.role === 'contractor' ||
          (user.role === 'resident' && target.apartmentId === user.apartmentId && target.createdByRole === 'resident');
        if (!canDelete) {
          return { ok: false as const, error: 'אין הרשאה למחוק אבן דרך זו.', code: 403 };
        }
        db.milestones.splice(idx, 1);
        return { ok: true as const };
      });

      if (!result.ok) {
        return res.status(result.code).json({ error: result.error });
      }
      return res.json({ ok: true, id });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה במחיקת אבן הדרך.';
      return res.status(500).json({ error: message });
    }
  });

  // Record a Smart Room Planner layout placement for Supplier Inventory Performance analytics
  app.post('/api/analytics/planner-placement', async (req, res) => {
    try {
      const { productId, apartmentId, roomType, source } = req.body ?? {};
      if (typeof productId !== 'string' || !productId.trim()) {
        return res.status(400).json({ error: 'מזהה מוצר חסר.' });
      }
      const allowedRooms: RoomType[] = ['living', 'kitchen', 'bedroom', 'bathroom'];
      const validRoom: RoomType = allowedRooms.includes(roomType) ? roomType : 'living';
      const allowedSources = ['drag_drop', 'mall_send', 'qr_scan'] as const;
      const validSource: PlannerPlacementEvent['source'] = allowedSources.includes(source)
        ? source
        : 'drag_drop';

      const authHeader = req.headers.authorization;
      const actor =
        authHeader && authHeader.startsWith('Bearer ')
          ? verifyAuthToken(authHeader.slice('Bearer '.length).trim())
          : null;

      const recorded = await mutateDb((db) => {
        const product = db.products.find((p) => p.id === productId.trim());
        if (!product) return null;
        const evt: PlannerPlacementEvent = {
          id: `pl-${crypto.randomUUID().slice(0, 8)}`,
          productId: product.id,
          storeId: product.storeId,
          apartmentId: typeof apartmentId === 'string' ? apartmentId.trim().slice(0, 50) : actor?.apartmentId,
          roomType: validRoom,
          source: validSource,
          actorName: actor?.name ?? 'דייר / מתכנן',
          createdAt: new Date().toISOString(),
        };
        db.plannerPlacements.unshift(evt);
        if (db.plannerPlacements.length > 2000) {
          db.plannerPlacements = db.plannerPlacements.slice(0, 2000);
        }
        return evt;
      });

      if (!recorded) {
        return res.status(404).json({ error: 'המוצר לא נמצא בקטלוג.' });
      }
      return res.status(201).json({ ok: true, placement: recorded });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה ברישום מיקום במתכנן.';
      return res.status(500).json({ error: message });
    }
  });

  // Supplier (own store only) or Contractor (any store or all stores) Inventory Performance dashboard API
  app.get('/api/supplier/inventory-performance', requireSupplierOrContractor, async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.authUser!;
      const db = await readDb();

      const requestedStoreId = typeof req.query.storeId === 'string' ? req.query.storeId.trim() : '';
      let scopeStoreId = 'all';
      if (user.role === 'supplier') {
        if (!user.storeId) {
          return res.status(400).json({ error: 'לא משויכת חנות פעילה לחשבון הספק.' });
        }
        scopeStoreId = user.storeId;
      } else if (requestedStoreId && requestedStoreId !== 'all') {
        const exists = db.stores.some((s) => s.id === requestedStoreId);
        scopeStoreId = exists ? requestedStoreId : 'all';
      }

      const scopeStore = db.stores.find((s) => s.id === scopeStoreId);
      const scopeProducts =
        scopeStoreId === 'all'
          ? db.products
          : db.products.filter((p) => p.storeId === scopeStoreId);
      const scopeProductMap = new Map(scopeProducts.map((p) => [p.id, p]));

      const wishlistCounts = new Map<string, number>();
      const plannerCounts = new Map<string, number>();
      const plannerRoomCounts = new Map<string, Map<RoomType, number>>();
      const orderCounts = new Map<string, { orders: number; units: number }>();

      // Count direct product wishlists + products inside favorited design sets
      const setMap = new Map(db.designSets.map((s) => [s.id, s]));
      for (const fav of db.favorites) {
        if (fav.kind === 'product' && scopeProductMap.has(fav.itemId)) {
          wishlistCounts.set(fav.itemId, (wishlistCounts.get(fav.itemId) ?? 0) + 1);
        } else if (fav.kind === 'set') {
          const ds = setMap.get(fav.itemId);
          if (ds) {
            for (const item of ds.items) {
              if (scopeProductMap.has(item.productId)) {
                wishlistCounts.set(item.productId, (wishlistCounts.get(item.productId) ?? 0) + 1);
              }
            }
          }
        }
      }

      // Count Smart Room Planner placements & room distribution
      const globalRoomTotals: Record<RoomType, number> = {
        living: 0,
        kitchen: 0,
        bedroom: 0,
        bathroom: 0,
      };
      for (const pl of db.plannerPlacements) {
        if (!scopeProductMap.has(pl.productId)) continue;
        plannerCounts.set(pl.productId, (plannerCounts.get(pl.productId) ?? 0) + 1);
        globalRoomTotals[pl.roomType] = (globalRoomTotals[pl.roomType] ?? 0) + 1;

        let byRoom = plannerRoomCounts.get(pl.productId);
        if (!byRoom) {
          byRoom = new Map<RoomType, number>();
          plannerRoomCounts.set(pl.productId, byRoom);
        }
        byRoom.set(pl.roomType, (byRoom.get(pl.roomType) ?? 0) + 1);
      }

      // Count real orders from homeInventory + guestOrders
      for (const inv of db.homeInventory) {
        if (!scopeProductMap.has(inv.productId)) continue;
        const cur = orderCounts.get(inv.productId) ?? { orders: 0, units: 0 };
        cur.orders += 1;
        cur.units += Math.max(1, inv.quantity);
        orderCounts.set(inv.productId, cur);
      }
      for (const go of db.guestOrders) {
        const matched = scopeProducts.find((p) => p.name === go.itemName && p.storeName === go.storeName);
        if (!matched) continue;
        const cur = orderCounts.get(matched.id) ?? { orders: 0, units: 0 };
        cur.orders += 1;
        cur.units += Math.max(1, go.quantity);
        orderCounts.set(matched.id, cur);
      }

      const categoryMap = new Map<
        string,
        { category: string; wishlistCount: number; plannerCount: number; productCount: number }
      >();

      let totalWishlistAdds = 0;
      let totalPlannerPlacements = 0;
      let totalOrderedUnits = 0;
      let stockAlertCount = 0;

      const items: SupplierProductPerformance[] = scopeProducts.map((p) => {
        const wishlistCount = wishlistCounts.get(p.id) ?? 0;
        const plannerCount = plannerCounts.get(p.id) ?? 0;
        const ord = orderCounts.get(p.id) ?? { orders: 0, units: 0 };

        totalWishlistAdds += wishlistCount;
        totalPlannerPlacements += plannerCount;
        totalOrderedUnits += ord.units;

        // Top room type in Smart Room Planner
        let topRoomType: RoomType | null = null;
        let maxRoomCount = 0;
        const byRoom = plannerRoomCounts.get(p.id);
        if (byRoom) {
          for (const [rType, cnt] of byRoom.entries()) {
            if (cnt > maxRoomCount) {
              maxRoomCount = cnt;
              topRoomType = rType;
            }
          }
        }

        const engagementScore = wishlistCount * 2 + plannerCount * 3 + ord.orders * 4;
        const intentTotal = wishlistCount + plannerCount;
        const conversionRatePct =
          intentTotal > 0 ? Math.min(100, Math.round((ord.orders / intentTotal) * 100)) : ord.orders > 0 ? 100 : 0;

        let stockAlert: SupplierProductPerformance['stockAlert'] = 'healthy';
        if (p.stock === 0 && intentTotal > 0) {
          stockAlert = 'out_of_stock_demand';
          stockAlertCount++;
        } else if (p.stock > 0 && p.stock <= 5 && intentTotal >= 2) {
          stockAlert = 'low_stock_hot';
          stockAlertCount++;
        }

        const targetStockBuffer =
          intentTotal > 0 ? Math.max(10, Math.ceil((wishlistCount * 2 + plannerCount * 3) * 1.5)) : 0;
        const rawDeficit = targetStockBuffer - p.stock;
        const recommendedRestockUnits =
          rawDeficit > 0 ? Math.ceil(rawDeficit / 5) * 5 : 0;

        const catEntry = categoryMap.get(p.category) ?? {
          category: p.category,
          wishlistCount: 0,
          plannerCount: 0,
          productCount: 0,
        };
        catEntry.wishlistCount += wishlistCount;
        catEntry.plannerCount += plannerCount;
        catEntry.productCount += 1;
        categoryMap.set(p.category, catEntry);

        return {
          productId: p.id,
          sku: p.sku,
          name: p.name,
          storeId: p.storeId,
          storeName: p.storeName,
          category: p.category,
          material: p.material,
          price: p.price,
          unit: p.unit,
          stock: p.stock,
          leadTimeDays: p.leadTimeDays,
          wishlistCount,
          plannerCount,
          topRoomType,
          ordersCount: ord.orders,
          orderedUnits: ord.units,
          engagementScore,
          conversionRatePct,
          stockAlert,
          recommendedRestockUnits,
        };
      });

      items.sort((a, b) => b.engagementScore - a.engagementScore || b.plannerCount - a.plannerCount || b.wishlistCount - a.wishlistCount);

      const roomLabelHe: Record<RoomType, string> = {
        living: 'סלון ואירוח',
        kitchen: 'מטבח ופינת אוכל',
        bedroom: 'חדר שינה',
        bathroom: 'חדר רחצה',
      };

      const sourceLabelHe: Record<PlannerPlacementEvent['source'], string> = {
        drag_drop: 'גרירה למתכנן החדר',
        mall_send: 'שליחה מהקניון למתכנן',
        qr_scan: 'סריקת QR לתוכנית',
      };

      const recentActivity: InventoryPerformanceActivityItem[] = [];
      for (const pl of db.plannerPlacements) {
        const prod = scopeProductMap.get(pl.productId);
        if (!prod) continue;
        recentActivity.push({
          id: pl.id,
          kind: 'planner',
          productId: prod.id,
          productName: prod.name,
          storeName: prod.storeName,
          detailHebrew: `${sourceLabelHe[pl.source]} · ${roomLabelHe[pl.roomType]}`,
          createdAt: pl.createdAt,
        });
      }
      for (const fav of db.favorites) {
        if (fav.kind !== 'product') continue;
        const prod = scopeProductMap.get(fav.itemId);
        if (!prod) continue;
        recentActivity.push({
          id: fav.id,
          kind: 'wishlist',
          productId: prod.id,
          productName: prod.name,
          storeName: prod.storeName,
          detailHebrew: 'נוסף ל-Wishlist (Ideabook) של דייר',
          createdAt: fav.createdAt,
        });
      }
      recentActivity.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      // Build chronological daily trend from actual Wishlist & Room Planner events
      const trendBuckets = new Map<string, { wishlistAdds: number; plannerClicks: number }>();
      const pushTrendEvent = (iso: string, kind: 'wishlist' | 'planner') => {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return;
        const dateKey = d.toISOString().slice(0, 10);
        const cur = trendBuckets.get(dateKey) ?? { wishlistAdds: 0, plannerClicks: 0 };
        if (kind === 'wishlist') cur.wishlistAdds += 1;
        else cur.plannerClicks += 1;
        trendBuckets.set(dateKey, cur);
      };

      for (const pl of db.plannerPlacements) {
        if (scopeProductMap.has(pl.productId)) {
          pushTrendEvent(pl.createdAt, 'planner');
        }
      }
      for (const fav of db.favorites) {
        if (fav.kind === 'product' && scopeProductMap.has(fav.itemId)) {
          pushTrendEvent(fav.createdAt, 'wishlist');
        } else if (fav.kind === 'set') {
          const ds = setMap.get(fav.itemId);
          if (ds && ds.items.some((it) => scopeProductMap.has(it.productId))) {
            pushTrendEvent(fav.createdAt, 'wishlist');
          }
        }
      }

      const activityTrend: InventoryPerformanceTrendPoint[] = Array.from(trendBuckets.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-14)
        .map(([dateKey, counts]) => {
          const [, month, day] = dateKey.split('-');
          return {
            dateKey,
            labelHebrew: `${day}/${month}`,
            wishlistAdds: counts.wishlistAdds,
            plannerClicks: counts.plannerClicks,
            totalActions: counts.wishlistAdds + counts.plannerClicks,
          };
        });

      const report: InventoryPerformanceReport = {
        scopeStoreId,
        scopeStoreName: scopeStore ? scopeStore.name : 'כל חנויות הקניון',
        generatedAt: new Date().toISOString(),
        totalProducts: scopeProducts.length,
        totalWishlistAdds,
        totalPlannerPlacements,
        totalOrderedUnits,
        stockAlertCount,
        roomBreakdown: (['living', 'kitchen', 'bedroom', 'bathroom'] as RoomType[]).map((rt) => ({
          roomType: rt,
          labelHebrew: roomLabelHe[rt],
          count: globalRoomTotals[rt] ?? 0,
        })),
        categoryBreakdown: Array.from(categoryMap.values()).sort(
          (a, b) => b.plannerCount + b.wishlistCount - (a.plannerCount + a.wishlistCount)
        ),
        activityTrend,
        items,
        recentActivity: recentActivity.slice(0, 12),
      };

      return res.json(report);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'שגיאה בטעינת דוח ביצועי המלאי.';
      return res.status(500).json({ error: message });
    }
  });

  const server = http.createServer(app);
  let viteServer: { close: () => Promise<void> } | null = null;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server },
        ws: hmrDisabled ? false : undefined,
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(express.static(path.resolve(process.cwd(), 'public')));
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const wss = new WebSocketServer({ noServer: true });

  // Debounced annotation persistence during rapid pointer dragging
  const pendingDragSaves = new Map<string, ReturnType<typeof setTimeout>>();

  wss.on('connection', async (ws, request) => {
    const reqUrl = new URL(request.url ?? '/ws/annotations', 'http://localhost');
    const apartmentId = (reqUrl.searchParams.get('apartmentId') ?? 'apt-12b').slice(0, 40);
    const rawName = (reqUrl.searchParams.get('name') ?? 'מתכנן').trim().slice(0, 60) || 'מתכנן';
    const rawRole = reqUrl.searchParams.get('role');
    const role: UserRole | 'guest' =
      rawRole === 'contractor' || rawRole === 'resident' ? rawRole : 'guest';

    const clientId = `ws-${crypto.randomUUID().slice(0, 8)}`;
    let room = annotationRooms.get(apartmentId);
    if (!room) {
      room = new Map();
      annotationRooms.set(apartmentId, room);
    }

    const presence: AnnotationPresenceUser = {
      clientId,
      name: rawName,
      role,
      colorHex: PRESENCE_COLORS[room.size % PRESENCE_COLORS.length],
    };
    room.set(clientId, { ws, presence });

    try {
      const db = await readDb();
      const annotations = db.annotations.filter((a) => a.apartmentId === apartmentId);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'annotations:init',
            clientId,
            apartmentId,
            annotations,
            presence: getRoomPresence(apartmentId),
          })
        );
      }
      broadcastToAnnotationRoom(
        apartmentId,
        {
          type: 'presence:update',
          apartmentId,
          presence: getRoomPresence(apartmentId),
        },
        clientId
      );
    } catch {
      // Ignore init read transient errors
    }

    ws.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          annotation?: Partial<FloorPlanAnnotation>;
          id?: string;
          persist?: boolean;
        };

        if (msg.type === 'annotation:create' && msg.annotation) {
          const a = msg.annotation;
          const id =
            typeof a.id === 'string' && a.id.trim()
              ? a.id.trim().slice(0, 48)
              : `ann-${crypto.randomUUID().slice(0, 8)}`;

          const created: FloorPlanAnnotation = {
            id,
            apartmentId,
            kind: sanitizeKind(a.kind),
            subtype: typeof a.subtype === 'string' ? a.subtype.slice(0, 40) : 'standard_outlet',
            label:
              typeof a.label === 'string' && a.label.trim()
                ? a.label.trim().slice(0, 80)
                : 'נקודת חשמל',
            xCm: Math.max(0, Math.min(2000, Math.round(Number(a.xCm) || 0))),
            yCm: Math.max(0, Math.min(2000, Math.round(Number(a.yCm) || 0))),
            heightCm: Math.max(0, Math.min(350, Math.round(Number(a.heightCm) || 30))),
            circuitCode:
              typeof a.circuitCode === 'string' ? a.circuitCode.trim().slice(0, 16) : undefined,
            updatedByName: presence.name,
            updatedByRole: presence.role,
            updatedAt: new Date().toISOString(),
          };

          const result = await mutateDb((db) => {
            const exists = db.annotations.find((item) => item.id === created.id);
            if (exists) return { existed: true, item: exists };
            db.annotations.push(created);
            return { existed: false, item: created };
          });

          if (!result.existed) {
            broadcastToAnnotationRoom(apartmentId, {
              type: 'annotation:created',
              senderClientId: clientId,
              annotation: result.item,
            });
          }
        } else if (msg.type === 'annotation:update' && msg.annotation?.id) {
          const patch = msg.annotation;
          const targetId = String(patch.id);
          const now = new Date().toISOString();

          const optimisticPatch: Partial<FloorPlanAnnotation> & { id: string } = {
            id: targetId,
            apartmentId,
            updatedByName: presence.name,
            updatedByRole: presence.role,
            updatedAt: now,
          };
          if (patch.xCm !== undefined) {
            optimisticPatch.xCm = Math.max(0, Math.min(2000, Math.round(Number(patch.xCm) || 0)));
          }
          if (patch.yCm !== undefined) {
            optimisticPatch.yCm = Math.max(0, Math.min(2000, Math.round(Number(patch.yCm) || 0)));
          }
          if (patch.heightCm !== undefined) {
            optimisticPatch.heightCm = Math.max(0, Math.min(350, Math.round(Number(patch.heightCm) || 0)));
          }
          if (typeof patch.label === 'string' && patch.label.trim()) {
            optimisticPatch.label = patch.label.trim().slice(0, 80);
          }
          if (typeof patch.circuitCode === 'string') {
            optimisticPatch.circuitCode = patch.circuitCode.trim().slice(0, 16);
          }

          // Broadcast immediately to peers in room for zero-latency collaboration
          broadcastToAnnotationRoom(
            apartmentId,
            {
              type: 'annotation:updated',
              senderClientId: clientId,
              annotation: optimisticPatch,
            },
            clientId
          );

          const persistToDisk = async () => {
            await mutateDb((db) => {
              const target = db.annotations.find((item) => item.id === targetId);
              if (!target) return;
              if (optimisticPatch.xCm !== undefined) target.xCm = optimisticPatch.xCm;
              if (optimisticPatch.yCm !== undefined) target.yCm = optimisticPatch.yCm;
              if (optimisticPatch.heightCm !== undefined) target.heightCm = optimisticPatch.heightCm;
              if (optimisticPatch.label !== undefined) target.label = optimisticPatch.label;
              if (optimisticPatch.circuitCode !== undefined) target.circuitCode = optimisticPatch.circuitCode;
              target.updatedByName = presence.name;
              target.updatedByRole = presence.role;
              target.updatedAt = now;
            });
          };

          const prevTimer = pendingDragSaves.get(targetId);
          if (prevTimer) clearTimeout(prevTimer);

          if (msg.persist === false) {
            pendingDragSaves.set(
              targetId,
              setTimeout(() => {
                pendingDragSaves.delete(targetId);
                void persistToDisk();
              }, 220)
            );
          } else {
            pendingDragSaves.delete(targetId);
            await persistToDisk();
          }
        } else if (msg.type === 'annotation:delete' && typeof msg.id === 'string') {
          const targetId = msg.id;
          const prevTimer = pendingDragSaves.get(targetId);
          if (prevTimer) {
            clearTimeout(prevTimer);
            pendingDragSaves.delete(targetId);
          }
          const deleted = await mutateDb((db) => {
            const idx = db.annotations.findIndex((item) => item.id === targetId);
            if (idx < 0) return false;
            db.annotations.splice(idx, 1);
            return true;
          });
          if (deleted) {
            broadcastToAnnotationRoom(apartmentId, {
              type: 'annotation:deleted',
              senderClientId: clientId,
              id: targetId,
              apartmentId,
            });
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      const currentRoom = annotationRooms.get(apartmentId);
      if (currentRoom) {
        currentRoom.delete(clientId);
        if (currentRoom.size === 0) {
          annotationRooms.delete(apartmentId);
        } else {
          broadcastToAnnotationRoom(apartmentId, {
            type: 'presence:update',
            apartmentId,
            presence: getRoomPresence(apartmentId),
          });
        }
      }
    });
  });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/ws/annotations') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  server.listen(PORT, HOST, () => {
    console.log(`myhome server listening on http://${HOST}:${PORT}`);
  });

  const shutdown = () => {
    wss.close();
    void viteServer?.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start myhome server:', err);
  process.exit(1);
});
