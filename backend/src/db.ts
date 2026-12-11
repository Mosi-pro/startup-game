import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from './generated/prisma/client.js';
import { config } from './config.js';

export function parseDatabaseUrl(url: string) {
  const u = new URL(url);
  if (u.protocol !== 'mysql:' && u.protocol !== 'mariadb:') {
    throw new Error('DATABASE_URL muss mit mysql:// beginnen');
  }
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ''),
  };
}

const adapter = new PrismaMariaDb({
  ...parseDatabaseUrl(config.DATABASE_URL),
  connectionLimit: config.DATABASE_CONNECTION_LIMIT,
  // MySQL 8.4 verwendet caching_sha2_password; ohne TLS muss der Public Key abgerufen werden dürfen.
  allowPublicKeyRetrieval: true,
});

export const prisma = new PrismaClient({ adapter });
export type Db = typeof prisma;
export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

export async function checkDatabase(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
