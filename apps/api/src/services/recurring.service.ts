/**
 * recurring.service.ts — recurring devotional subscriptions (cross-cutting
 * Phase 2, 2026-08-06).
 *
 * Research basis: recurring donors retain 78-80%/yr (vs 32% one-time) with ~2x
 * LTV; UPI Autopay no-PIN cap is ₹15,000/txn (donations/wellness don't qualify
 * for the ₹1L enhanced tier). So every monthly plan is priced ≤₹15,000 and sold
 * as a UPI-Autopay-style recurring commitment.
 *
 * This model captures the INTENT + plan so the product flow works end-to-end
 * now (a devotee can subscribe to monthly gau-feeding / wellness batch / temple
 * seva), and an admin/system can activate it once the Razorpay mandate is set
 * up (Phase 2 wires the actual Razorpay Subscriptions API + webhooks).
 */

import { prisma } from '../lib/prisma.js';
import { razorpay, isDemoPayment } from './payment.service.js';
import { SQL_UTC_NOW } from '../lib/sql-time.js';
import { sendEmail } from '../lib/email.js';

export type RecurringPlanKind = 'gau_seva' | 'wellness_batch' | 'temple_seva' | 'custom';

/** Ensure the recurring_subscriptions table exists (idempotent). Called lazily
 * so this works before the formal migration lands. */
