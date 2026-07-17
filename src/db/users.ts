import { prisma } from './prisma.ts';

export async function getOrCreateUser(uid: string, email: string, name?: string) {
  try {
    return await prisma.user.upsert({
      where: { uid },
      update: { email, name: name || null },
      create: { uid, email, name: name || null },
    });
  } catch (error) {
    console.error("Failed to insert or update user in PostgreSQL:", error);
    throw new Error("User database synchronization failed.", { cause: error });
  }
}
