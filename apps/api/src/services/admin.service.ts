import { Prisma, type BookingStatus, type UserRole } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { commissionPlatformCut } from '../lib/commission-math.js';
import { sendEmail, providerApprovedEmail, providerRejectedEmail } from '../lib/email.js';
import { invalidateAuthUser } from '../lib/auth-cache.js';
import { revokeUserTokens } from '../lib/token-revocation.js';
import { clampLimit, clampPage } from '../lib/pagination.js';
import { assertCauseApprovable } from '../lib/cause-approval-guard.js';
import { REVENUE_PAYMENT_WHERE, PENDING_REFUND_PAYMENT_WHERE } from '../lib/revenue-where.js';
import { sumOffPaymentRevenue } from '../lib/off-payment-revenue.js';

/** SCAL-09: the UserRole enum, as a set, so an unknown ?role= is a clean empty
 *  answer rather than a Prisma enum error surfaced as HTTP 500. */
const USER_ROLES = new Set<string>([
  'DEVOTEE',
  'PANDIT',
  'STORE_OWNER',
  'ASTROLOGER',
  'WELLNESS_INSTRUCTOR',
  'GAUSHALA_MANAGER',
  'TEMPLE_MANAGER',
  'ADMIN',
]);

/**
 * LC-11 — the admin list's status filter, mapped onto the column that backs it.
 *
 * `User.blocked` is the only moderation state the users table carries
 * (`20260511_user_blocked`: `blocked BOOLEAN NOT NULL DEFAULT false`, plus the
 * partial index `users_blocked_idx … WHERE blocked = true`, which serves the
 * `blocked` half of this filter directly).
 *
 * `pending` is deliberately absent. The admin UI shows a third status by that
 * name, but it is NOT a user column — it means "some provider profile on this
 * account is still unapproved", and it reaches the page from
 * `GET /admin/pending-approvals`. This endpoint cannot compute it, so it says
 * so (see `resolveBlockedFilter`) instead of answering an empty page.
 */
const USER_STATUS_BLOCKED: ReadonlyMap<string, boolean> = new Map([
  ['active', false],
  ['blocked', true],
]);

/**
 * LC-11 — the caller asked to filter by a status this endpoint cannot express.
 *
 * Refused rather than answered empty, and the asymmetry with an unknown ROLE
 * (which IS answered with an empty page, above) is deliberate: a role that is
 * not in the enum genuinely has no holders, so "0 users" is true. A status this
 * service cannot compute describes accounts that really exist — answering "0"
 * for `?status=pending` would tell an operator nobody is awaiting approval
 * while providers sit in the queue. That is the same lying number the finding
 * is about, just with a different filter on it.
 *
 * `routes/admin.ts` turns this into a 400 so the caller is told which values
 * the endpoint understands.
 */
export class UnsupportedUserStatusError extends Error {
  readonly supported: readonly string[];

  constructor(status: string, supported: readonly string[]) {
    super(
      `Unsupported status filter "${status}". ` +
        `GET /admin/users can filter status by: ${supported.join(', ')}.`,
    );
    this.name = 'UnsupportedUserStatusError';
    this.supported = supported;
  }
}

/**
 * `true` / `false` to constrain `User.blocked`, or `null` for "no status
 * filter". Throws `UnsupportedUserStatusError` for anything else.
 *
 * The `=== undefined` check is load-bearing: `USER_STATUS_BLOCKED.get('active')`
 * is `false`, and a truthiness test here would reject the `active` filter as
 * unknown.
 */
function resolveBlockedFilter(status: string | undefined): boolean | null {
  if (status === undefined || status === '') return null;
  const blocked = USER_STATUS_BLOCKED.get(status);
  if (blocked === undefined) {
    throw new UnsupportedUserStatusError(status, [...USER_STATUS_BLOCKED.keys()]);
  }
  return blocked;
}

/**
 * AO-15: the booking population every figure on /admin/reports is drawn from.
 *
 * A booking that was cancelled or refunded is not a booking the platform did;
 * everything else on the way to delivery is. The "Total Bookings" tile has
 * always used this set — the Popular Pujas card used no filter at all, which is
 * how the card's rows came to sum to MORE than the tile above them. Declared
 * once so the two can never diverge again.
 */
const COUNTED_BOOKING_STATUSES: readonly BookingStatus[] = [
  'pending_payment',
  'confirmed',
  'priest_assigned',
  'in_progress',
  'completed',
  'video_uploaded',
  'delivered',
];

/**
 * CT-ADMIN-2 — the population every MONEY figure on /admin/reports is summed
 * over, which is NOT the population the bookings are counted over.
 *
 * Measured on prod 2026-09-08: `popularPujas[].revenueInr` totalled Rs 6,307
 * while /admin/dashboard reported `totalRevenue: 0` and /admin/metrics/investor
 * reported `gmvCumulativePaise: 0`. All three were arithmetically correct. The
 * 6,307 was the price of six bookings still in `pending_payment` with not one
 * `captured` Payment row behind them, published under a field named revenue.
 *
 * `COUNTED_BOOKING_STATUSES` is right for the COUNT and is deliberately left
 * alone — a booking awaiting payment is still a booking the platform took, and
 * removing `pending_payment` from it would move the "Total Bookings" tile,
 * which is currently correct. But "did this booking happen?" and "did the money
 * arrive?" are different questions, and only the payments table answers the
 * second: booking status is a proxy that the schema does not enforce, since
 * `pending_payment -> confirmed` is a permitted manual transition
 * (booking.service.ts:358) that no payment has to precede.
 *
 * So the money population keeps the status whitelist — cancelled and refunded
 * money is not revenue either — and adds the evidence. `payments: { some: {
 * status: 'captured' } }` is the same test /admin/dashboard applies
 * (`payment.aggregate({ where: { status: 'captured' } })`, getDashboard below)
 * and the same idiom /admin/metrics already uses to identify a paying user
 * (routes/admin-metrics.ts:214), so the three screens now answer from one
 * definition of collected money instead of three.
 *
 * `partially_refunded` is deliberately NOT in that list even though such a
 * booking still holds money, for two reasons that point the same way: including
 * it would de-reconcile this figure from getDashboard, which counts `captured`
 * only; and the amount summed here is `booking.priceAmount`, which a partial
 * refund does not reduce, so counting one would overstate by the refunded part.
 * Excluding it understates instead — the safe direction for a money figure. If
 * the platform decides partial refunds count, this and getDashboard change
 * together or they diverge again.
 */
const COLLECTED_BOOKING_WHERE: Prisma.PujaBookingWhereInput = {
  status: { in: [...COUNTED_BOOKING_STATUSES] },
  payments: { some: { status: 'captured' } },
};

/** Exported for the AO-15 and CT-ADMIN-2 population tests. */
export const __reportsTesting = { COUNTED_BOOKING_STATUSES, COLLECTED_BOOKING_WHERE };

// ─── Types ──────────────────────────────────────────────────────────────────────

interface UserFilters {
  role?: string;
  /**
   * LC-11: `'active' | 'blocked'`, applied to `User.blocked` by the query.
   *
   * The comment that stood here until 2026-08-24 said "User has no status
   * column — applying it would 500 every /admin/users call… we ignore it
   * here", and it was wrong twice over. `User.blocked` has existed since
   * `20260511_user_blocked` and THIS FILE already reads it (the `blocked` /
   * `blockedAt` / `blockedReason` fields on every enriched row). And ignoring
   * a filter the route accepts is worse than not accepting it: an operator who
   * asks for blocked accounts gets EVERY account back next to a total that
   * counts everyone, and has no way to tell that the filter did nothing.
   *
   * A status this service cannot express is refused, not ignored — see
   * `resolveBlockedFilter`.
   */
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}

