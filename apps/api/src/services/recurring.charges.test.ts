import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prismaMock } from '../lib/__mocks__/prisma.js';

vi.mock('../lib/prisma.js', () => ({ prisma: prismaMock }));
const { sendEmail } = vi.hoisted(() => ({ sendEmail: vi.fn(async () => ({ ok: true })) }));
vi.mock('../lib/email.js', () => ({ sendEmail }));

import { handleSubscriptionEvent } from './recurring.service.js';

/** Calls to $executeRawUnsafe whose SQL mentions `needle`. */
const execCalls = (needle: string) =>
  prismaMock.$executeRawUnsafe.mock.calls.filter((c) => String(c[0]).includes(needle));

describe('recurring mandate: every charge is recorded once', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.$executeRawUnsafe.mockResolvedValue(1);
  });

  it('records a charge keyed by the Razorpay payment id, in rupees', async () => {
    const r = await handleSubscriptionEvent('subscription.charged', { id: 'sub_1' }, { id: 'pay_1', amount: 50100 });
    expect(r).toMatchObject({ handled: true, status: 'active', chargeRecorded: true });
    const [insert] = execCalls('INSERT INTO recurring_charges');
    expect(insert![0]).toContain('ON CONFLICT (razorpay_payment_id) DO NOTHING');
    expect(insert!.slice(1)).toEqual(['pay_1', 'sub_1', 501]);
  });

  it('a redelivered webhook adds nothing (insert reports 0 rows)', async () => {
    prismaMock.$executeRawUnsafe.mockImplementation(async (sql: string) =>
      String(sql).includes('INSERT INTO recurring_charges') ? 0 : 1,
    );
    const r = await handleSubscriptionEvent('subscription.charged', { id: 'sub_1' }, { id: 'pay_1', amount: 50100 });
    expect(r.chargeRecorded).toBe(false);
    expect(r.status).toBe('active');
  });

  it('records nothing when the payload carries no payment or no local mandate', async () => {
    const noPay = await handleSubscriptionEvent('subscription.charged', { id: 'sub_1' }, undefined);
    expect(noPay.chargeRecorded).toBe(false);
    prismaMock.$executeRawUnsafe.mockImplementation(async (sql: string) =>
      String(sql).startsWith('UPDATE') ? 0 : 1,
    );
    prismaMock.$executeRawUnsafe.mockClear();
    const foreign = await handleSubscriptionEvent('subscription.charged', { id: 'sub_x' }, { id: 'pay_2', amount: 100 });
    expect(foreign.updated).toBe(0);
    expect(execCalls('INSERT INTO recurring_charges')).toHaveLength(0);
  });

  it('a charge failure never throws or blocks the status write', async () => {
    prismaMock.$executeRawUnsafe.mockImplementation(async (sql: string) => {
      if (String(sql).includes('INSERT INTO recurring_charges')) throw new Error('db down');
      return 1;
    });
    const r = await handleSubscriptionEvent('subscription.charged', { id: 'sub_1' }, { id: 'pay_1', amount: 100 });
    expect(r).toMatchObject({ handled: true, status: 'active', chargeRecorded: false });
  });

  it('a halted mandate emails the devotee; a pending notice does not', async () => {
    prismaMock.$queryRawUnsafe.mockResolvedValue([{ email: 'd@example.com', plan_id: 'gau_seva_monthly' }]);
    await handleSubscriptionEvent('subscription.halted', { id: 'sub_1' });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect((sendEmail.mock.calls[0] as any)[0].to).toBe('d@example.com');
    sendEmail.mockClear();
    await handleSubscriptionEvent('subscription.pending', { id: 'sub_1' });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('a charge after a halt brings the mandate back to active', async () => {
    const r = await handleSubscriptionEvent('subscription.charged', { id: 'sub_1' }, { id: 'pay_9', amount: 100 });
    expect(r.status).toBe('active');
  });
});