let ensured = false;
async function ensureRecurringTable(): Promise<void> {
  if (ensured) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS recurring_subscriptions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      plan_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      amount_inr DECIMAL(10,2) NOT NULL,
      interval TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      gaushala_id TEXT,
      temple_id TEXT,
      metadata JSONB,
      razorpay_subscription_id TEXT,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS recurring_subscriptions_user_id_idx ON recurring_subscriptions (user_id)`,
  );
  ensured = true;
}

export interface RecurringPlan {
  id: string;
  kind: RecurringPlanKind;
  name: string;
  amountInr: number;
  interval: 'monthly' | 'yearly' | 'weekly' | 'daily';
  // UPI Autopay no-PIN cap is ₹15,000/txn for these categories.
  upiAutopayOk: boolean;
}

/** Catalog of recurring plans (all ≤ ₹15,000 so UPI Autopay no-PIN works). */
export const RECURRING_PLANS: RecurringPlan[] = [
  { id: 'gau_feed_daily', kind: 'gau_seva', name: 'Gau Seva — Daily Feeding', amountInr: 51, interval: 'daily', upiAutopayOk: true },
  { id: 'gau_palan_monthly', kind: 'gau_seva', name: 'Gau Palan — Monthly Care', amountInr: 3000, interval: 'monthly', upiAutopayOk: true },
  { id: 'wellness_batch_monthly', kind: 'wellness_batch', name: 'Wellness Batch — Monthly', amountInr: 299, interval: 'monthly', upiAutopayOk: true },
  { id: 'temple_seva_monthly', kind: 'temple_seva', name: 'Monthly Seva', amountInr: 501, interval: 'monthly', upiAutopayOk: true },
];

export function getRecurringPlan(planId: string): RecurringPlan | null {
  return RECURRING_PLANS.find((p) => p.id === planId) ?? null;
}

/** Map our plan interval to a Razorpay Subscriptions period. */
function toRazorpayPeriod(interval: RecurringPlan['interval']): { period: 'daily' | 'weekly' | 'monthly' | 'yearly'; interval: number } {
  switch (interval) {
    case 'daily': return { period: 'daily', interval: 1 };
    case 'weekly': return { period: 'weekly', interval: 1 };
    case 'yearly': return { period: 'yearly', interval: 1 };
    default: return { period: 'monthly', interval: 1 };
  }
}

/**
 * Create a recurring subscription: persist the intent row, then create a
 * Razorpay Subscription (UPI Autopay mandate) and store its id + return the
 * short_url the devotee opens to AUTHORISE the mandate. In demo mode (no live
 * Razorpay key) the mandate create is a no-op proxy and the row stays
 * 'pending' — the flow is exercised end-to-end without moving money.
 */
export async function createRecurringSubscription(opts: {
  userId: string;
  planId: string;
  gaushalaId?: string;
  templeId?: string;
  metadata?: Record<string, unknown>;
}) {
  const plan = getRecurringPlan(opts.planId);
  if (!plan) throw new Error('Unknown plan.');
  await ensureRecurringTable();

  // Razorpay Subscriptions requires a PRE-CREATED Plan (plan_id) — the node SDK
  // does not accept an inline `plan` object on subscriptions.create. We look up
  // the plan id from env (RAZORPAY_PLAN_RECURRING_<PLAN_ID>). If unset, fall
  // back to the raw REST API with an inline plan (the REST endpoint accepts an
  // inline plan; if it 404s, Subscriptions isn't enabled on the account).
  const { period, interval } = toRazorpayPeriod(plan.interval);
  const reference = `rec_${Date.now().toString(36)}`;
  const envKey = `RAZORPAY_PLAN_RECURRING_${plan.id.toUpperCase()}`;
  const rzpPlanId = process.env[envKey] || '';
  let rzpSubId: string | null = null;
  let mandateUrl: string | null = null;
  try {
    if (rzpPlanId) {
      // Preferred: pre-created plan (matches the proven subscription.service pattern).
      const sub = await (razorpay as any).subscriptions.create({
        plan_id: rzpPlanId,
        total_count: 120,
        quantity: 1,
        customer_notify: 1,
        notes: {
          reference,
          planId: plan.id,
          kind: plan.kind,
          userId: opts.userId,
          gaushalaId: opts.gaushalaId ?? '',
          templeId: opts.templeId ?? '',
        },
      });
      rzpSubId = sub?.id ?? null;
      mandateUrl = sub?.short_url ?? null;
    } else {
      // Fallback: raw REST with an inline plan object (SDK requires plan_id).
      const keyId = process.env.RAZORPAY_KEY_ID || '';
      const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
      const res = await fetch('https://api.razorpay.com/v1/subscriptions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64'),
        },
        body: JSON.stringify({
          plan: { period, interval, item: { name: plan.name, amount: plan.amountInr * 100, currency: 'INR' } },
          total_count: 120,
          quantity: 1,
          customer_notify: 1,
          notes: { reference, planId: plan.id, kind: plan.kind, userId: opts.userId },
        }),
      });
      if (res.ok) {
        const sub = (await res.json()) as { id?: string; short_url?: string };
        rzpSubId = sub.id ?? null;
        mandateUrl = sub.short_url ?? null;
      } else if (!isDemoPayment) {
        const txt = await res.text().catch(() => '');
        throw new Error(`Razorpay subscription create failed (${res.status}): ${txt.slice(0, 160)}`);
      }
    }
  } catch (err) {
    // Demo mode (no live key) or gateway hiccup: keep the intent row pending
    // and surface no mandate URL. Never block the intent capture on the gateway.
    if (!isDemoPayment) throw err;
  }

  await prisma.$executeRawUnsafe(
    `INSERT INTO recurring_subscriptions (id, user_id, plan_id, kind, amount_inr, interval, status, gaushala_id, temple_id, metadata, razorpay_subscription_id, created_at, updated_at)
     VALUES (gen_random_uuid(), $1::uuid, $2, $3, $4, $5, 'pending', $6, $7, $8::jsonb, $9, ${SQL_UTC_NOW}, ${SQL_UTC_NOW})
     ON CONFLICT DO NOTHING`,
    opts.userId,
    plan.id,
    plan.kind,
    plan.amountInr,
    plan.interval,
    opts.gaushalaId ?? null,
    opts.templeId ?? null,
    JSON.stringify({ ...(opts.metadata ?? {}), reference }),
    rzpSubId,
  );
  return {
    planId: plan.id,
    status: 'pending',
    amountInr: plan.amountInr,
    razorpaySubscriptionId: rzpSubId,
    mandateUrl,
  };
}

/**
 * Razorpay subscription webhook lifecycle — the ONLY writer of
 * `recurring_subscriptions.status`.
 *
 * PAY-04 (2026-08-21, P0/money): this function is reached from BOTH webhook
 * endpoints now. It used to hang exclusively off the DEFAULT branch of the
 * PAYMENTS webhook dispatcher while the runbook subscribes `subscription.*` to
 * `/api/v1/subscriptions/webhook`, so in the shipped configuration nothing ever
 * called it: every UPI Autopay mandate a devotee authorised stayed `pending`
 * for its entire life while Razorpay debited them every cycle. See the fan-out
 * in routes/subscriptions.ts and the default branch of
 * payment.service.processWebhookEvent.
 *
 * Three properties this rail must have, because it now runs on a path shared
 * with the marketplace subscription rail:
 *
 *   1. It CREATES ITS OWN TABLE. `recurring_subscriptions` is a lazily-migrated
 *      store — only `createRecurringSubscription` / `listMyRecurring` ever
 *      guaranteed it existed. A mandate event arriving before any recurring
 *      subscription had been created on that database hit a missing relation.
 *   2. It NEVER THROWS. A raw-SQL failure here used to propagate out of the
 *      payment dispatcher and abandon the rest of the event — including the
 *      marketplace subscription that shares the delivery.
 *   3. It reports what it did, so the route can log a mandate that matched no
 *      local row (a mandate opened outside our own create flow).
 *
 * Idempotent: re-delivering the same event rewrites the same status.
 */
export interface RecurringEventResult {
  /** true when the event is one we map AND the write was attempted. */
  handled: boolean;
  /** The status we wrote, when we wrote one. */
  status?: string;
  /** subscription.charged only: true when this delivery added a new charge row. */
  chargeRecorded?: boolean;
  /** Rows matched by razorpay_subscription_id. 0 = not one of ours. */
  updated?: number;
  reason?: string;
}

/**
 * Razorpay subscription event → the status we record for the mandate.
 *
 * EXPORTED because docs/razorpay-live-activation.md must tell the owner to
 * subscribe every one of these in the Razorpay dashboard, and an event that is
 * handled here but missing from that table is indistinguishable from a broken
 * feature (PAY-04/PAY-05 were both exactly that). The runbook guard test
 * asserts the table names every key here, so adding a case below fails CI until
 * the runbook is updated too.
 */
export const RECURRING_SUBSCRIPTION_EVENT_STATUS: Readonly<Record<string, string>> = {
  'subscription.authenticated': 'active', // devotee finished authorising the mandate
  'subscription.activated': 'active',
  'subscription.charged': 'active',
  'subscription.resumed': 'active',
  'subscription.pending': 'pending', // RBI ≥24h pre-debit notification window
  'subscription.halted': 'halted',   // dunning — payment failed, retry window
  'subscription.paused': 'paused',
  'subscription.cancelled': 'cancelled',
  'subscription.completed': 'completed', // total_count exhausted, ended cleanly
  'subscription.expired': 'expired',
};

/**
 * One row per Razorpay payment taken against a mandate. Keyed by the payment id,
 * so a webhook Razorpay retries (or delivers to both endpoints) records the
 * charge once. Before this, `subscription.charged` only flipped a status and the
 * devotee had no record of what had actually been debited.
 */
let chargesEnsured = false;
async function ensureChargesTable(): Promise<void> {
  if (chargesEnsured) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS recurring_charges (
      razorpay_payment_id TEXT PRIMARY KEY,
      razorpay_subscription_id TEXT NOT NULL,
      user_id UUID,
      amount_inr DECIMAL(10,2) NOT NULL,
      charged_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS recurring_charges_sub_idx ON recurring_charges (razorpay_subscription_id)`,
  );
  chargesEnsured = true;
}