interface DashboardStats {
  totalUsers: number;
  usersByRole: Record<string, number>;
  totalRevenue: number;
  /** Captured payments on cancelled bookings, awaiting refund; excluded from totalRevenue. */
  pendingRefundInr: number;
  pendingApprovals: number;
  activeSubscriptions: number;
  recentTransactions: Array<{
    id: string;
    userId: string;
    type: string;
    amount: number;
    status: string;
    createdAt: string;
  }>;
}

interface RevenueBreakdown {
  /**
   * DI-08 (2026-08-12): DEPRECATED NAME, unchanged VALUE. This has always been
   * the PLATFORM's cut, while /admin/commissions lists PROVIDER earnings — the
   * two were 5.8x apart on prod (1142.91 vs 6580) and both were labelled
   * "commissions", so an admin could not tell whether the platform was
   * under-collecting or the ledger was corrupt. Read `platformTakeInr`.
   */
  totalCommissions: number;
  /** The platform's own revenue from the take rate on PAID commissions. */
  platformTakeInr: number;
  /** What providers earned on those same PAID commissions (sum of `amount`). */
  providerEarningsInr: number;
  totalSubscriptions: number;
  pendingPayouts: number;
  commissions: Array<{
    id: string;
    // P0 #S-04: bookingId is now nullable (a Commission row may back a store
    // order via storeOrderId instead). Either bookingId or storeOrderId is set.
    bookingId: string | null;
    storeOrderId?: string | null;
    providerId: string;
    amount: number;
    status: string;
    createdAt: string;
  }>;
  subscriptionRevenue: Array<{
    plan: string;
    role: string;
    count: number;
    totalAmount: number;
  }>;
}

interface PendingApproval {
  id: string;
  userId: string;
  role: string;
  profileName: string;
  city: string | null;
  createdAt: string;
}

/**
 * SCAL-04: how many pending providers one call may materialise.
 *
 * The six approval queues were each read with an unfiltered pending lookup —
 * no take, no orderBy, no select, six times, full profile rows. This is the
 * list on the platform most likely to grow without bound: an unreviewed signup
 * stays in it forever, so the read scales with the operator's own backlog.
 *
 * 100 is the same ceiling the public list routes use. It is a page for a human
 * to work, not a data export.
 */
export const PENDING_APPROVAL_PAGE = 100;

/**
 * A page of the approval queue plus the size of the queue it came from.
 *
 * `total` is counted in SQL, never `items.length`. Bounding the read without
 * this makes the count agree with the truncated page — which is precisely
 * SCAL-09's defect ("a nearly-empty page with a wrong count, so the operator
 * concludes there are no pandits when there are thousands"), reintroduced on a
 * different screen.
 */
export interface PendingApprovalPage {
  items: PendingApproval[];
  total: number;
  hasMore: boolean;
}

interface ReportsResponse {
  generatedAt: string;
  userGrowth: Array<{ month: string; users: number }>;
  bookingStats: Array<{
    label: string;
    /** All-time count for this status group (not month-to-date). */
    value: number;
    /** Created since the 1st of this month (month to date). */
    thisMonth: number;
    /** Created during the whole previous calendar month. */
    lastMonth: number;
    /** null whenever last month is 0: there is nothing to compare against. */
    changePct: number | null;
  }>;
  popularPujas: Array<{
    pujaTypeId: string;
    name: string;
    bookings: number;
    /** Money collected: bookings from `bookings` that have a captured payment. */
    revenueInr: number;
    /**
     * CT-ADMIN-2: the price of all `bookings`, paid or not. The pipeline number
     * is useful — it is just not revenue, and it used to be published as
     * `revenueInr`. Both ship, over populations that differ only by "was it paid
     * for", so the relationship is visible rather than inferred (the DI-08
     * precedent on /admin/commissions).
     */
    bookedValueInr: number;
    avgRating: number | null;
  }>;
  popularServices: Array<{
    id: string;
    name: string;
    type: 'Astrology' | 'Wellness';
    sessions: number;
    rating: number | null;
  }>;
  geographicDistribution: Array<{ state: string; users: number; pct: number }>;
}

/**
 * The row shape `getUsers` enriches. Structural rather than Prisma's `User` so
 * the mapper is checked against the columns it actually reads, not against
 * whatever the model happens to declare. There is now ONE producer — SCAL-04
 * collapsed the role-filtered path into the same paged read — but the type
 * stays: it is what stops a column being dropped from the query while the
 * mapper still reads it.
 */
interface AdminUserRow {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  subscriptionTier: unknown;
  blocked: boolean;
  blockedAt: Date | null;
  blockedReason: string | null;
  createdAt: Date;
}

// ─── Service ────────────────────────────────────────────────────────────────────

export class AdminService {
  async getUsers(filters: UserFilters) {
    // LC-11: resolved BEFORE the try. An unsupported status is a bad request,
    // not a database failure, and the catch below logs everything it sees as
    // "[admin.service.listUsers] DB failure" — routing this through it would
    // put a lie in the operator's logs on the way to the right HTTP status.
    const blockedFilter = resolveBlockedFilter(filters.status);

    try {
      // SCAL-09: `filters.limit` arrived unbounded from routes/admin.ts, and a
      // negative page produced a negative OFFSET. Public list routes already
      // clamp to [1, 100]; the admin list is the one an operator hammers.
      const page = clampPage(filters.page);
      const limit = clampLimit(filters.limit);
      const skip = (page - 1) * limit;

      const where: Record<string, unknown> = {};

      if (filters.search) {
        where.OR = [
          { fullName: { contains: filters.search, mode: 'insensitive' } },
          { email: { contains: filters.search, mode: 'insensitive' } },
          { phone: { contains: filters.search } },
        ];
      }

      // LC-11: the status filter used to be dropped on the floor here, so
      // `?status=blocked` returned every user next to a total counting every
      // user — a filter the API accepted, acknowledged with 200, and did not
      // apply. It constrains the query, which means it constrains `total` too.
      if (blockedFilter !== null) where.blocked = blockedFilter;

      // SCAL-09: the role filter used to run as a JS `.filter()` on the 20 rows
      // page 1 had already fetched, while `total` came from an UNFILTERED
      // count. Filtering by ADMIN therefore returned "however many of the first
      // 20 users are admins" next to a total counting everyone — an operator
      // reads that as "there are no pandits" when there are thousands. The
      // predicate has to constrain the query so the page AND the count agree.
      //
      // SCAL-04 (2026-08-28): this is now ONE predicate on ONE query, and that
      // is the whole fix. The endpoint previously had two workarounds stacked
      // on each other, both of them present only because the natural shape
      // below was not expressible:
      //
      //   · until 2026-08-21 it resolved the role to EVERY holder id and passed
      //     that list back as an `IN (...)` — in the page query AND in the
      //     count. The one read in this service that scaled with the whole USER
      //     BASE, and it scaled outbound as well as inbound: at 200k holders
      //     the uuid list alone is ~7 MB per statement, twice per request.
      //   · from 2026-08-21 it was a hand-written `$queryRaw` JOIN with that
      //     scan retained behind a logged catch, because production is
      //     suspended and no statement in this repo could be executed against a
      //     database to prove its identifiers were right.
      //
      // `roleAssignments: { some: { role } }` is what both were imitating.
      // Prisma used to reject it outright ("Unknown argument 'roleAssignments'"
      // → HTTP 500 "Failed to list users") because `UserRoleAssignment` had no
      // `@relation` to `User`; that relation is now declared, carried by
      // migrations/20260828100000_scal04_user_role_assignment_fk, which adds the
      // foreign key NOT VALID inside a guarded DO block so it can neither read
      // an existing row nor abort the boot migration. See the schema comment.
      //
      // Cost: the page reads `limit` rows, the count reads none, and the
      // predicate goes to Postgres as the role string. Nothing here grows with
      // the number of people holding the role. Crucially there is also no
      // hand-written identifier left to be wrong about, so the fallback the
      // JOIN needed — which WAS the whole-user-base scan — is deleted, not
      // merely bypassed.
      if (filters.role) {
        if (!USER_ROLES.has(filters.role)) {
          // An unknown role matches nobody. Say so honestly (empty page, total
          // 0) rather than letting Prisma throw on an invalid enum value and
          // answering 500 to what is really a bad query parameter.
          return { users: [], total: 0, page, limit };
        }
        // Set on the SAME `where` the count below uses. Building a second
        // object for the count is how SCAL-09's lying number happened: a page
        // filtered one way beside a total counted another.
        where.roleAssignments = { some: { role: filters.role as UserRole } };
      }

      const [users, total] = (await Promise.all([
        prisma.user.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
        }),
        prisma.user.count({ where }),
      ])) as [AdminUserRow[], number];

