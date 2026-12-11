/**
 * Legt einen Administrator an oder befördert einen bestehenden Benutzer.
 * Aufruf:  npm run admin:create -w backend -- <email> <benutzername> [passwort]
 * Ohne Passwort wird ein sicheres Zufallspasswort erzeugt und einmalig ausgegeben.
 */
import crypto from 'node:crypto';
import { registerSchema } from '@startup-sim/shared';
import { prisma } from '../src/db.js';
import { hashPassword } from '../src/modules/auth/auth.service.js';

async function main() {
  const [email, username, passwordArg] = process.argv.slice(2);
  if (!email || !username) {
    console.error('Aufruf: createAdmin <email> <benutzername> [passwort]');
    process.exit(2);
  }
  const existing = await prisma.user.findFirst({ where: { OR: [{ email: email.toLowerCase() }, { username }] } });
  if (existing) {
    await prisma.user.update({ where: { id: existing.id }, data: { role: 'ADMIN', status: 'ACTIVE' } });
    console.log(`✔ Benutzer ${existing.username} ist jetzt Administrator.`);
    return;
  }
  const password = passwordArg ?? crypto.randomBytes(12).toString('base64url') + '7a';
  const input = registerSchema.parse({ email, username, password });
  await prisma.user.create({
    data: { email: input.email, username: input.username, displayName: input.username, passwordHash: await hashPassword(input.password), role: 'ADMIN' },
  });
  console.log(`✔ Administrator ${input.username} angelegt.`);
  if (!passwordArg) console.log(`  Einmaliges Passwort: ${password}  (bitte nach dem ersten Login ändern)`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