export interface RazorpayPaymentEntity {
  id?: string;
  /** Paise, as Razorpay sends it. */
  amount?: number;
}

async function recordCharge(subId: string, payment: RazorpayPaymentEntity | undefined): Promise<boolean> {
  if (!payment?.id || !Number.isFinite(payment.amount) || (payment.amount ?? 0) <= 0) return false;
  await ensureChargesTable();
  const inserted = Number(
    await prisma.$executeRawUnsafe(
      `INSERT INTO recurring_charges (razorpay_payment_id, razorpay_subscription_id, user_id, amount_inr, charged_at)
       SELECT $1, $2, rs.user_id, $3::numeric, ${SQL_UTC_NOW}
         FROM recurring_subscriptions rs WHERE rs.razorpay_subscription_id = $2
       ON CONFLICT (razorpay_payment_id) DO NOTHING`,
      payment.id,
      subId,
      (payment.amount as number) / 100,
    ),
  );
  return inserted > 0;
}

/** Tell the devotee their mandate payment failed. Never throws. */
async function notifyHalted(subId: string): Promise<void> {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ email: string | null; plan_id: string }>>(
      `SELECT u.email, rs.plan_id FROM recurring_subscriptions rs JOIN users u ON u.id = rs.user_id
        WHERE rs.razorpay_subscription_id = $1 LIMIT 1`,
      subId,
    );
    const row = rows?.[0];
    if (!row?.email) return;
    await sendEmail({
      to: row.email,
      subject: 'Darshya: your monthly seva payment did not go through',
      html: '<p>We could not collect your monthly seva payment. Razorpay will retry it. If it keeps failing, please check your UPI or bank mandate, or set it up again at <a href="https://darshya.online/account/subscriptions">your subscriptions</a>.</p>',
    });
  } catch (err) {
    console.error('[recurring.service] halted notice failed', err);
  }
}

