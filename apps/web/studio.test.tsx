import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act } from "react";
import { session } from "./app/session";

test("workspace preserves same-user drafts, clears on account switch, signs out without storage", async (t) => {
  const dom = new JSDOM('<div id="root"></div>');
  const { window } = dom;
  let redirect = "";
  Object.assign(globalThis, {
    window,
    document: window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
    location: {
      replace: (url: string) => {
        redirect = url;
      },
    },
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("blocked");
    },
  });
  const { createRoot } = await import("react-dom/client");
  const { default: Studio } = await import("./app/studio/page");
  const root = createRoot(document.querySelector("#root")!);
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  let id = "Alice";
  let reminders = false;
  let attempts = 0;
  const delayed: { save?: Promise<Response>; session?: Promise<Response> } = {};
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        assert.ok(url.endsWith("/me"));
        assert.equal(new Headers(init.headers).get("X-Profile-Id"), id);
        assert.equal(new Headers(init.headers).get("X-CSRF-Token"), "test");
        if (delayed.save) return delayed.save;
        assert.deepEqual(JSON.parse(String(init.body)), {
          emailReminders: true,
        });
        reminders = true;
      }
      if (url.endsWith("/me") && delayed.session) return delayed.session;
      if (url.endsWith("/me"))
        return Response.json({
          id,
          displayName: id,
          email: id + "@example.com",
          role: "creator",
          zone: "UTC",
          emailReminders: reminders,
        });
      if (url.endsWith("/csrf")) return Response.json({ csrfToken: "test" });
      if (url.endsWith("/change-password")) {
        assert.equal(init?.method, "POST");
        assert.equal(new Headers(init?.headers).get("X-Profile-Id"), id);
        assert.equal(new Headers(init?.headers).get("X-CSRF-Token"), "test");
        assert.deepEqual(JSON.parse(String(init?.body)), {
          currentPassword: "example current",
          newPassword: "example replacement",
        });
        if (++attempts === 1)
          return Response.json(
            { error: { code: "INCORRECT_PASSWORD" } },
            { status: 400 },
          );
        return new Response(null, { status: 204 });
      }
      assert.ok(url.endsWith("/logout"));
      return new Response(null, { status: 204 });
    },
  );
  const click = async (text: string) =>
    act(async () => {
      const button = Array.from(document.querySelectorAll("button")).find(
        (el) => el.textContent.includes(text),
      );
      assert.ok(button, text);
      button.click();
    });
  await act(async () => root.render(<Studio />));
  await click("Templates");
  await click("Product reveal");
  await click("Generate draft");
  await act(async () => {
    window.dispatchEvent(new window.Event("focus"));
  });
  assert.equal(
    document.querySelector("article p")?.textContent,
    "Product reveal",
  );
  await click("Alice");
  await click("My profile");
  assert.match(document.body.textContent, /Alice@example.com/);
  const toggle = () =>
    act(async () =>
      document.querySelector<HTMLButtonElement>("[role=switch]")!.click(),
    );
  await toggle();
  await click("Cancel");
  assert.equal(
    document.querySelector("[role=switch]")?.getAttribute("aria-checked"),
    "false",
  );
  await toggle();
  await click("Save changes");
  assert.match(document.body.textContent, /Changes saved/);
  assert.ok(reminders);
  assert.match(document.body.textContent, /Email delivery isn’t available yet/);
  await click("Security");
  const input = (field: string) =>
    document.querySelector<HTMLInputElement>("#password-" + field)!;
  async function fill(field: string, value: string) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value",
      )!.set!.call(input(field), value);
      input(field).dispatchEvent(new window.Event("input", { bubbles: true }));
    });
  }
  await fill("current", "example current");
  await act(async () =>
    document
      .querySelector<HTMLButtonElement>('[aria-label="Show current password"]')!
      .click(),
  );
  assert.equal(input("current").type, "text");
  await click("Cancel");
  assert.equal(input("current").value, "");
  assert.equal(input("current").type, "password");
  await fill("current", "example current");
  for (const [value, warning] of [
    [" ".repeat(12), /non-whitespace/],
    ["short", /at least 12/],
    ["x".repeat(257), /no more than 256/],
    ["example current", /different password/],
  ] as const) {
    await fill("next", value);
    await fill("confirm", value);
    assert.match(document.body.textContent, warning);
    assert.doesNotMatch(document.body.textContent, /Passwords match/);
    await click("Update password");
    assert.equal(attempts, 0);
  }
  await fill("next", "x".repeat(256));
  await fill("confirm", "x".repeat(256));
  assert.match(document.body.textContent, /256\/256/);
  assert.match(document.body.textContent, /Passwords match/);
  await fill("next", "example replacement");
  await fill("confirm", "mismatch");
  await click("Update password");
  assert.equal(attempts, 0);
  assert.match(document.body.textContent, /don’t match/);
  await fill("confirm", "example replacement");
  await click("Update password");
  assert.match(document.body.textContent, /current password is incorrect/);
  await click("Update password");
  assert.equal(redirect, "/sign-in?passwordChanged");
  assert.equal(input("next").value, "");
  // A pending PATCH for Alice returns after Bob's session check has begun.
  await click("Profile");
  await toggle();
  const save = Promise.withResolvers<Response>();
  const check = Promise.withResolvers<Response>();
  delayed.save = save.promise;
  await click("Save changes");
  delayed.session = check.promise;
  id = "Bob";
  await act(async () => {
    window.dispatchEvent(
      new window.StorageEvent("storage", { key: "forma-login" }),
    );
  });
  const account = { role: "creator", zone: "UTC", emailReminders: false };
  await act(async () =>
    save.resolve(
      Response.json({
        ...account,
        id: "Alice",
        displayName: "Alice",
        email: "Alice@example.com",
      }),
    ),
  );
  await act(async () =>
    check.resolve(
      Response.json({
        ...account,
        id,
        displayName: id,
        email: "Bob@example.com",
      }),
    ),
  );
  assert.match(document.body.textContent, /Bob@example.com/);
  await click("Home");
  assert.equal(document.querySelector("textarea")?.value, "");
  assert.equal(document.querySelector("article"), null);
  assert.equal(document.querySelector(".popover"), null);
  assert.doesNotMatch(document.body.textContent, /Alice/);
  await click("Bob");
  await click("Sign out");
  assert.equal(redirect, "/sign-in?signedout");
});

test("without locks a racing tab reads the winner's session without another rotation", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (url.endsWith("/me"))
      return calls.length === 1
        ? new Response(null, { status: 401 })
        : Response.json({ id: "winner" });
    if (url.endsWith("/csrf")) return Response.json({ csrfToken: "test" });
    return Response.json(
      { error: { code: "REFRESH_IN_PROGRESS" } },
      { status: 409 },
    );
  });
  assert.equal((await session())?.id, "winner");
  assert.equal(calls.filter((url) => url.endsWith("/refresh")).length, 1);
});
