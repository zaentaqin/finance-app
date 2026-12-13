import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Database = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  queryClient: ReturnType<typeof postgres> | undefined;
  drizzleDb: Database | undefined;
};

function getDb(): Database {
  if (globalForDb.drizzleDb) {
    return globalForDb.drizzleDb;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  const queryClient =
    globalForDb.queryClient ?? postgres(connectionString, { prepare: false });
  const instance = drizzle(queryClient, { schema });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.queryClient = queryClient;
  }
  globalForDb.drizzleDb = instance;

  return instance;
}

export const db = new Proxy({} as Database, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export * from "./schema";
