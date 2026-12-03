import type { Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * The bearer token a socket presented in its handshake (`io(url, { auth: {
 * token } })`), falling back to the `Authorization` header.
 */
export function socketBearerToken(socket: Socket): string | null {
  const fromAuth = socket.handshake.auth?.token;
  if (typeof fromAuth === 'string' && fromAuth) return fromAuth;
  const header = socket.handshake.headers.authorization;
  return typeof header === 'string' && header.startsWith('Bearer ')
    ? header.slice('Bearer '.length).trim()
    : null;
}

/**
 * The user id behind a socket's handshake, or null when the token is missing,
 * invalid, expired or signed before a password change. Gateways run this as
 * handshake middleware, so the id is bound before the client's own events fire.
 */
export async function socketUserId(
  socket: Socket,
  auth: AuthService,
  prisma: PrismaService,
  logger?: { warn: (message: string) => void },
): Promise<string | null> {
  const token = socketBearerToken(socket);
  const verified = token ? auth.verify(token) : null;
  if (!verified) return null;
  const user = await prisma.user
    .findUnique({
      where: { id: verified.userId },
      select: { id: true, tokenVersion: true },
    })
    .catch((err: Error) => {
      logger?.warn(`Socket auth lookup failed: ${err.message}`);
      return null;
    });
  if (!user || user.tokenVersion !== verified.version) return null;
  return user.id;
}