      // Fetch role assignments for users.
      //
      // Bounded by the page (clampLimit caps `limit` at 100), so this is not a
      // SCAL-04 ratchet entry and no `take` belongs here — truncating it would
      // blank the Roles column for whoever fell off the end. The COLUMNS were
      // the waste: the map below reads `userId` and `role`, and the query was
      // returning whole rows. A user can hold all eight roles, so that is up to
      // 800 rows of id + isPrimary + createdAt discarded per page view of the
      // first screen an operator opens.
      const userIds = users.map((u) => u.id);
      const roleAssignments = await prisma.userRoleAssignment.findMany({
        where: { userId: { in: userIds } },
        select: { userId: true, role: true },
      });

      // Gurukul owners hold no dedicated role, so the list shows them only as
      // devotees. Tag them (tester finding). Best effort, bounded by the page.
      const gurukulOwners = new Set<string>();
      try {
        const owned = await Promise.resolve(
          prisma.gurukul.findMany({
            where: { ownerId: { in: userIds } },
            select: { ownerId: true },
            take: userIds.length * 5 || 1,
          }),
        );
        for (const g of Array.isArray(owned) ? owned : []) if (g.ownerId) gurukulOwners.add(g.ownerId);
      } catch {
        /* the tag is optional */
      }

      const roleMap = new Map<string, string[]>();
      for (const ra of roleAssignments) {
        const existing = roleMap.get(ra.userId) ?? [];
        existing.push(ra.role);
        roleMap.set(ra.userId, existing);
      }

