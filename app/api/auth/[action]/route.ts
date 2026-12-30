// NEED ELECTRO ERP — Authentication Action Route Handler
// Uses lightweight direct PostgreSQL (withPgClient) + native Web Crypto PBKDF2
// to stay well under Cloudflare Workers Free 10ms CPU limit (prevents Error 1102).
import { NextRequest, NextResponse } from 'next/server';
import {
  hashPasswordAsync,
  verifyPasswordAsync,
  generateSecureToken,
  authenticateRequest,
} from '@/lib/auth';
import { withPgClient } from '@/lib/pgDirect';
import { loginSchema, changePasswordSchema } from '@/lib/validations';

function parseStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw as string[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return [];
}

async function getSetupStatusFast() {
  return withPgClient(async (client) => {
    const [setupRes, countRes] = await Promise.all([
      client.query(`SELECT initial_setup_completed FROM setup_status WHERE id = 'main' LIMIT 1`),
      client.query(`SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'SUPER_ADMIN'`),
    ]);
    const userCount = countRes.rows[0]?.cnt ?? 0;
    const setupRow = setupRes.rows[0];
    return {
      initialSetupCompleted: setupRow ? Boolean(setupRow.initial_setup_completed) : userCount > 0,
      isSuperAdminConfigured: userCount > 0,
    };
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: { action: string } }
) {
  const action = params.action;

  try {
    // 1. SETUP STATUS
    if (action === 'setup-status') {
      const data = await getSetupStatusFast();
      return NextResponse.json({ success: true, data });
    }

    // 2. INITIAL SETUP (Super Admin Creation — rare one-time flow)
    if (action === 'initial-setup') {
      const { prisma } = await import('@/lib/prisma');
      const existingSuperAdmin = await prisma.user.findFirst({
        where: { role: 'SUPER_ADMIN' },
      });

      if (existingSuperAdmin) {
        return NextResponse.json(
          { success: false, error: 'Initial setup has already been completed.' },
          { status: 400 }
        );
      }

      const body = await req.json();
      const { name, email, phone, password, companyName } = body;

      if (!name || !email || !password) {
        return NextResponse.json(
          { success: false, error: 'Name, email, and password are required.' },
          { status: 400 }
        );
      }

      const branch = await prisma.branch.upsert({
        where: { code: 'DHK-MAIN' },
        update: {},
        create: {
          id: 'branch-main-1',
          name: 'NEED ELECTRO Main Showroom',
          code: 'DHK-MAIN',
          address: 'Central Road, Moulvibazar',
          phone: phone || '+880 1733-983752',
          email,
          isWarehouse: false,
          active: true,
        },
      });

      const role = await prisma.role.upsert({
        where: { code: 'SUPER_ADMIN' },
        update: {},
        create: {
          id: 'role-superadmin',
          name: 'Super Administrator',
          code: 'SUPER_ADMIN',
          description: 'Full unconstrained system authority',
          isSystem: true,
          permissions: ['*'],
          isActive: true,
        },
      });

      const hashedPassword = await hashPasswordAsync(password);
      await prisma.user.create({
        data: {
          id: 'user-superadmin-1',
          name,
          email,
          username: 'superadmin',
          role: 'SUPER_ADMIN',
          roleId: role.id,
          branchId: branch.id,
          primaryBranchId: branch.id,
          allowedBranchIds: [branch.id],
          phone,
          passwordHash: hashedPassword,
          status: 'ACTIVE',
        },
      });

      if (companyName) {
        await prisma.systemSettings.upsert({
          where: { id: 'main' },
          update: { companyName },
          create: { id: 'main', companyName },
        });
      }

      await prisma.setupStatus.upsert({
        where: { id: 'main' },
        update: { initialSetupCompleted: true, setupDate: new Date(), initializedBy: email },
        create: { id: 'main', initialSetupCompleted: true, setupDate: new Date(), initializedBy: email },
      });

      return NextResponse.json({
        success: true,
        message: 'Super Admin successfully initialized.',
      });
    }

    // 3. LOGIN (Direct PG + Web Crypto PBKDF2 — <2ms CPU on Cloudflare Workers Free)
    if (action === 'login') {
      const body = await req.json();
      const parsed = loginSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.errors[0].message },
          { status: 400 }
        );
      }

      const { email, password, rememberMe, branchId } = parsed.data;
      const ip = req.headers.get('x-forwarded-for') || '127.0.0.1';
      const userAgent = req.headers.get('user-agent') || 'Browser';
      const emailLower = email.toLowerCase();

      const loginResult = await withPgClient(async (client) => {
        const userRes = await client.query(
          `
          SELECT
            u.id,
            u.name,
            u.email,
            u.username,
            u.role,
            u.role_id,
            u.branch_id,
            u.primary_branch_id,
            u.allowed_branch_ids,
            u.phone,
            u.password_hash,
            u.active,
            u.status,
            u.must_change_password,
            u.failed_login_attempts,
            COALESCE(r_id.permissions, r_code.permissions) AS role_permissions
          FROM users u
          LEFT JOIN roles r_id ON r_id.id = u.role_id
          LEFT JOIN roles r_code ON u.role_id IS NULL AND r_code.code = u.role
          WHERE LOWER(u.email) = $1 OR u.username = $2
          LIMIT 1
          `,
          [emailLower, email]
        );

        const user = userRes.rows[0];
        if (!user) {
          await client.query(
            `INSERT INTO login_history (id, email, status, ip_address, user_agent, details)
             VALUES ($1, $2, 'FAILED', $3, $4, 'Invalid email or user not found')`,
            ['log-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), email, ip, userAgent]
          ).catch(() => {});
          return { ok: false as const, status: 401, error: 'Invalid email or password.' };
        }

        // Verify password using native Web Crypto PBKDF2 (off JS CPU timer)
        const isValid = await verifyPasswordAsync(password, user.password_hash);
        if (!isValid) {
          const failedAttempts = (Number(user.failed_login_attempts) || 0) + 1;
          await Promise.all([
            client.query(
              `UPDATE users SET failed_login_attempts = $1, locked_until = NULL WHERE id = $2`,
              [failedAttempts, user.id]
            ),
            client.query(
              `INSERT INTO login_history (id, user_id, email, status, ip_address, user_agent, details)
               VALUES ($1, $2, $3, 'FAILED', $4, $5, $6)`,
              [
                'log-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                user.id,
                email,
                ip,
                userAgent,
                `Failed attempt ${failedAttempts}`,
              ]
            ),
          ]).catch(() => {});
          return { ok: false as const, status: 401, error: 'Invalid email or password.' };
        }

        if (user.status !== 'ACTIVE' || !user.active) {
          return {
            ok: false as const,
            status: 403,
            error: `Account is ${String(user.status || 'INACTIVE').toLowerCase()}. Please contact Super Admin.`,
          };
        }

        const token = generateSecureToken();
        const durationDays = rememberMe ? 30 : 1;
        const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);
        const now = new Date();
        const sessId = 'sess-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
        const logId = 'log-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);

        await Promise.all([
          client.query(
            `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = $1 WHERE id = $2`,
            [now, user.id]
          ),
          client.query(
            `INSERT INTO sessions (id, token, user_id, expires_at, ip_address, user_agent, is_revoked)
             VALUES ($1, $2, $3, $4, $5, $6, false)`,
            [sessId, token, user.id, expiresAt, ip, userAgent]
          ),
          client.query(
            `INSERT INTO login_history (id, user_id, email, status, ip_address, user_agent, details)
             VALUES ($1, $2, $3, 'SUCCESS', $4, $5, $6)`,
            [logId, user.id, user.email, ip, userAgent, `Authenticated via ${user.role}`]
          ).catch(() => {}),
        ]);

        const allowedBranchIds = parseStringArray(user.allowed_branch_ids);
        let activeBranchId = branchId || user.branch_id;
        if (branchId && allowedBranchIds.length > 0) {
          if (!allowedBranchIds.includes(branchId) && user.role !== 'SUPER_ADMIN') {
            activeBranchId = user.branch_id;
          }
        }

        return {
          ok: true as const,
          token,
          durationDays,
          responseUser: {
            id: user.id,
            name: user.name,
            email: user.email,
            username: user.username,
            role: user.role,
            roleId: user.role_id,
            branchId: activeBranchId,
            primaryBranchId: user.primary_branch_id || user.branch_id,
            allowedBranchIds: allowedBranchIds.length > 0 ? allowedBranchIds : [user.branch_id].filter(Boolean),
            phone: user.phone,
            status: user.status,
            mustChangePassword: Boolean(user.must_change_password),
            permissions: parseStringArray(user.role_permissions),
          },
        };
      });

      if (!loginResult.ok) {
        return NextResponse.json(
          { success: false, error: loginResult.error },
          { status: loginResult.status }
        );
      }

      const res = NextResponse.json({
        success: true,
        token: loginResult.token,
        user: loginResult.responseUser,
      });

      res.cookies.set('nec_session', loginResult.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: loginResult.durationDays * 24 * 60 * 60,
      });

      return res;
    }

    // 4. LOGOUT
    if (action === 'logout') {
      const user = await authenticateRequest(req);
      if (user && user.token) {
        await withPgClient((client) =>
          client.query(`UPDATE sessions SET is_revoked = true WHERE token = $1`, [user.token])
        ).catch(() => {});
      }

      const res = NextResponse.json({ success: true, message: 'Signed out successfully.' });
      res.cookies.delete('nec_session');
      return res;
    }

    // 5. SESSION VERIFICATION
    if (action === 'session') {
      const user = await authenticateRequest(req);
      if (!user) {
        return NextResponse.json({ success: false, authenticated: false }, { status: 401 });
      }

      return NextResponse.json({
        success: true,
        authenticated: true,
        user,
      });
    }

    // 6. UNLOCK SCREEN
    if (action === 'unlock') {
      const user = await authenticateRequest(req);
      if (!user) {
        return NextResponse.json({ success: false, error: 'Session expired' }, { status: 401 });
      }

      const body = await req.json();
      const { password } = body;
      if (!password) {
        return NextResponse.json({ success: false, error: 'Password required' }, { status: 400 });
      }

      const storedHash = await withPgClient(async (client) => {
        const res = await client.query(`SELECT password_hash FROM users WHERE id = $1 LIMIT 1`, [user.id]);
        return res.rows[0]?.password_hash as string | undefined;
      });

      if (!storedHash || !(await verifyPasswordAsync(password, storedHash))) {
        return NextResponse.json({ success: false, error: 'Incorrect password' }, { status: 401 });
      }

      return NextResponse.json({ success: true, message: 'Session unlocked' });
    }

    // 7. CHANGE PASSWORD
    if (action === 'change-password') {
      const user = await authenticateRequest(req);
      if (!user) {
        return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
      }

      const body = await req.json();
      const parsed = changePasswordSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ success: false, error: parsed.error.errors[0].message }, { status: 400 });
      }

      const { oldPassword, newPassword } = parsed.data;
      const storedHash = await withPgClient(async (client) => {
        const res = await client.query(`SELECT password_hash FROM users WHERE id = $1 LIMIT 1`, [user.id]);
        return res.rows[0]?.password_hash as string | undefined;
      });

      if (!storedHash || !(await verifyPasswordAsync(oldPassword, storedHash))) {
        return NextResponse.json({ success: false, error: 'Current password is incorrect' }, { status: 400 });
      }

      const newHash = await hashPasswordAsync(newPassword);
      await withPgClient(async (client) => {
        await client.query(
          `UPDATE users SET password_hash = $1, must_change_password = false WHERE id = $2`,
          [newHash, user.id]
        );
        await client.query(
          `INSERT INTO audit_logs (id, user_id, user_name, action, module, record_id, details)
           VALUES ($1, $2, $3, 'PASSWORD_CHANGE', 'AUTH', $4, 'User successfully changed password')`,
          ['audit-' + Date.now(), user.id, user.name, user.id]
        ).catch(() => {});
      });

      return NextResponse.json({ success: true, message: 'Password changed successfully' });
    }

    return NextResponse.json({ success: false, error: 'Unknown auth action' }, { status: 404 });
  } catch (err: any) {
    console.error(`Auth [${action}] error:`, err);
    return NextResponse.json({ success: false, error: err.message || 'Internal server error' }, { status: 500 });
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: { action: string } }
) {
  const action = params.action;

  if (action === 'setup-status') {
    const data = await getSetupStatusFast();
    return NextResponse.json({ success: true, data });
  }

  if (action === 'session') {
    const user = await authenticateRequest(req);
    if (!user) {
      return NextResponse.json({ success: false, authenticated: false }, { status: 401 });
    }
    return NextResponse.json({
      success: true,
      authenticated: true,
      user,
    });
  }

  return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
}
