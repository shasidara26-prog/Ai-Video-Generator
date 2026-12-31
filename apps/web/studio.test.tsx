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

test("recovery removes link secrets, handles expired links and redirects after reset", async (t) => {
  let token = "x".repeat(43);
  const dom = new JSDOM('<div id="root"></div>', {
    url: "http://localhost/reset-password#" + token,
  });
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
  const { createRoot } = await import("react-dom/client");
  const { default: Reset } = await import("./app/reset-password/page");
  const root = createRoot(document.querySelector("#root")!);
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  let attempts = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init?: RequestInit) => {
      if (url.endsWith("/csrf")) return Response.json({ csrfToken: "test" });
      if (url.endsWith("/validate-reset")) {
        const body = JSON.parse(String(init?.body));
        return body.token === "x".repeat(43)
          ? Response.json({ error: { code: "RESET_INVALID" } }, { status: 410 })
          : new Response(null, { status: 204 });
      }
      assert.ok(url.endsWith("/reset-password"));
      assert.deepEqual(JSON.parse(String(init?.body)), {
        token,
        password: "test password",
      });
      return ++attempts === 1
        ? Response.json({ error: { code: "RESET_INVALID" } }, { status: 410 })
        : new Response(null, { status: 204 });
    },
  );
  await act(async () => root.render(<Reset />));
  assert.equal(document.querySelector("#password-next"), null);
  assert.match(document.body.textContent, /Request a new link/);
  for (const key of [0, 1, 2]) {
    token = String(key).repeat(43);
    await act(async () => {
      window.history.replaceState(null, "", "#" + token);
      window.dispatchEvent(new window.HashChangeEvent("hashchange"));
    });
    assert.equal(
      document.querySelector<HTMLInputElement>("#password-next")!.value,
      "",
    );
    assert.equal(window.location.hash, "");
    assert.equal(document.querySelector("#password-current"), null);
    for (const field of ["next", "confirm"]) {
      const el = document.querySelector<HTMLInputElement>(
        "#password-" + field,
      )!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          "value",
        )!.set!.call(el, "test password");
        el.dispatchEvent(new window.Event("input", { bubbles: true }));
      });
    }
    if (!key) continue;
    await act(async () =>
      document.querySelector<HTMLButtonElement>("button.primary")!.click(),
    );
    if (key === 1)
      assert.match(document.body.textContent, /Request a new link/);
  }
  assert.equal(redirect, "/sign-in?passwordChanged");
});

test("Team validates corrected emails, retries a lost response and permits reinviting after expiry", async (t) => {
  const { window } = new JSDOM('<div id="root"></div>', {
    url: "http://localhost/studio#team",
  });
  Object.assign(globalThis, {
    window,
    document: window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { createRoot } = await import("react-dom/client");
  const { Team } = await import("./app/studio/team");
  const root = createRoot(document.querySelector("#root")!);
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  const keys: string[] = [];
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init?: RequestInit) => {
      if (url.endsWith("/csrf")) return Response.json({ csrfToken: "test" });
      if (init?.method !== "POST") return Response.json({ items: [] });
      keys.push(new Headers(init.headers).get("Idempotency-Key")!);
      if (keys.length === 1) throw new TypeError("Network interrupted");
      return Response.json(
        {
          id: "invite",
          email: "test@example.com",
          expiresAt: new Date(now + 86400000).toISOString(),
        },
        { status: 201 },
      );
    },
  );
  await act(async () => root.render(<Team id="admin" demo={false} />));
  const input = document.querySelector<HTMLInputElement>("#invite-address")!;
  const fill = (value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, value);
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
  const submit = () =>
    act(async () =>
      document.querySelector<HTMLButtonElement>("button.primary")!.click(),
    );
  for (const address of ["a..b@example.com", ".start@example.com"]) {
    await fill(address);
    await submit();
    assert.match(document.body.textContent, /Enter a valid email address/);
    await fill("test@example.com");
    assert.equal(document.querySelector("[role=alert]"), null);
  }
  assert.equal(keys.length, 0);
  await submit();
  await submit();
  assert.ok(keys[0]);
  assert.equal(keys[0], keys[1]);
  assert.equal(document.querySelectorAll(".invite-row").length, 1);
  now += 86400000;
  await act(async () => {
    window.dispatchEvent(new window.Event("focus"));
  });
  assert.equal(document.querySelectorAll(".invite-row").length, 0);
  await fill("test@example.com");
  await submit();
  assert.equal(keys.length, 3);
  assert.notEqual(keys[1], keys[2]);
});

test("Members rejects invalid reasons and shows current access after a lost response and reversal", async (t) => {
  const { window } = new JSDOM('<div id="root"></div>', {
    url: "http://localhost/studio#members",
  });
  Object.assign(globalThis, {
    window,
    document: window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { createRoot } = await import("react-dom/client");
  const { Members } = await import("./app/studio/members");
  const root = createRoot(document.querySelector("#root")!);
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  const member = {
    id: "creator",
    email: "one@example.com",
    displayName: "Lee",
    role: "creator",
    status: "active",
  };
  const keys: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init?: RequestInit) => {
      if (url.endsWith("/csrf")) return Response.json({ csrfToken: "test" });
      if (init?.method !== "POST")
        return Response.json({
          items: [member, { ...member, id: "two", email: "two@example.com" }],
        });
      keys.push(new Headers(init.headers).get("Idempotency-Key")!);
      if (keys.length === 1) throw new TypeError("Lost response");
      return Response.json(member);
    },
  );
  await act(async () => root.render(<Members id="admin" demo={false} />));
  const button = (label: string) =>
    document.querySelector<HTMLButtonElement>(
      'button[aria-label="' + label + '"]',
    )!;
  assert.ok(button("Disable Lee (two@example.com)"));
  await act(async () => button("Disable Lee (one@example.com)").click());
  const input = document.querySelector<HTMLInputElement>("#member-reason")!;
  const fill = (value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, value);
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
  const confirm = button("Confirm Disable for Lee");
  for (const value of ["x", "  abcd  ", "x".repeat(301)]) {
    await fill(value);
    assert.ok(confirm.disabled);
    await act(async () => input.form!.requestSubmit());
    assert.equal(keys.length, 0);
  }
  assert.match(document.body.textContent, /301\/300/);
  await fill("valid");
  await act(async () => confirm.click());
  assert.match(document.body.textContent, /Couldn’t confirm/);
  await act(async () => confirm.click());
  assert.equal(keys.length, 2);
  assert.ok(keys[0]);
  assert.equal(keys[0], keys[1]);
  assert.match(document.body.textContent, /Lee is currently active/);
  assert.ok(button("Disable Lee (one@example.com)"));
  assert.equal(document.querySelector("[role=alert]"), null);
});