      const enriched = users.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        phone: u.phone,
        roles: roleMap.get(u.id) ?? ['DEVOTEE'],
        isGurukulOwner: gurukulOwners.has(u.id),
        subscriptionTier: u.subscriptionTier,
        // AO-01: the admin table's Status column had no field to read, so it
        // showed every account as active — including ones an operator had just
        // "blocked". Moderation state has to come back from the server or the
        // UI is only ever displaying its own optimistic guess.
        blocked: u.blocked,
        blockedAt: u.blockedAt ? u.blockedAt.toISOString() : null,
        blockedReason: u.blockedReason,
        createdAt: u.createdAt.toISOString(),
      }));

      // No post-pagination filtering: the `where.id` restriction above already
      // constrained BOTH the page and `total`, so every row fetched belongs in
      // the answer. Re-filtering here would drop rows whose role assignments
      // arrive in the second query and re-open SCAL-09.
      return { users: enriched, total, page, limit };
    } catch (err) {
      // Previously this catch served MOCK_USERS — a DB blip silently returned
      // 8 fake admin users to the admin UI. Fail loud instead so the operator
      // sees the real error and the dashboard does not display fake data.
      console.error('[admin.service.listUsers] DB failure', err);
      throw err;
    }
  }

  async getUserById(id: string) {
    try {
      const user = await prisma.user.findUnique({ where: { id } });
      if (!user) return null;

      const roles = await prisma.userRoleAssignment.findMany({
        where: { userId: id },
      });

      // Try to fetch associated profiles
      const [pandit, store, astrologer, wellness, gaushala, temple] = await Promise.all([
        prisma.panditProfile.findUnique({ where: { userId: id } }).catch(() => null),
        prisma.storeProfile.findUnique({ where: { userId: id } }).catch(() => null),
        prisma.astrologerProfile.findUnique({ where: { userId: id } }).catch(() => null),
        prisma.wellnessProfile.findUnique({ where: { userId: id } }).catch(() => null),
        prisma.gaushalaProfile.findUnique({ where: { userId: id } }).catch(() => null),
        prisma.templeProfile.findUnique({ where: { userId: id } }).catch(() => null),
      ]);

      return {
        ...user,
        roles: roles.map((r) => r.role),
        profiles: {
          pandit,
          store,
          astrologer,
          wellness,
          gaushala,
          temple,
        },
      };
    } catch (err) {
      console.error('[admin.service.getUserById] DB failure', err);
      throw err;
    }
  }

  async updateUser(
    id: string,
    updates: { approved?: boolean; blocked?: boolean; blockedReason?: string; roles?: string[] },
  ) {
    try {
      const user = await prisma.user.findUnique({ where: { id } });
      if (!user) return null;

      // Cause quality gate: approving a gaushala/temple whose profile is below
      // the bar (see lib/cause-quality.ts) is refused BEFORE any write, so a
      // 400 leaves no partial state. Un-approving is never gated.
      if (updates.approved === true) {
        const roles =
          updates.roles ??
          (await prisma.userRoleAssignment.findMany({ where: { userId: id }, take: 20 })).map((r) => r.role);
        await assertCauseApprovable(id, roles, { missingProfileFails: !!updates.roles });
      }

      // If roles are being updated, sync role assignments
      if (updates.roles) {
        await prisma.userRoleAssignment.deleteMany({ where: { userId: id } });
        await prisma.userRoleAssignment.createMany({
          data: updates.roles.map((role, idx) => ({
            userId: id,
            role: role as
              | 'DEVOTEE'
              | 'PANDIT'
              | 'STORE_OWNER'
              | 'ASTROLOGER'
              | 'WELLNESS_INSTRUCTOR'
              | 'GAUSHALA_MANAGER'
              | 'TEMPLE_MANAGER'
              | 'ADMIN',
            isPrimary: idx === 0,
          })),
        });

        // Mirror the signup-handler stub-profile seeding so /admin/approvals
        // surfaces this user the moment an admin promotes them to a provider
        // role. Without this the role assignment exists but the *_profiles row
        // doesn't, leaving the approval queue silently empty.
        const fullName = user.fullName || user.email || 'Unnamed';
        for (const role of updates.roles) {
          try {
            switch (role) {
              case 'PANDIT':
                await prisma.panditProfile.upsert({
                  where: { userId: id },
                  update: {},
                  create: {
                    userId: id,
                    experience: 0,
                    specialties: [],
                    languages: [],
                    pricePerPuja: 500,
                  },
                });
                break;
              case 'STORE_OWNER':
                await prisma.storeProfile.upsert({
                  where: { userId: id },
                  update: {},
                  create: { userId: id, storeName: fullName, categories: [] },
                });
                break;
              case 'ASTROLOGER':
                await prisma.astrologerProfile.upsert({
                  where: { userId: id },
                  update: {},
                  create: {
                    userId: id,
                    displayName: fullName,
                    specialties: [],
                    experience: 0,
                    languages: [],
                    pricePerMinute: 10,
                  },
                });
                break;
              case 'WELLNESS_INSTRUCTOR':
                await prisma.wellnessProfile.upsert({
                  where: { userId: id },
                  update: {},
                  create: {
                    userId: id,
                    displayName: fullName,
                    specialties: [],
                    certifications: [],
                    experience: 0,
                    pricePerSession: 500,
                  },
                });
                break;
              case 'GAUSHALA_MANAGER':
                await prisma.gaushalaProfile.upsert({
                  where: { userId: id },
                  update: {},
                  create: { userId: id, gaushalaName: fullName, totalCows: 0 },
                });
                break;
              case 'TEMPLE_MANAGER':
                await prisma.templeProfile.upsert({
                  where: { userId: id },
                  update: {},
                  create: { userId: id, templeName: fullName },
                });
                break;
            }
          } catch {
            // Profile upsert failure must not roll back the role assignment.
          }
        }
      }

      // If approving provider profiles
      if (updates.approved !== undefined) {
        const roleAssignments = await prisma.userRoleAssignment.findMany({
          where: { userId: id },
        });

        for (const ra of roleAssignments) {
          const now = new Date();
          switch (ra.role) {
            case 'PANDIT':
              await prisma.panditProfile.updateMany({
                where: { userId: id },
                data: { approved: updates.approved, approvedAt: updates.approved ? now : null },
              });
              // A pandit lives in TWO tables and approval only ever reached one
              // of them. routes/priests-public.ts lists on
              // `{ isVerified: true, status: 'active' }` (Priest), while the
              // admin queue reads PanditProfile.approved — and nothing in the
              // API wrote Priest.isVerified, since POST/PATCH /admin/priests
              // are notImplemented stubs. Measured on prod 2026-09-08: after an
              // admin clicked Approve, PanditProfile.approved was true and
              // Priest.isVerified was still false, so GET /priests kept
              // returning only the 3 pandits seeded straight into the DB. The
              // operator saw "All caught up!" and the pandit was unbookable.
              // updateMany (not update) because a pandit who has not completed
              // /onboarding/provider has no Priest row yet — that must be a
              // no-op, not a throw that rolls back the approval.
              await prisma.priest.updateMany({
                where: { userId: id },
                data: { isVerified: updates.approved },
              });
              if (!updates.approved) {
                // Suspension must close the portal as well: with approval off a pandit
                // is live from registration, so un-approving has to do more than hide
                // them. Only an active row is touched; suspended stays suspended.
                await prisma.priest.updateMany({
                  where: { userId: id, status: 'active' },
                  data: { status: 'inactive' },
                });
              }
              if (updates.approved) {
                // Approval must also make the portal reachable: requireRole('priest')
                // needs an ACTIVE Priest row. A pandit who signed up but never
                // finished /onboarding/provider had no row (so the update above
                // matched nothing), and one who opened the portal early got an
                // `inactive` backfill row that nothing ever flipped. Either way an
                // approved pandit got 403 on every /priest/* call. Suspended
                // pandits are left suspended.
                const existing = await prisma.priest.findUnique({
                  where: { userId: id },
                  select: { id: true, status: true },
                });
                if (existing) {
                  if (existing.status === 'inactive') {
                    await prisma.priest.update({
                      where: { id: existing.id },
                      data: { status: 'active' },
                    });
                  }
                } else {
                  const pp = await prisma.panditProfile.findUnique({ where: { userId: id } });
                  const u = await prisma.user.findUnique({ where: { id }, select: { fullName: true } });
                  if (pp) {
                    await prisma.priest.create({
                      data: {
                        userId: id,
                        displayName: u?.fullName ?? 'Pandit',
                        specializations: pp.specialties ?? [],
                        languages: pp.languages ?? [],
                        experienceYears: pp.experience ?? 0,
                        bio: pp.bio ?? null,
                        // Mirrors the updateMany above: the admin's decision, not a
                        // literal. verificationStatus stays at its default — TC-08
                        // forbids any route from minting a vetting verdict.
                        isVerified: updates.approved,
                        status: 'active',
                      },
                    });
                  }
                }
              }
              break;
            case 'STORE_OWNER':
              await prisma.storeProfile.updateMany({
                where: { userId: id },
                data: { approved: updates.approved },
              });
              break;
            case 'ASTROLOGER':
              await prisma.astrologerProfile.updateMany({
                where: { userId: id },
                data: { approved: updates.approved },
              });
              break;
            case 'WELLNESS_INSTRUCTOR':
              await prisma.wellnessProfile.updateMany({
                where: { userId: id },
                data: { approved: updates.approved },
              });
              break;
            case 'GAUSHALA_MANAGER':
              await prisma.gaushalaProfile.updateMany({
                where: { userId: id },
                data: { approved: updates.approved },
              });
              break;
            case 'TEMPLE_MANAGER':
              await prisma.templeProfile.updateMany({
                where: { userId: id },
                data: { approved: updates.approved },
              });
              break;
          }
        }

        // Best-effort approval/rejection email. Wrapped in try/catch so a
        // Resend outage doesn't roll back the approval. sendEmail() itself
        // no-ops when RESEND_API_KEY is unset, so dev/demo stays silent
        // without errors.
        await this.sendApprovalEmail(id, updates.approved, roleAssignments).catch(() => undefined);
      }

      // AO-01 (2026-08-12, P0): actually block the user.
      //
      // `blocked` has been in this method's SIGNATURE since it was written, and
      // User.blocked / blockedReason / blockedAt have existed in the schema all
      // along — but nothing ever wrote them. The admin UI's Ban button flipped
      // the Status badge optimistically, the API answered 200, and the account
      // stayed fully live: still able to sign in, take bookings and take money.
      // This is the platform's ONLY moderation control, so an operator blocking
      // a fraudulent pandit got a green confirmation and moved on while nothing
      // happened. The only way to notice was to reload and re-check every action.
      if (updates.blocked !== undefined) {
        await prisma.user.update({
          where: { id },
          data: {
            blocked: updates.blocked,
            blockedAt: updates.blocked ? new Date() : null,
            // Clear the reason on unblock so a stale one cannot linger and
            // reappear if the account is blocked again later.
            blockedReason: updates.blocked ? (updates.blockedReason ?? null) : null,
          },
        });
      }

      // SCAL-05: the auth middleware caches a verified session for up to a
      // minute, so a moderation action has to evict it explicitly or the ban
      // would not bite until the cache expired — the operator would get a green
      // confirmation while the account kept taking bookings, which is the exact
      // failure AO-01 just removed. Roles are cached in the same entry, so an
      // approval/role change evicts too.
      invalidateAuthUser(id);
      // Blocking also kills the access tokens already issued (they are verified
      // offline and would otherwise live to their `exp` on other containers).
      if (updates.blocked === true) await revokeUserTokens(id);

      return { message: 'User updated', userId: id, blocked: updates.blocked };
    } catch (err) {
      // NEVER report success on failure. This used to answer
      // "User updated (mock)" — a 200 with a success message — for ANY error,
      // so a DB outage was indistinguishable from a completed moderation
      // action. Same class as the fabricated revenue in getRevenue, and the
      // same fix: fail loud, exactly as getUsers already does.
      console.error('[admin.service.updateUser] failed', { id, err });
      throw err;
    }
  }

  async getDashboard(): Promise<DashboardStats> {
    try {
      // `totalRevenue` is MTD — the admin dashboard label reads "Revenue
      // (this month)" and the previous "sum of last 10 transactions"
      // implementation was misleading once volume crossed ~10/day.
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

      const [
        totalUsers,
        roleAssignments,
        subscriptions,
        recentTransactions,
        mtdSubscriptionAgg,
        mtdCapturedAgg,
        pendingRefundAgg,
        mtdOffPayment,
      ] =
        await Promise.all([
          prisma.user.count(),
          // SCAL-04 (2026-08-13): count roles in SQL.
          //
          // This was `userRoleAssignment.findMany()` — no where clause, the
          // whole table — read only to tally roles in the JS loop below.
          // EXPLAIN (ANALYZE, SERIALIZE) put that at 33,360 kB against a
          // 200k-row table: the largest single transfer in the API, on the
          // first page an admin opens, into a 512 MB container. groupBy
          // returns one row per role instead.
          prisma.userRoleAssignment.groupBy({ by: ['role'], _count: { _all: true } }),
          prisma.marketplaceSubscription.count({ where: { status: 'ACTIVE' } }),
          prisma.transaction.findMany({
            where: { status: 'COMPLETED' },
            orderBy: { createdAt: 'desc' },
            take: 10,
          }),
          prisma.transaction.aggregate({
            where: { status: 'COMPLETED', createdAt: { gte: monthStart } },
            _sum: { amount: true },
          }),
          // AO-04 (2026-08-12, P0): the marketplace half of the number.
          //
          // "Revenue This Month" summed COMPLETED `Transaction` rows only — and
          // the ONLY writers of that table are in subscription.service. No puja
          // booking, store order, donation or consultation has ever created a
          // Transaction. So the founder's single most important tile could
          // never show marketplace revenue: it was structurally Rs 0, and wrong
          // in the direction that HIDES success — it would still read Rs 0 on
          // the day the platform took its first Rs 1,00,000. Meanwhile
          // /admin/reports read a different source and showed a real number, so
          // two admin screens flatly contradicted a third.
          //
          // Captured payments are the money that actually arrived. This is GMV
          // COLLECTED, not the platform's net cut — that is
          // getRevenue().totalCommissions, derived through commission-math.
          // Keeping the two clearly separate is the whole reason the ledger
          // conventions exist.
          //
          // Captures on a cancelled booking are owed back, so they are not
          // revenue; see lib/revenue-where.ts.
          prisma.payment.aggregate({
            where: { ...REVENUE_PAYMENT_WHERE, createdAt: { gte: monthStart } },
            _sum: { amount: true },
          }),
          // Cancelled bookings whose payment is still captured: awaiting refund.
          // All-time, because an unrefunded liability does not expire with the month.
          prisma.payment.aggregate({
            where: PENDING_REFUND_PAYMENT_WHERE,
            _sum: { amount: true },
          }),
          // Paid consultations + wellness enrolments write no Payment row, so
          // they are added from their own tables (lib/off-payment-revenue.ts
          // states the formula and why it cannot double count).
          sumOffPaymentRevenue(prisma, { since: monthStart }),
        ]);

      const usersByRole: Record<string, number> = {};
      for (const group of roleAssignments) {
        usersByRole[group.role] = group._count._all;
      }

      // Money collected this month = captured marketplace payments + completed
      // subscription charges. Both halves, one number, same basis as
      // /admin/metrics — so /admin, /admin/revenue and /admin/reports agree.
      const totalRevenue =
        Number(mtdCapturedAgg._sum.amount ?? 0) +
        Number(mtdSubscriptionAgg._sum.amount ?? 0) +
        mtdOffPayment.totalInr;
      const transactions = recentTransactions;

      // Count pending approvals across all profile types
      const [
        pendingPandits,
        pendingStores,
        pendingAstrologers,
        pendingWellness,
        pendingGaushalas,
        pendingTemples,
      ] = await Promise.all([
        prisma.panditProfile.count({ where: { approved: false } }),
        prisma.storeProfile.count({ where: { approved: false } }),
        prisma.astrologerProfile.count({ where: { approved: false } }),
        prisma.wellnessProfile.count({ where: { approved: false } }),
        prisma.gaushalaProfile.count({ where: { approved: false } }),
        prisma.templeProfile.count({ where: { approved: false } }),
      ]);

      return {
        totalUsers,
        usersByRole,
        totalRevenue,
        pendingRefundInr: Number(pendingRefundAgg._sum.amount ?? 0),
        pendingApprovals:
          pendingPandits +
          pendingStores +
          pendingAstrologers +
          pendingWellness +
          pendingGaushalas +
          pendingTemples,
        activeSubscriptions: subscriptions,
        recentTransactions: transactions.map((t) => ({
          id: t.id,
          userId: t.userId,
          type: t.type,
          amount: Number(t.amount),
          status: t.status,
          createdAt: t.createdAt.toISOString(),
        })),
      };
    } catch (err) {
      // Previously returned a fake dashboard with 8 users and ₹125000 fake
      // revenue on any DB failure. Fail loud so the admin UI surfaces the real
      // error instead of misleading the operator with mock numbers.
      console.error('[admin.service.getMetrics] DB failure', err);
      throw err;
    }
  }

  async getRevenue(): Promise<RevenueBreakdown> {
    try {
      // These figures are the founder's revenue dashboard (web /admin/revenue,
      // the mobile admin screen and the CSV exports), so they must be TOTALS.
      //
      // They used to be computed from `findMany({ take: 50 })` — the 50 most
      // recent rows — and reported as the platform-wide total. That is right
      // only until the 51st commission exists, after which the dashboard
      // silently under-reports revenue by an amount that grows with the
      // business. A founder deciding whether to spend on acquisition would be
      // reading a number that gets more wrong the better things go.
      //
      // Grouping by `percentage` makes the platform cut exactly derivable
      // without loading the table: within a rate bucket
      //     platformCut = sum(amount) * rate / (1 - rate)
      // which is commission-math's identity applied once per DISTINCT RATE
      // rather than once per row. There are a handful of rates (0.20 today), so
      // this is bounded and exact rather than sampled.
      const [paidByRate, pendingAgg, recentCommissions, subscriptions] = await Promise.all([
        prisma.commission.groupBy({
          by: ['percentage'],
          where: { status: 'PAID' },
          _sum: { amount: true },
        }),
        prisma.commission.aggregate({
          where: { status: 'PENDING' },
          _sum: { amount: true },
        }),
        // The "Recent commissions" table only — deliberately bounded, and NOT
        // the basis of any total above.
        prisma.commission.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
        // SCAL-04 (2026-08-15): bucket subscriptions in SQL.
        //
        // This used to be an unbounded row scan of every ACTIVE
        // MarketplaceSubscription — no take, no cursor, no select — read only
        // to sum `amount` in a JS reduce and bucket by (plan, role) in a JS
        // Map. One ACTIVE row exists per paying customer and it never leaves
        // the set while they pay, so it is the read on the founder's own
        // dashboard that grows fastest with success, inside a 512 MB container.
        //
        // groupBy returns one row per (plan, role) instead — a handful today,
        // bounded by the product catalogue rather than by the customer count.
        // Postgres SUM over numeric is exact, so the figure is unchanged.
        //
        // The prose above deliberately does not spell out the old call: the
        // SCAL-04 ratchet scanner matches call TEXT, so quoting it here would
        // have kept the count at 95 and hidden this removal.
        prisma.marketplaceSubscription.groupBy({
          by: ['plan', 'role'],
          where: { status: 'ACTIVE' },
          _count: { _all: true },
          _sum: { amount: true },
        }),
      ]);

      // `Commission.amount` is the PROVIDER's earning, not the platform's cut
      // (lib/commission-math.ts). Summing it into "Commissions Earned" reported
      // provider payouts as platform revenue — a ~4x overstatement on a 20/80
      // split. The platform's share is derived from the stored take rate.
      const platformTakeInr = paidByRate.reduce((sum, bucket) => {
        const providerTotal = bucket._sum.amount ?? new Prisma.Decimal(0);
        return sum + commissionPlatformCut(providerTotal, bucket.percentage).toNumber();
      }, 0);

      // DI-08: the other half of the same money, reported next to it. Without
      // this an admin comparing the dashboard to /admin/commissions sees two
      // numbers 5.8x apart with no way to tell that one is the platform's cut
      // and the other is what providers earned.
      const providerEarningsInr = paidByRate.reduce(
        (sum, bucket) => sum + Number(bucket._sum.amount ?? 0),
        0,
      );

      // Pending payouts genuinely IS what providers are owed, so this one keeps
      // summing `amount` — it was the under-reported figure before.
      const pendingPayouts = Number(pendingAgg._sum.amount ?? 0);

      // `_sum` is null when a bucket matched no summable value — that is zero,
      // not NaN, and the JS reduce this replaced would have produced 0 there too.
      const subGroups = new Map<
        string,
        { plan: string; role: string; count: number; totalAmount: number }
      >();
      for (const bucket of subscriptions) {
        subGroups.set(`${bucket.plan}-${bucket.role}`, {
          plan: bucket.plan,
          role: bucket.role,
          count: bucket._count?._all ?? 0,
          totalAmount: Number(bucket._sum?.amount ?? 0),
        });
      }
      const totalSubscriptions = Array.from(subGroups.values()).reduce(
        (sum, g) => sum + g.totalAmount,
        0,
      );

      return {
        // Same value it has always carried — see the interface note. Kept so
        // the deployed web/mobile admin screens do not lose the figure while
        // they migrate to `platformTakeInr`.
        totalCommissions: platformTakeInr,
        platformTakeInr,
        providerEarningsInr,
        totalSubscriptions,
        pendingPayouts,
        commissions: recentCommissions.map((c) => ({
          id: c.id,
          bookingId: c.bookingId,
          storeOrderId: c.storeOrderId,
          providerId: c.providerId,
          amount: Number(c.amount),
          status: c.status,
          createdAt: c.createdAt.toISOString(),
        })),
        subscriptionRevenue: Array.from(subGroups.values()),
      };
    } catch (err) {
      // NEVER fabricate revenue. This used to answer a hardcoded Rs 45,000 /
      // Rs 15,000 / Rs 8,000 with invented commission rows on ANY DB error, so
      // the founder's revenue dashboard showed a confident, entirely fictional
      // number whenever the database was unreachable — and the mobile admin
      // screen's error banner could never fire, because the call always
      // "succeeded". Fail loud, exactly as getUsers already does after the same
      // mistake with MOCK_USERS.
      console.error('[admin.service.getRevenue] DB failure', err);
      throw err;
    }
  }

  async getReports(): Promise<ReportsResponse> {
    const now = new Date();
    const generatedAt = now.toISOString();

    try {
      // ─── 1. User growth (last 6 calendar months) ─────────────────────────
      const months: Array<{ start: Date; end: Date; label: string }> = [];
      for (let i = 5; i >= 0; i -= 1) {
        const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
        const label =
          start.toLocaleString('en-US', { month: 'short' }) +
          ' ' +
          String(start.getFullYear()).slice(2);
        months.push({ start, end, label });
      }

      const userCounts = await Promise.all(
        months.map((m) => prisma.user.count({ where: { createdAt: { lt: m.end } } })),
      );
      const userGrowth = months.map((m, i) => ({
        month: m.label,
        users: userCounts[i] ?? 0,
      }));

      // ─── 2. Booking stats (MTD vs previous month, all statuses) ──────────
      const monthStart = months[months.length - 1]!.start;
      const prevMonthStart = months[months.length - 2]?.start ?? monthStart;
      const prevMonthEnd = monthStart;

      const statusGroups: Array<[string, BookingStatus[]]> = [
        ['Total Bookings', [...COUNTED_BOOKING_STATUSES]],
        ['Completed', ['completed', 'video_uploaded', 'delivered']],
        ['In Progress', ['confirmed', 'priest_assigned', 'in_progress']],
        ['Cancelled', ['cancelled', 'refunded']],
      ];

      const bookingStats = await Promise.all(
        statusGroups.map(async ([label, statuses]) => {
          const [thisMonth, lastMonth] = await Promise.all([
            prisma.pujaBooking.count({
              where: { status: { in: statuses }, createdAt: { gte: monthStart } },
            }),
            prisma.pujaBooking.count({
              where: {
                status: { in: statuses },
                createdAt: { gte: prevMonthStart, lt: prevMonthEnd },
              },
            }),
          ]);
          const totalToDate = await prisma.pujaBooking.count({
            where: { status: { in: statuses } },
          });
          // A month-to-date count against a whole previous month is only a trend
          // when there is a previous month to compare with; 0 -> n and 0 -> 0 are not
          // percentages (the page used to print "-100% vs last month" under a 0).
          const changePct =
            lastMonth === 0
              ? null
              : Number((((thisMonth - lastMonth) / lastMonth) * 100).toFixed(1));
          return { label, value: totalToDate, thisMonth, lastMonth, changePct };
        }),
      );

      // ─── 3. Popular pujas (top 8 by booking count) ───────────────────────
      //
      // AO-15 (prod sweep 2026-08-12): this groupBy carried NO status filter
      // while the "Total Bookings" tile directly above it excludes cancelled
      // and refunded rows. Live: tile 53, card rows 49 + 5 = 54, and the gap
      // grows with every cancellation — two numbers on one screen that cannot
      // both be true. The same unfiltered aggregate summed `priceAmount` over
      // pending_payment and cancelled rows and the card rendered it as
      // "Rs. 54.7K", inflating the per-puja read an operator makes off it with
      // money nobody ever paid.
      //
      // One population, declared once (COUNTED_BOOKING_STATUSES) and used by
      // both, so the card and the tile cannot drift apart again.
      //
      // CT-ADMIN-2 (2026-09-08) then split the MONEY back out of it: this
      // aggregate's `_sum` is the booked value of everything counted here, which
      // is the right number for `bookedValueInr` and the wrong one for anything
      // called revenue. `revenueInr` now comes from COLLECTED_BOOKING_WHERE below.
      const pujaAgg = await prisma.pujaBooking.groupBy({
        by: ['pujaTypeId'],
        where: { status: { in: [...COUNTED_BOOKING_STATUSES] } },
        _count: { _all: true },
        _sum: { priceAmount: true },
        _avg: { rating: true },
        orderBy: { _count: { pujaTypeId: 'desc' } },
        take: 8,
      });
      // CT-ADMIN-2: the money column, over the same eight puja types but the
      // COLLECTED population — see COLLECTED_BOOKING_WHERE. A second aggregate
      // rather than a second field on the one above, because a `_sum` cannot
      // carry a narrower `where` than the `_count` beside it. Narrowed to the
      // eight ids the card is about, and the EXISTS on payments rides
      // `payments_booking_id_idx` (DI-07) — so it costs the same order as the
      // aggregate above it, not a second full pass.
      const topPujaTypeIds = pujaAgg.map((p) => p.pujaTypeId);
      const [pujaTypes, collectedAgg] = await Promise.all([
        prisma.pujaType.findMany({
          where: { id: { in: topPujaTypeIds } },
          select: { id: true, name: true },
        }),
        prisma.pujaBooking.groupBy({
          by: ['pujaTypeId'],
          where: { ...COLLECTED_BOOKING_WHERE, pujaTypeId: { in: topPujaTypeIds } },
          _sum: { priceAmount: true },
        }),
      ]);
      const pujaNameMap = new Map(pujaTypes.map((p) => [p.id, p.name] as const));
      const collectedMap = new Map(
        collectedAgg.map((p) => [p.pujaTypeId, Number(p._sum.priceAmount ?? 0)] as const),
      );
      const popularPujas = pujaAgg.map((p) => ({
        pujaTypeId: p.pujaTypeId,
        name: pujaNameMap.get(p.pujaTypeId) ?? 'Unknown Puja',
        bookings: p._count._all,
        // A puja type with no captured payment is absent from collectedAgg, not
        // zero in it — the Rs 0 the prod state should have shown all along.
        revenueInr: collectedMap.get(p.pujaTypeId) ?? 0,
        bookedValueInr: Number(p._sum.priceAmount ?? 0),
        avgRating: p._avg.rating !== null ? Number(p._avg.rating.toFixed(1)) : null,
      }));

      // ─── 4. Popular services (wellness sessions + astrologer convos) ─────
      const wellnessAgg = await prisma.wellnessEnrollment.groupBy({
        by: ['sessionId'],
        _count: { _all: true },
        where: { status: { in: ['PAID', 'ATTENDED'] } },
        orderBy: { _count: { sessionId: 'desc' } },
        take: 4,
      });
      const wellnessSessions = await prisma.wellnessSession.findMany({
        where: { id: { in: wellnessAgg.map((w) => w.sessionId) } },
        select: { id: true, title: true, instructorId: true },
      });
      const wellnessInstructorIds = wellnessSessions.map((s) => s.instructorId);
      const wellnessProfiles = await prisma.wellnessProfile.findMany({
        where: { userId: { in: wellnessInstructorIds } },
        select: { userId: true, rating: true },
      });
      const wellnessRatingMap = new Map(wellnessProfiles.map((p) => [p.userId, p.rating] as const));
      const wellnessRows = wellnessAgg
        .map((w) => {
          const session = wellnessSessions.find((s) => s.id === w.sessionId);
          if (!session) return null;
          return {
            id: w.sessionId,
            name: session.title,
            type: 'Wellness' as const,
            sessions: w._count._all,
            rating: wellnessRatingMap.get(session.instructorId) ?? null,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      const astroAgg = await prisma.chatConversation.groupBy({
        by: ['providerId'],
        _count: { _all: true },
        where: { kind: 'astrology' },
        orderBy: { _count: { providerId: 'desc' } },
        take: 4,
      });
      const astrologerProfiles = await prisma.astrologerProfile.findMany({
        where: { userId: { in: astroAgg.map((a) => a.providerId) } },
        select: { userId: true, displayName: true, rating: true },
      });
      const astroProfileMap = new Map(astrologerProfiles.map((p) => [p.userId, p] as const));
      const astroRows = astroAgg
        .map((a) => {
          const prof = astroProfileMap.get(a.providerId);
          if (!prof) return null;
          return {
            id: a.providerId,
            name: prof.displayName,
            type: 'Astrology' as const,
            sessions: a._count._all,
            rating: prof.rating,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      const popularServices = [...astroRows, ...wellnessRows]
        .sort((a, b) => b.sessions - a.sessions)
        .slice(0, 5);

      // ─── 5. Geographic distribution (top 10 by User.locationState) ───────
      const stateAgg = await prisma.user.groupBy({
        by: ['locationState'],
        _count: { _all: true },
        where: { locationState: { not: null } },
        orderBy: { _count: { locationState: 'desc' } },
      });
      const totalGeoUsers = stateAgg.reduce((sum, s) => sum + s._count._all, 0);
      const top10 = stateAgg.slice(0, 10);
      const otherCount = stateAgg.slice(10).reduce((sum, s) => sum + s._count._all, 0);
      const geographicDistribution: ReportsResponse['geographicDistribution'] = top10.map((s) => ({
        state: s.locationState!,
        users: s._count._all,
        pct: totalGeoUsers > 0 ? Number(((s._count._all / totalGeoUsers) * 100).toFixed(1)) : 0,
      }));
      if (otherCount > 0) {
        geographicDistribution.push({
          state: 'Others',
          users: otherCount,
          pct: totalGeoUsers > 0 ? Number(((otherCount / totalGeoUsers) * 100).toFixed(1)) : 0,
        });
      }

      return {
        generatedAt,
        userGrowth,
        bookingStats,
        popularPujas,
        popularServices,
        geographicDistribution,
      };
    } catch {
      // DB unreachable — return empty shape rather than mock numbers so the
      // UI can render its "no data yet" states instead of fictional charts.
      return {
        generatedAt,
        userGrowth: [],
        bookingStats: [],
        popularPujas: [],
        popularServices: [],
        geographicDistribution: [],
      };
    }
  }

  async getPendingApprovals(): Promise<PendingApprovalPage> {
    try {
      const pendingWhere = { approved: false } as const;
      // `take`/`orderBy` are written out at every call site rather than hoisted
      // into a shared object: the SCAL-04 ratchet
      // (lib/unbounded-findmany.scal04.test.ts) matches on the ARGUMENT TEXT, so
      // a hoisted options object reads to it as an unbounded call and, worse, a
      // future unbounded read here would be indistinguishable from a bounded
      // one. A guard that cannot see the bound is not a guard.
      const orderOldestFirst = { createdAt: 'asc' as const };
      const [
        pandits,
        stores,
        astrologers,
        wellness,
        gaushalas,
        temples,
        panditTotal,
        storeTotal,
        astroTotal,
        wellnessTotal,
        gaushalaTotal,
        templeTotal,
      ] = await Promise.all([
        prisma.panditProfile.findMany({
          where: pendingWhere,
          orderBy: orderOldestFirst,
          take: PENDING_APPROVAL_PAGE,
        }),
        prisma.storeProfile.findMany({
          where: pendingWhere,
          orderBy: orderOldestFirst,
          take: PENDING_APPROVAL_PAGE,
        }),
        prisma.astrologerProfile.findMany({
          where: pendingWhere,
          orderBy: orderOldestFirst,
          take: PENDING_APPROVAL_PAGE,
        }),
        prisma.wellnessProfile.findMany({
          where: pendingWhere,
          orderBy: orderOldestFirst,
          take: PENDING_APPROVAL_PAGE,
        }),
        prisma.gaushalaProfile.findMany({
          where: pendingWhere,
          orderBy: orderOldestFirst,
          take: PENDING_APPROVAL_PAGE,
        }),
        prisma.templeProfile.findMany({
          where: pendingWhere,
          orderBy: orderOldestFirst,
          take: PENDING_APPROVAL_PAGE,
        }),
        prisma.panditProfile.count({ where: pendingWhere }),
        prisma.storeProfile.count({ where: pendingWhere }),
        prisma.astrologerProfile.count({ where: pendingWhere }),
        prisma.wellnessProfile.count({ where: pendingWhere }),
        prisma.gaushalaProfile.count({ where: pendingWhere }),
        prisma.templeProfile.count({ where: pendingWhere }),
      ]);
      const total =
        panditTotal + storeTotal + astroTotal + wellnessTotal + gaushalaTotal + templeTotal;

      // PanditProfile has no display-name column — `templeName` is a
      // legacy nullable field that historically held a free-form
      // descriptor and is null on every signup-stub profile. Resolve
      // the real name from the joined User row, falling back through
      // bio → "Unnamed Pandit". Without this the admin queue showed
      // every fresh pandit as "Unnamed Pandit" forever.
      const panditUsers = await prisma.user.findMany({
        where: { id: { in: pandits.map((p) => p.userId) } },
        select: { id: true, fullName: true },
      });
      const panditUserName = new Map(panditUsers.map((u) => [u.id, u.fullName] as const));

      const approvals: PendingApproval[] = [
        ...pandits.map((p) => ({
          id: p.id,
          userId: p.userId,
          role: 'PANDIT' as const,
          profileName:
            panditUserName.get(p.userId) || (p.bio ? p.bio.slice(0, 40) : 'Unnamed Pandit'),
          city: p.city,
          createdAt: p.createdAt.toISOString(),
        })),
        ...stores.map((s) => ({
          id: s.id,
          userId: s.userId,
          role: 'STORE_OWNER' as const,
          profileName: s.storeName,
          city: s.city,
          createdAt: s.createdAt.toISOString(),
        })),
        ...astrologers.map((a) => ({
          id: a.id,
          userId: a.userId,
          role: 'ASTROLOGER' as const,
          profileName: a.displayName,
          city: null,
          createdAt: a.createdAt.toISOString(),
        })),
        ...wellness.map((w) => ({
          id: w.id,
          userId: w.userId,
          role: 'WELLNESS_INSTRUCTOR' as const,
          profileName: w.displayName,
          city: null,
          createdAt: w.createdAt.toISOString(),
        })),
        ...gaushalas.map((g) => ({
          id: g.id,
          userId: g.userId,
          role: 'GAUSHALA_MANAGER' as const,
          profileName: g.gaushalaName,
          city: g.city,
          createdAt: g.createdAt.toISOString(),
        })),
        ...temples.map((t) => ({
          id: t.id,
          userId: t.userId,
          role: 'TEMPLE_MANAGER' as const,
          profileName: t.templeName,
          city: t.city,
          createdAt: t.createdAt.toISOString(),
        })),
      ];

      // Oldest wait first — the provider who has been waiting longest is the
      // one the queue exists to reach. The old sort was newest-first, which on
      // any real backlog buries them permanently below the day's signups.
      const items = approvals
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .slice(0, PENDING_APPROVAL_PAGE);

      return { items, total, hasMore: total > items.length };
    } catch (err) {
      console.error('[admin.service.getPendingApprovals] DB failure', err);
      throw err;
    }
  }

  // ─── Provider approval email helper ──────────────────────────────────────
  //
  // Picks the first non-DEVOTEE role assignment as "the" provider role for
  // the email subject and dashboard URL. When a provider holds multiple
  // roles (rare), the first wins; subsequent emails are not sent to avoid
  // a flood of identical messages on a single approval click.

  private async sendApprovalEmail(
    userId: string,
    approved: boolean,
    roleAssignments: Array<{ role: string }>,
  ): Promise<void> {
    const providerRole = roleAssignments.find((ra) => ra.role !== 'DEVOTEE')?.role;
    if (!providerRole) return;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user?.email) return;

    const baseUrl = process.env.WEB_URL ?? 'https://darshya.online';
    const meta = ROLE_EMAIL_META[providerRole as keyof typeof ROLE_EMAIL_META];
    if (!meta) return;

    let publicProfileId: string | undefined;
    if (approved) {
      // Resolve the public profile ID for the listing URL. Best-effort —
      // if the profile was just deleted between the update and this email
      // we still send a useful approval message without the link.
      publicProfileId = await this.resolvePublicProfileId(userId, providerRole);
    }

    const providerName = user.fullName || meta.fallbackName;
    const dashboardUrl = `${baseUrl}${meta.dashboardPath}`;

    const tpl = approved
      ? providerApprovedEmail({
          providerName,
          roleLabel: meta.label,
          publicProfileUrl:
            publicProfileId && meta.publicListingType
              ? `${baseUrl}/${meta.publicListingType === 'pandit' ? 'pandits' : meta.publicListingType}/${publicProfileId}`
              : undefined,
          dashboardUrl,
        })
      : providerRejectedEmail({
          providerName,
          roleLabel: meta.label,
          reapplyUrl: `${baseUrl}/onboarding/${meta.onboardingSlug}`,
        });

    await sendEmail({
      to: user.email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
    });
  }

  private async resolvePublicProfileId(userId: string, role: string): Promise<string | undefined> {
    try {
      switch (role) {
        case 'PANDIT':
          return (
            await prisma.panditProfile.findUnique({ where: { userId }, select: { id: true } })
          )?.id;
        case 'STORE_OWNER':
          return (await prisma.storeProfile.findUnique({ where: { userId }, select: { id: true } }))
            ?.id;
        case 'ASTROLOGER':
          return (
            await prisma.astrologerProfile.findUnique({ where: { userId }, select: { id: true } })
          )?.id;
        case 'WELLNESS_INSTRUCTOR':
          return (
            await prisma.wellnessProfile.findUnique({ where: { userId }, select: { id: true } })
          )?.id;
        case 'GAUSHALA_MANAGER':
          return (
            await prisma.gaushalaProfile.findUnique({ where: { userId }, select: { id: true } })
          )?.id;
        case 'TEMPLE_MANAGER':
          return (
            await prisma.templeProfile.findUnique({ where: { userId }, select: { id: true } })
          )?.id;
        default:
          return undefined;
      }
    } catch {
      return undefined;
    }
  }
}

// Metadata table keeping email subject/body in sync with the dashboard URL.
// Centralised so changing a slug in one place fixes both the email link and
// the approval CTA.
const ROLE_EMAIL_META = {
  PANDIT: {
    label: 'Pandit',
    fallbackName: 'Panditji',
    dashboardPath: '/priest',
    onboardingSlug: 'priest',
    publicListingType: 'pandit' as const,
  },
  STORE_OWNER: {
    label: 'Store',
    fallbackName: 'Store Owner',
    dashboardPath: '/store-admin',
    onboardingSlug: 'store_owner',
    publicListingType: null,
  },
  ASTROLOGER: {
    label: 'Astrologer',
    fallbackName: 'Astrologer',
    dashboardPath: '/astrologer-portal',
    onboardingSlug: 'astrologer',
    publicListingType: 'astrologer' as const,
  },
  WELLNESS_INSTRUCTOR: {
    label: 'Wellness Instructor',
    fallbackName: 'Instructor',
    dashboardPath: '/wellness-portal',
    onboardingSlug: 'wellness_instructor',
    publicListingType: 'wellness' as const,
  },
  GAUSHALA_MANAGER: {
    label: 'Gaushala Manager',
    fallbackName: 'Sevak',
    dashboardPath: '/gaushala-portal',
    onboardingSlug: 'gaushala_manager',
    publicListingType: 'gaushala' as const,
  },
  TEMPLE_MANAGER: {
    label: 'Temple Manager',
    fallbackName: 'Manager',
    dashboardPath: '/temple-portal',
    onboardingSlug: 'temple_manager',
    publicListingType: 'temple' as const,
  },
} as const;

export const adminService = new AdminService();
