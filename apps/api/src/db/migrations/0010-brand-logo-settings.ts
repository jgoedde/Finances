import { type Kysely, sql } from "kysely";

/**
 * The switches for brand logos (ADR 0010): one instance-wide row the admin
 * sets, and an opt-in per user. Both are off by default; a user without a
 * row has not opted in.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
    await db.transaction().execute(async (trx) => {
        await sql`
            create table instance_settings
            (
                id                  INTEGER not null primary key check (id = 1),
                brand_logos_enabled INTEGER not null default 0 check (brand_logos_enabled in (0, 1))
            )`.execute(trx);
        await sql`insert into instance_settings (id) values (1)`.execute(trx);
        await sql`
            create table user_settings
            (
                user_id     TEXT    not null primary key references "user" (id) on delete cascade,
                brand_logos INTEGER not null default 0 check (brand_logos in (0, 1))
            )`.execute(trx);
    });
}
