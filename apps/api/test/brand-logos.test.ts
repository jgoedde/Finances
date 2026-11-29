import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BrandLogosStatus, InstanceBrandLogos } from "@finances/shared";
import { fakeBrandProvider } from "./fake-brand-provider.ts";
import { type Client, createTestApp, json } from "./test-app.ts";

const status = (client: Client) =>
    json<BrandLogosStatus>(client("/api/brands/status"));

const instanceSwitch = (client: Client) => client("/api/admin/brand-logos");

const setInstanceSwitch = (client: Client, enabled: boolean) =>
    client("/api/admin/brand-logos", {
        method: "PUT",
        body: JSON.stringify({ enabled }),
    });

const setUserSwitch = (client: Client, enabled: boolean) =>
    client("/api/brands/settings", {
        method: "PUT",
        body: JSON.stringify({ enabled }),
    });

async function setUp({ keys }: { keys: boolean }) {
    const app = await createTestApp({
        brandProvider: keys ? fakeBrandProvider() : undefined,
    });
    const admin = (await app.signUp("admin", "admin")).client;
    const alice = (await app.signUp("alice")).client;
    return { app, admin, alice };
}

describe("brand logos availability", () => {
    it("is unavailable and off without the logo.dev keys", async () => {
        const { alice } = await setUp({ keys: false });

        expect(await status(alice)).toEqual({
            available: false,
            instanceEnabled: false,
            userEnabled: false,
            backfillRunning: false,
        });
    });

    it("refuses to enable the instance without the keys", async () => {
        const { admin } = await setUp({ keys: false });

        const response = await setInstanceSwitch(admin, true);

        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({
            error: "brand_logos_unavailable",
        });
        expect(await json<InstanceBrandLogos>(instanceSwitch(admin))).toEqual({
            available: false,
            enabled: false,
        });
    });

    it("lets an admin switch the instance on and off once the keys are set", async () => {
        const { admin, alice } = await setUp({ keys: true });
        expect(await json<InstanceBrandLogos>(instanceSwitch(admin))).toEqual({
            available: true,
            enabled: false,
        });
        expect(await status(alice)).toMatchObject({
            available: true,
            instanceEnabled: false,
        });

        const enabled = await setInstanceSwitch(admin, true);
        expect(await enabled.json()).toEqual({
            available: true,
            enabled: true,
        });
        expect(await status(alice)).toMatchObject({ instanceEnabled: true });

        await setInstanceSwitch(admin, false);
        expect(await status(alice)).toMatchObject({ instanceEnabled: false });
    });

    it("refuses the instance switch to non-admins", async () => {
        const { alice } = await setUp({ keys: true });

        expect((await instanceSwitch(alice)).status).toBe(403);
        expect((await setInstanceSwitch(alice, true)).status).toBe(403);
        expect(await status(alice)).toMatchObject({ instanceEnabled: false });
    });

    it("lets a user opt in and out once the instance is on, without affecting others", async () => {
        const { app, admin, alice } = await setUp({ keys: true });
        const bob = (await app.signUp("bob")).client;
        await setInstanceSwitch(admin, true);

        const optedIn = await setUserSwitch(alice, true);
        expect(await optedIn.json()).toMatchObject({
            available: true,
            instanceEnabled: true,
            userEnabled: true,
        });
        expect(await status(alice)).toMatchObject({ userEnabled: true });
        expect(await status(bob)).toMatchObject({ userEnabled: false });

        await setUserSwitch(alice, false);
        expect(await status(alice)).toMatchObject({ userEnabled: false });
    });

    it("refuses to opt in while the instance is off", async () => {
        const { alice } = await setUp({ keys: true });

        const response = await setUserSwitch(alice, true);

        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({
            error: "brand_logos_disabled",
        });
        expect(await status(alice)).toMatchObject({ userEnabled: false });
    });

    it("keeps the user's opt-in while the instance is switched off", async () => {
        const { admin, alice } = await setUp({ keys: true });
        await setInstanceSwitch(admin, true);
        await setUserSwitch(alice, true);

        await setInstanceSwitch(admin, false);
        expect(await status(alice)).toEqual({
            available: true,
            instanceEnabled: false,
            userEnabled: true,
            backfillRunning: false,
        });

        // Opting out always works.
        expect((await setUserSwitch(alice, false)).status).toBe(200);
        expect(await status(alice)).toMatchObject({ userEnabled: false });
    });

    it("turns off for everyone when the operator removes the keys", async () => {
        const dir = await mkdtemp(join(tmpdir(), "finances-test-"));
        try {
            const filename = join(dir, "finances.db");
            const before = await createTestApp({
                filename,
                brandProvider: fakeBrandProvider(),
            });
            const admin = (await before.signUp("admin", "admin")).client;
            const alice = (await before.signUp("alice")).client;
            await setInstanceSwitch(admin, true);
            await setUserSwitch(alice, true);
            await before.db.destroy();

            const after = await createTestApp({ filename });

            expect(await status(await after.login("alice"))).toEqual({
                available: false,
                instanceEnabled: false,
                userEnabled: true,
                backfillRunning: false,
            });
            expect(
                await json<InstanceBrandLogos>(
                    instanceSwitch(await after.login("admin")),
                ),
            ).toEqual({ available: false, enabled: true });
            await after.db.destroy();
        } finally {
            await rm(dir, { recursive: true, force: true });
        }
    });

    it("requires a session for the status and the user switch", async () => {
        const { app } = await setUp({ keys: true });

        expect((await app.request("/api/brands/status")).status).toBe(401);
        expect(
            (
                await app.request("/api/brands/settings", {
                    method: "PUT",
                    body: JSON.stringify({ enabled: true }),
                })
            ).status,
        ).toBe(401);
    });
});