export async function handleSubscriptionEvent(
  event: string,
  entity: { id?: string; notes?: Record<string, string> } | undefined,
  payment?: RazorpayPaymentEntity,
): Promise<RecurringEventResult> {
  const subId = entity?.id;
  if (!subId) return { handled: false, reason: 'no subscription id in payload' };
  const status = RECURRING_SUBSCRIPTION_EVENT_STATUS[event];
  if (!status) return { handled: false, reason: `unmapped event ${event}` };
  try {
    await ensureRecurringTable();
    const updated = Number(
      await prisma.$executeRawUnsafe(
        `UPDATE recurring_subscriptions SET status = $1, updated_at = ${SQL_UTC_NOW} WHERE razorpay_subscription_id = $2`,
        status,
        subId,
      ),
    );
    let chargeRecorded = false;
    if (event === 'subscription.charged' && updated > 0) {
      chargeRecorded = await recordCharge(subId, payment).catch((err) => {
        console.error('[recurring.service] charge record failed', JSON.stringify({ subId }), err);
        return false;
      });
    }
    if (event === 'subscription.halted' && updated > 0) await notifyHalted(subId);
    return {
      handled: true,
      status,
      updated: Number.isFinite(updated) ? updated : 0,
      ...(event === 'subscription.charged' ? { chargeRecorded } : {}),
    };
  } catch (err) {
    // Fail soft: the marketplace rail shares this delivery and must still run.
    console.error(
      '[recurring.service][PAY-04] recurring mandate status write failed',
      JSON.stringify({ event, subId, status }),
      err,
    );
    return { handled: false, status, reason: 'recurring store write failed' };
  }
}

/** List a user's recurring subscriptions. */
export async function listMyRecurring(userId: string) {
  try {
    await ensureRecurringTable();
    await ensureChargesTable();
    return await prisma.$queryRawUnsafe(
      `SELECT rs.id, rs.plan_id, rs.kind, rs.amount_inr, rs.interval, rs.status, rs.created_at,
              COALESCE(c.charges, 0)::int AS charges_count,
              COALESCE(c.total, 0) AS total_charged_inr,
              c.last_at AS last_charged_at
         FROM recurring_subscriptions rs
         LEFT JOIN (SELECT razorpay_subscription_id, COUNT(*) AS charges, SUM(amount_inr) AS total, MAX(charged_at) AS last_at
                      FROM recurring_charges GROUP BY razorpay_subscription_id) c
                ON c.razorpay_subscription_id = rs.razorpay_subscription_id
        WHERE rs.user_id = $1::uuid ORDER BY rs.created_at DESC LIMIT 100`,
      userId,
    );
  } catch {
    return []; // table may not exist pre-migration
  }
}
