import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticateUser } from '../middlewares/auth.js';
import { donorContactMap } from '../lib/donation-contact.js';
import { doneeTaxSchema, maskTaxId, readDoneeTax, taxInfoView, writeDoneeTax } from '../lib/donee-tax.js';
import { describeQualityEditFailure, qualityReasonsForEdit } from '../lib/cause-quality.js';
import { goLive } from '../lib/go-live.js';

const profileUpdateSchema = z.object({
  gaushalaName: z.string().min(1).max(150).optional(),
  address: z.string().max(500).optional(),
  city: z.string().max(100).optional(),
  description: z.string().max(2000).optional(),
});

// cowCreateSchema lives in gaushala-cows.ts (sibling route file).

// Donation.gaushalaId is a stringified user_id (no FK — see schema.prisma:1056-1059
// for the rationale). All aggregates here filter on `gaushalaId = currentUser.id`.

export async function gaushalaPortalRoutes(server: FastifyInstance) {
  // Paginated donations list for /gaushala-portal/donations.
  server.get('/donations', { preHandler: [authenticateUser] }, async (request, reply) => {
    const userId = request.currentUser!.id;
    const roles = request.currentUser!.roles ?? [];
    if (!roles.includes('GAUSHALA_MANAGER')) {
      return reply.code(403).send({ error: 'GAUSHALA_MANAGER role required' });
    }
    const q = request.query as { status?: string; limit?: string };
    const limit = Math.min(Number(q.limit) || 100, 500);
    const statusMap: Record<string, 'created' | 'paid' | 'failed'> = {
      pending: 'created',
      received: 'paid',
      failed: 'failed',
    };
    const mapped = q.status ? statusMap[q.status.toLowerCase()] : undefined;
    const where: any = { gaushalaId: userId, ...(mapped ? { status: mapped } : {}) };
    const donations = await prisma.donation.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { user: { select: { fullName: true, email: true } } },
    });
    // The donor's own name / email / phone from the donation form, not the paying
    // account's. PAN is never returned in full: last four characters only.
    const contacts = await donorContactMap(donations.map((d) => d.id));
    return reply.send({
      donations: donations.map((d) => ({
        id: d.id,
        donor: contacts.get(d.id)?.name ?? d.user?.fullName ?? 'Anonymous',
        email: contacts.get(d.id)?.email ?? d.user?.email ?? null,
        phone: contacts.get(d.id)?.phone ?? null,
        donorPanMasked: maskTaxId(d.donorPan),
        amountInr: Number(d.amountInr),
        status: d.status, // created | paid | failed
        receiptNumber: d.receiptNumber ?? null,
        createdAt: d.createdAt,
        paidAt: d.paidAt,
      })),
    });
  });

  server.get('/dashboard', { preHandler: [authenticateUser] }, async (request, reply) => {
    const userId = request.currentUser!.id;
    const roles = request.currentUser!.roles ?? [];
    if (!roles.includes('GAUSHALA_MANAGER')) {
      return reply.code(403).send({ error: 'GAUSHALA_MANAGER role required' });
    }

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const baseWhere = { gaushalaId: userId, status: 'paid' as const };

    // Latency: the profile read and the five aggregates are all keyed on the user
    // id alone, so they share one round trip instead of two. A user with no
    // profile still gets the empty answer; the aggregates are simply dropped.
    const [profile, [donorRows, totalSum, monthSum, recent, recentCows, registeredCows]] = await Promise.all([
      prisma.gaushalaProfile.findUnique({ where: { userId } }),
      Promise.all([
        prisma.donation.findMany({
          where: baseWhere,
          select: { userId: true },
          distinct: ['userId'],
        }),
        prisma.donation.aggregate({ where: baseWhere, _sum: { amountInr: true } }),
        prisma.donation.aggregate({
          where: { ...baseWhere, paidAt: { gte: monthStart } },
          _sum: { amountInr: true },
        }),
        prisma.donation.findMany({
          where: baseWhere,
          orderBy: { paidAt: 'desc' },
          take: 10,
          include: { user: { select: { fullName: true } } },
        }),
        prisma.cow.findMany({
          where: { gaushalaId: userId },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
        prisma.cow.count({ where: { gaushalaId: userId } }),
      ]),
    ]);
    if (!profile) {
      return reply.send({
        profile: null,
        stats: { totalCows: 0, totalDonors: 0, totalDonationsInr: 0, monthDonationsInr: 0 },
        recentDonations: [],
        recentCows: [],
      });
    }

    const recentContacts = await donorContactMap(recent.map((d) => d.id));

    return reply.send({
      profile,
      stats: {
        // totalCows is the number the manager declared at sign-up; the
        // dashboard tile shows the cows actually registered when there are any.
        totalCows: registeredCows > 0 ? registeredCows : profile.totalCows,
        declaredCows: profile.totalCows,
        registeredCows,
        totalDonors: donorRows.length,
        totalDonationsInr: Number(totalSum._sum.amountInr ?? 0),
        monthDonationsInr: Number(monthSum._sum.amountInr ?? 0),
      },
      recentDonations: recent.map((d) => ({
        id: d.id,
        donor: recentContacts.get(d.id)?.name ?? d.user.fullName ?? 'Anonymous',
        amountInr: Number(d.amountInr),
        paidAt: d.paidAt,
      })),
      recentCows: recentCows.map((c) => ({
        id: c.id,
        tagNumber: c.tagNumber,
        name: c.name,
        breed: c.breed,
        ageYears: c.ageYears,
        healthStatus: c.healthStatus,
      })),
    });
  });

  // Note: GET/POST/PATCH/DELETE /cows live in gaushala-cows.ts (sibling route file).
  // Note: GET/POST/PATCH/DELETE /volunteers live in gaushala-volunteers.ts
  // (registered under the same /gaushala-portal prefix). Keep them there to
  // avoid duplicate route registration at boot.

  // PAN + 80G registration printed on this gaushala's donation receipts.
  server.get('/tax-info', { preHandler: [authenticateUser] }, async (request, reply) => {
    const roles = request.currentUser!.roles ?? [];
    if (!roles.includes('GAUSHALA_MANAGER')) {
      return reply.code(403).send({ error: 'GAUSHALA_MANAGER role required' });
    }
    return taxInfoView(await readDoneeTax('gaushala', request.currentUser!.id));
  });

  server.put('/tax-info', { preHandler: [authenticateUser] }, async (request, reply) => {
    const roles = request.currentUser!.roles ?? [];
    if (!roles.includes('GAUSHALA_MANAGER')) {
      return reply.code(403).send({ error: 'GAUSHALA_MANAGER role required' });
    }
    const parsed = doneeTaxSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid body', details: parsed.error.flatten() });
    }
    if (parsed.data.pan === undefined && parsed.data.regn80g === undefined) {
      return reply.code(400).send({ error: 'Nothing to update' });
    }
    const userId = request.currentUser!.id;
    const profile = await prisma.gaushalaProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) {
      return reply.code(409).send({ code: 'gaushala_profile_required', error: 'Create your gaushala profile first' });
    }
    await writeDoneeTax('gaushala', userId, parsed.data);
    return taxInfoView(await readDoneeTax('gaushala', userId));
  });

  server.patch('/profile', { preHandler: [authenticateUser] }, async (request, reply) => {
    const userId = request.currentUser!.id;
    const roles = request.currentUser!.roles ?? [];
    if (!roles.includes('GAUSHALA_MANAGER')) {
      return reply.code(403).send({ error: 'GAUSHALA_MANAGER role required' });
    }
    const parsed = profileUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid input', details: parsed.error.flatten() });
    }
    const existing = await prisma.gaushalaProfile.findUnique({ where: { userId } });
    if (!existing) {
      // S-08: creating the profile with a placeholder name ('My Gaushala') put
      // a name nobody chose on donor receipts and in the public directory. The
      // manager supplies the real name or the profile is not created.
      if (!parsed.data.gaushalaName?.trim()) {
        return reply.code(400).send({
          code: 'gaushala_name_required',
          error: 'Gaushala name required',
          message: 'Enter your gaushala’s name to create your profile.',
        });
      }
      const profile = await prisma.gaushalaProfile.create({
        data: {
          userId,
          gaushalaName: parsed.data.gaushalaName.trim(),
          address: parsed.data.address,
          city: parsed.data.city,
          description: parsed.data.description,
        },
      });
      return reply.send({ profile: await goLive(userId, 'GAUSHALA_MANAGER', profile, () => prisma.gaushalaProfile.findUnique({ where: { userId } })) });
    }
    // The quality bar is enforced at approval; without this an approved gaushala
    // could edit itself down to junk and stay approved + public.
    const failing = qualityReasonsForEdit('gaushala', existing, parsed.data);
    if (failing) {
      return reply.code(400).send({
        code: 'cause_quality_failed',
        error: 'Profile edit rejected',
        message: describeQualityEditFailure(failing),
        reasons: failing,
      });
    }
    const profile = await prisma.gaushalaProfile.update({
      where: { userId },
      data: parsed.data,
    });
    return reply.send({ profile: await goLive(userId, 'GAUSHALA_MANAGER', profile, () => prisma.gaushalaProfile.findUnique({ where: { userId } })) });
  });
}
