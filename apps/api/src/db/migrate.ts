import { type Migration, Migrator } from "kysely/migration";
import { getMigrations } from "better-auth/db/migration";
import type { DB } from "./database.ts";
import type { BetterAuthOptions } from "better-auth";
import { logger } from "../log.ts";
import { up as appTables } from "./migrations/0001-app-tables.ts";
import { up as transactionCounterparty } from "./migrations/0002-transaction-counterparty.ts";
import { up as transactionLocation } from "./migrations/0003-transaction-location.ts";
import { up as fixedCostPriceChanges } from "./migrations/0004-fixed-cost-price-changes.ts";
import { up as fixedCostCategoryHue } from "./migrations/0005-fixed-cost-category-hue.ts";
import { up as categoryKinds } from "./migrations/0006-category-kinds.ts";
import { up as categoryStylesRepeat } from "./migrations/0007-category-styles-repeat.ts";
import { up as transactionMainExpense } from "./migrations/0008-transaction-main-expense.ts";
import { up as defaultCategories } from "./migrations/0009-default-categories.ts";
import { up as brandLogoSettings } from "./migrations/0010-brand-logo-settings.ts";
import { up as brandMatches } from "./migrations/0011-brand-matches.ts";

// Append new migrations here. Never edit or reorder applied ones.
const migrations: Record<string, Migration> = {
    "0001-app-tables": { up: appTables },
    "0002-transaction-counterparty": { up: transactionCounterparty },
    "0003-transaction-location": { up: transactionLocation },
    "0004-fixed-cost-price-changes": { up: fixedCostPriceChanges },
    "0005-fixed-cost-category-hue": { up: fixedCostCategoryHue },
    "0006-category-kinds": { up: categoryKinds },
    "0007-category-styles-repeat": { up: categoryStylesRepeat },
    "0008-transaction-main-expense": { up: transactionMainExpense },
    "0009-default-categories": { up: defaultCategories },
    "0010-brand-logo-settings": { up: brandLogoSettings },
    "0011-brand-matches": { up: brandMatches },
};

/**
 * Our migrations known to this version, in order.
 */
export const migrationNames = Object.keys(migrations);

/**
 * Brings the schema up to date: first better-auth's own tables (diffed by
 * better-auth), then our versioned migrations.
 */
export async function migrate(
    db: DB,
    authOptions: BetterAuthOptions,
): Promise<void> {
    const { toBeCreated, toBeAdded, runMigrations } =
        await getMigrations(authOptions);
    if (toBeCreated.length > 0 || toBeAdded.length > 0) {
        logger.info(
            {
                created: toBeCreated.map((t) => t.table),
                altered: toBeAdded.map((t) => t.table),
            },
            "Migrating better-auth tables",
        );
    }
    await runMigrations();

    const migrator = new Migrator({
        db,
        provider: { getMigrations: () => Promise.resolve(migrations) },
    });
    const { error, results = [] } = await migrator.migrateToLatest();
    for (const result of results) {
        if (result.status === "Success") {
            logger.info(
                { migration: result.migrationName },
                "Applied migration",
            );
        } else {
            logger.error(
                { migration: result.migrationName, status: result.status },
                "Migration not applied",
            );
        }
    }
    if (error) {
        throw error instanceof Error
            ? error
            : new Error("Migration failed", { cause: error });
    }
}
