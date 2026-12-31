import { Router } from 'express';
import { getGlobalSettings, redeemClientKey, verifyUserActiveKey } from '../../src/db/auth-repo.ts';
import { checkRateLimit, getClientIp, noStoreMiddleware, requireFirebaseUser, type AuthedRequest } from '../auth.ts';
import { emitSyncEvent } from '../events.ts';

export function createAuthRouter(): Router {
  const router = Router();
  router.use(noStoreMiddleware);

  router.get('/session', requireFirebaseUser, async (req: AuthedRequest, res) => {
    try {
      const user = req.authUser!;
      const dbUser = req.dbUser;
      if (!dbUser) {
        res.status(503).json({ ok: false, error: 'Database belum terkonfigurasi.' });
        return;
      }
      const { settings, syncVersion } = await getGlobalSettings();

      if (user.role === 'admin') {
        res.json({
          ok: true,
          authenticated: true,
          needsKey: false,
          user,
          settings,
          syncVersion,
        });
        return;
      }

      const keyCheck = await verifyUserActiveKey(dbUser);
      if (!keyCheck.ok) {
        res.json({
          ok: true,
          authenticated: true,
          needsKey: true,
          reason: keyCheck.reason,
          user,
          settings,
          syncVersion,
        });
        return;
      }

      res.json({
        ok: true,
        authenticated: true,
        needsKey: false,
        user: {
          ...user,
          plan: keyCheck.key.plan,
          keyMasked: keyCheck.key.keyMasked || keyCheck.key.key,
          keyFingerprint: keyCheck.key.keyFingerprint,
          daysLeft: keyCheck.key.daysLeft,
          expiresAt: keyCheck.key.expiresAt || null,
        },
        settings,
        syncVersion,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memeriksa sesi.' });
    }
  });

  router.post('/redeem-key', requireFirebaseUser, async (req: AuthedRequest, res) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`redeem:${ip}`, 15, 60_000);
    if (!limit.allowed) {
      res.status(429).json({ ok: false, error: `Terlalu banyak percobaan. Coba lagi dalam ${limit.retryAfterSeconds} detik.` });
      return;
    }

    const secretKey = String(req.body?.secretKey ?? req.body?.key ?? '').trim();
    if (!secretKey) {
      res.status(400).json({ ok: false, error: 'Secret Key tidak boleh kosong.' });
      return;
    }

    try {
      if (!req.dbUser) {
        res.status(503).json({ ok: false, error: 'Database belum terkonfigurasi.' });
        return;
      }
      const result = await redeemClientKey(req.dbUser, secretKey);
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      emitSyncEvent({ type: 'admin_updated', scope: 'clients' }, 500);
      res.json({
        ok: true,
        user: {
          ...req.authUser!,
          role: result.user.role === 'admin' ? 'admin' : 'member',
          plan: result.key.plan,
          keyMasked: result.key.keyMasked || result.key.key,
          keyFingerprint: result.key.keyFingerprint,
          daysLeft: result.key.daysLeft,
          expiresAt: result.key.expiresAt || null,
        },
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal memverifikasi Secret Key.' });
    }
  });

  return router;
}
