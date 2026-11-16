// common/dbHelpers.ts
import { db } from '../../db';
import { and, eq } from 'drizzle-orm';
import type { InferSelectModel, SQL } from 'drizzle-orm';
import type { SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';

export async function withDbLogging<T>(
  operationLabel: string,
  fn: () => Promise<T>,
  successMessage?: string,
): Promise<T> {
  try {
    const result = await fn();
    if (successMessage) {
      console.log(`[DB] ${successMessage}`);
    }
    return result;
  } catch (error) {
    console.error(`[DB_ERROR] ${operationLabel}:`, error);
    throw error;
  }
}

export function findEntityById<TTable extends SQLiteTable, TValue>(
  table: TTable,
  idColumn: SQLiteColumn,
  idValue: TValue,
  logLabel: string,
): Promise<InferSelectModel<TTable> | null> {
  return withDbLogging(`Failed to fetch ${logLabel} ${idValue}`, async () => {
    const [item] = await db
      .select()
      .from(table as SQLiteTable)
      .where(eq(idColumn, idValue))
      .limit(1);
    return (item as InferSelectModel<TTable>) ?? null;
  });
}

export function deleteEntityById<TTable extends SQLiteTable, TValue>(
  table: TTable,
  idColumn: SQLiteColumn,
  idValue: TValue,
  logLabel: string,
  extraCondition?: SQL,
): Promise<boolean> {
  return withDbLogging(`Failed to delete ${logLabel} ${idValue}`, async () => {
    const condition = extraCondition
      ? and(eq(idColumn, idValue), extraCondition)
      : eq(idColumn, idValue);

    const deleted = await db
      .delete(table)
      .where(condition)
      .returning({ id: idColumn });

    const isDeleted = deleted.length > 0;
    if (isDeleted) {
      console.log(`[DB] Deleted ${logLabel} with ID: ${idValue}`);
    }
    return isDeleted;
  });
}

export function deleteAllEntities<TTable extends SQLiteTable>(
  table: TTable,
  logLabel: string,
  condition?: SQL,
): Promise<boolean> {
  return withDbLogging(
    `Failed to clear ${logLabel}`,
    async () => {
      await db.delete(table).where(condition);
      return true;
    },
    `All ${logLabel} cleared from database`,
  );
}

export function createCrudHelpers<TTable extends SQLiteTable, TId>(
  table: TTable,
  idColumn: SQLiteColumn,
  entityName: string,
) {
  return {
    findById: (id: TId) => findEntityById(table, idColumn, id, entityName),
    deleteById: (id: TId, extra?: SQL) =>
      deleteEntityById(table, idColumn, id, entityName, extra),
    deleteAll: (condition?: SQL) =>
      deleteAllEntities(table, `${entityName}s`, condition),
  };
}
