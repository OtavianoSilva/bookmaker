import { PrismaPg } from "@prisma/adapter-pg";
import path from "node:path";
import dotenv from "dotenv";
import { PrismaClient } from "@/generated/prisma/client";

// The repository keeps the local .env at the workspace root; Prisma CLI already uses this path.
dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL não está definida.");

const adapter = new PrismaPg({ connectionString });
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ adapter, log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"] });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
