import { type Kysely, sql } from "kysely";

/**
 * A user's brand per counterparty (ADR 0010): the brand's domain and name,
 * or both `null` for "no brand". User data, never shared between users.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
    await sql`
        create table brand_matches
        (
            user_id          TEXT not null references "user" (id) on delete cascade,
            counterparty_key TEXT not null,
            brand_domain     TEXT,
            brand_name       TEXT,
            primary key (user_id, counterparty_key),
            check ((brand_domain is null) = (brand_name is null))
        )`.execute(db);
}
