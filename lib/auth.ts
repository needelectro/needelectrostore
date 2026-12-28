// NEED ELECTRO ERP — Production Enterprise Authentication & RBAC Engine
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { withPgClient } from './pgDirect';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  username: string | null;
  role: string;
  roleId: string | null;
  branchId: string;
  primaryBranchId: string | null;
  allowedBranchIds: string[];
  status: string;
  phone: string | null;
  permissions: string[];
  token: string;
}

/**
 * Hash password using PBKDF2-HMAC-SHA256 with 100,000 iterations
 */
export function hashPassword(password: string, saltHex: string | null = null): string {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256');
  return `pbkdf2:sha256:100000:${salt.toString('hex')}:${hash.toString('hex')}`;
}

/**
 * Verify password against stored hash using constant-time comparison
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;

  if (storedHash.startsWith('pbkdf2:sha256:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 5) return false;
    const iterations = parseInt(parts[2], 10);
    const salt = Buffer.from(parts[3], 'hex');
    const expectedHash = Buffer.from(parts[4], 'hex');
    const actualHash = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256');
    return crypto.timingSafeEqual(expectedHash, actualHash);
  }

  return false;
}

/**
 * Generate cryptographically secure token
 */
export function generateSecureToken(): string {
  return 'nec_' + crypto.randomBytes(32).toString('hex');
}

/**
 * Extract token from Next.js request headers or cookies
 */
export function extractToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }
  const xToken = req.headers.get('x-session-token');
  if (xToken) return xToken.trim();

  const cookieToken = req.cookies.get('nec_session')?.value;
  if (cookieToken) return cookieToken;

  return null;
}

/**
 * Authenticate incoming request using lightweight direct PostgreSQL query
 * (avoids Prisma WASM initialization CPU cost on Cloudflare Workers Free).
 */
export async function authenticateRequest(req: NextRequest): Promise<AuthenticatedUser | null> {
  const token = extractToken(req);
  if (!token) return null;

  try {
    return await withPgClient(async (client) => {
      const res = await client.query(
        `
        SELECT
          s.id AS session_id,
          s.token AS session_token,
          s.expires_at AS session_expires_at,
          u.id AS user_id,
          u.name AS user_name,
          u.email AS user_email,
          u.username AS user_username,
          u.role AS user_role,
          u.role_id AS user_role_id,
          u.branch_id AS user_branch_id,
          u.primary_branch_id AS user_primary_branch_id,
          u.allowed_branch_ids AS user_allowed_branch_ids,
          u.status AS user_status,
          u.active AS user_active,
          u.phone AS user_phone,
          COALESCE(r_id.id, r_code.id) AS resolved_role_id,
          COALESCE(r_id.permissions, r_code.permissions) AS role_permissions
        FROM sessions s
        INNER JOIN users u ON u.id = s.user_id
        LEFT JOIN roles r_id ON r_id.id = u.role_id
        LEFT JOIN roles r_code ON u.role_id IS NULL AND r_code.code = u.role
        WHERE s.token = $1 AND s.is_revoked = false
        LIMIT 1
        `,
        [token]
      );

      const row = res.rows[0];
      if (!row) return null;

      // Check expiration
      const expiresAt = new Date(row.session_expires_at);
      if (expiresAt.getTime() < Date.now()) {
        await client.query(`UPDATE sessions SET is_revoked = true WHERE id = $1`, [row.session_id]);
        return null;
      }

      // Check user account status
      if (row.user_status !== 'ACTIVE' || !row.user_active) {
        return null;
      }

      // Parse role permissions
      let permissions: string[] = [];
      if (Array.isArray(row.role_permissions)) {
        permissions = row.role_permissions as string[];
      } else if (typeof row.role_permissions === 'string') {
        try {
          const parsed = JSON.parse(row.role_permissions);
          if (Array.isArray(parsed)) permissions = parsed;
        } catch {}
      }

      // Parse allowed branches
      let allowedBranches: string[] = row.user_branch_id ? [row.user_branch_id] : [];
      if (Array.isArray(row.user_allowed_branch_ids)) {
        allowedBranches = row.user_allowed_branch_ids as string[];
      }

      return {
        id: row.user_id,
        name: row.user_name,
        email: row.user_email,
        username: row.user_username,
        role: row.user_role,
        roleId: row.user_role_id || row.resolved_role_id || null,
        branchId: row.user_branch_id || '',
        primaryBranchId: row.user_primary_branch_id || row.user_branch_id || '',
        allowedBranchIds: allowedBranches,
        status: row.user_status,
        phone: row.user_phone,
        permissions,
        token: row.session_token,
      };
    });
  } catch (error) {
    console.error('Error authenticating request:', error);
    return null;
  }
}

/**
 * Enforce authentication
 */
export async function requireAuth(req: NextRequest): Promise<AuthenticatedUser | NextResponse> {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json(
      { success: false, error: 'Authentication required. Please sign in.' },
      { status: 401 }
    );
  }
  return user;
}

/**
 * Enforce Super Admin role
 */
export async function requireSuperAdmin(req: NextRequest): Promise<AuthenticatedUser | NextResponse> {
  const userOrResponse = await requireAuth(req);
  if (userOrResponse instanceof NextResponse) return userOrResponse;

  if (userOrResponse.role !== 'SUPER_ADMIN') {
    return NextResponse.json(
      { success: false, error: 'Access denied. Super Admin privileges required.' },
      { status: 403 }
    );
  }
  return userOrResponse;
}

/**
 * Check if user has permission or is Super Admin
 * Seamlessly supports both dot (sales.create) and colon (sales:create) syntax, as well as module wildcards
 */
export function hasPermission(user: AuthenticatedUser, moduleOrPermission: string, action?: string): boolean {
  if (user.role === 'SUPER_ADMIN') return true;
  
  // Extract permissions defensively (supports user.permissions or user.roleDefinition.permissions)
  let userPerms: string[] = [];
  if (Array.isArray(user.permissions)) {
    userPerms = user.permissions;
  } else if ((user as any).roleDefinition?.permissions) {
    const raw = (user as any).roleDefinition.permissions;
    if (Array.isArray(raw)) userPerms = raw;
    else if (typeof raw === 'string') {
      try { userPerms = JSON.parse(raw); } catch { userPerms = []; }
    }
  }

  if (userPerms.includes('*')) return true;

  let mod = moduleOrPermission;
  let act = action;

  // If single argument given like "sales.create" or "sales:view", parse into module and action
  if (!act && (mod.includes('.') || mod.includes(':'))) {
    const sep = mod.includes('.') ? '.' : ':';
    const parts = mod.split(sep);
    mod = parts[0];
    act = parts.slice(1).join(sep);
  }

  const modLower = mod.toLowerCase().trim();
  const actLower = act ? act.toLowerCase().trim() : '';

  if (!actLower) {
    return userPerms.some((p) => {
      const pLower = p.toLowerCase();
      return (
        pLower === modLower ||
        pLower.startsWith(`${modLower}.`) ||
        pLower.startsWith(`${modLower}:`) ||
        pLower === `${modLower}.*` ||
        pLower === `${modLower}:*`
      );
    });
  }

  const dotFormat = `${modLower}.${actLower}`;
  const colonFormat = `${modLower}:${actLower}`;
  const dotWildcard = `${modLower}.*`;
  const colonWildcard = `${modLower}:*`;

  return userPerms.some((p) => {
    const pLower = p.toLowerCase();
    return (
      pLower === dotFormat ||
      pLower === colonFormat ||
      pLower === dotWildcard ||
      pLower === colonWildcard ||
      pLower === '*'
    );
  });
}

