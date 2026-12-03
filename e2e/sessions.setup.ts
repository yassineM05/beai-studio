import { setTimeout as sleep } from "node:timers/promises";
import { expect, test as setup } from "@playwright/test";
import { E2E_PASSWORD, E2E_URL } from "./env.ts";
import { ACCOUNTS, sessionFile, type Account } from "./fixtures.ts";

// One session per demo account, opened through the API and reused by the
// specs (the sign-in form itself is covered by auth.spec.ts). Sign-in is rate
// limited, as in production (3 attempts per 10 s from one address): wait when
// the server says so.

for (const account of Object.keys(ACCOUNTS) as Account[]) {
  setup(`session : ${ACCOUNTS[account]}`, async ({ request }) => {
    for (let attempt = 0; ; attempt++) {
      const response = await request.post("/api/auth/sign-in/email", {
        data: { email: ACCOUNTS[account], password: E2E_PASSWORD },
        headers: { origin: E2E_URL },
      });
      if (response.status() === 429 && attempt < 3) {
        await sleep((Number(response.headers()["x-retry-after"] ?? 10) + 0.5) * 1000);
        continue;
      }
      expect(response.status(), await response.text()).toBe(200);
      break;
    }
    await request.storageState({ path: sessionFile(account) });
  });
}

// Leaves the limiter's window empty for the sign-in form in auth.spec.ts.
setup("fin des connexions", async () => {
  await sleep(10_500);
});
