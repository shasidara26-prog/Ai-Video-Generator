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
  await click("Create project");
  await act(async () => {
    window.dispatchEvent(new window.Event("focus"));
  });
  assert.equal(document.querySelector("textarea")?.value, "Product reveal");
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

test("project protects edits, limits inputs and previews without requests", async (t) => {
  const { click, render, fill, window } = await projectWorkspace(t);
  const network = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected request");
  });
  await render("preview", true);
  const brief = document.querySelector("textarea")!;
  assert.equal(brief.maxLength, 20000);
  await fill(brief, "a".repeat(20000));
  assert.match(document.body.textContent, /20,000/);
  await click("Create project");
  assert.equal(
    document.querySelector(".project-cover strong")?.textContent,
    "Untitled project",
  );
  const confirm = t.mock.method(window, "confirm", () => false);
  await fill(document.querySelector(".project-page input")!, "Test");
  await click("Paste text");
  await click("30s");
  for (let i = 0; i < 10; i++) await click("Add source");
  assert.equal(
    document.querySelector<HTMLButtonElement>(".add-source")!.disabled,
    true,
  );
  const excerpts = document.querySelectorAll<HTMLTextAreaElement>(
    ".source-entry textarea",
  );
  assert.equal(excerpts.length, 10);
  assert.equal(excerpts[1].maxLength, 8000);
  assert.match(excerpts[1].labels![0].textContent, /Source 2 excerpt/);
  await click("Cancel");
  await click("Home");
  assert.equal(confirm.mock.callCount(), 2);
  assert.equal(document.querySelectorAll(".source-entry").length, 10);
  assert.equal(
    document.querySelector<HTMLTextAreaElement>("#project-brief")!.value.length,
    20000,
  );
  await act(async () => {
    window.location.hash = "profile";
    window.dispatchEvent(new window.Event("hashchange"));
  });
  assert.equal(window.location.hash, "#create-project");
  assert.ok(document.querySelector(".project-page"));
  for (let i = 10; i > 0; i--) await click("Remove source " + i);
  await click("Create project");
  assert.match(document.body.textContent, /Preview complete/);
  assert.equal(network.mock.callCount(), 0);
});

test("lost project response survives account change and remount with the same key and payload", async (t) => {
  const { click, render, fill, window } = await projectWorkspace(t);
  const writes: { key: string | null; body: string }[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init?: RequestInit) => {
      if (url.endsWith("/csrf")) return Response.json({ csrfToken: "test" });
      assert.ok(url.endsWith("/projects"));
      writes.push({
        key: new Headers(init?.headers).get("Idempotency-Key"),
        body: String(init?.body),
      });
      if (writes.length === 1) throw Error("lost");
      return Response.json({ title: "Rainbows" }, { status: 201 });
    },
  );
  await render("Alice");
  await click("Create project");
  await fill(document.querySelector(".project-page input")!, "Rainbows");
  await fill(document.querySelector("#project-brief")!, "  ");
  await click("Create project");
  assert.match(document.body.textContent, /Video brief is required/);
  await fill(document.querySelector("#project-brief")!, "Light");
  await click("Add source");
  await fill(document.querySelector(".source-entry input")!, "Notes");
  await fill(document.querySelector(".source-entry textarea")!, "A prism");
  await click("60s");
  await click("Create project");
  assert.match(document.body.textContent, /confirm the save/);
  assert.ok(writes[0].key);
  await render("Bob");
  assert.equal(
    document.querySelector<HTMLInputElement>(".project-page input")!.value,
    "",
  );
  await render("Alice");
  assert.equal(
    document.querySelector<HTMLTextAreaElement>(".source-entry textarea")!
      .value,
    "A prism",
  );
  await click("Create project");
  assert.deepEqual(writes[1], writes[0]);
  assert.match(document.body.textContent, /Project created/);
  assert.equal(window.sessionStorage.length, 0);
});

async function projectWorkspace(t: import("node:test").TestContext) {
  const { window } = new JSDOM('<div id="root"></div>', {
    url: "http://localhost/studio",
  });
  Object.assign(globalThis, {
    window,
    document: window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { createRoot } = await import("react-dom/client");
  const { Workspace } = await import("./app/studio/workspace");
  const { Providers } = await import("./app/providers");
  const root = createRoot(document.querySelector("#root")!);
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  return {
    window,
    render: (id: string, demo = false) =>
      act(async () =>
        root.render(
          <Providers>
            <Workspace
              key={id}
              demo={demo}
              sessionError=""
              user={{
                id,
                displayName: id,
                email: id + "@example.com",
                role: "creator",
                zone: "UTC",
                emailReminders: false,
              }}
            />
          </Providers>,
        ),
      ),
    click: (name: string) =>
      act(async () => {
        const button = Array.from(document.querySelectorAll("button")).find(
          (b) =>
            (b.getAttribute("aria-label") || b.textContent.trim()) === name,
        );
        assert.ok(button, name);
        button.click();
      }),
    fill: (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(
          Object.getPrototypeOf(el),
          "value",
        )!.set!.call(el, value);
        el.dispatchEvent(new window.Event("input", { bubbles: true }));
      }),
  };
}

test("library preview supports pagination, layout, search and return from creation without API requests", async (t) => {
  const { render, click, fill } = await projectWorkspace(t);
  const network = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected request");
  });
  await render("sample", true);
  const settle = (ms = 30) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  await click("All projects");
  await settle();
  assert.equal(document.querySelectorAll(".library-grid li").length, 6);
  await click("Load more");
  await settle();
  await click("List view");
  assert.equal(document.querySelectorAll(".library-list li").length, 9);
  await click("Create project");
  await click("Cancel");
  await settle();
  assert.equal(document.querySelectorAll(".library-list li").length, 9);
  const select = (label: string) =>
    document.querySelector<HTMLSelectElement>(
      'select[aria-label="' + label + '"]',
    )!;
  await act(async () => {
    for (const [label, value] of [
      ["Filter by format", "1:1"],
      ["Sort projects", "title"],
    ]) {
      select(label).value = value;
      select(label).dispatchEvent(
        new window.Event("change", { bubbles: true }),
      );
    }
  });
  await fill(document.querySelector(".library input")!, "LUNAR");
  await settle(300);
  await settle();
  assert.equal(document.querySelectorAll(".library-list li").length, 1);
  assert.match(document.body.textContent, /The lunar cycle/);
  await click("Create project");
  await click("Cancel");
  await settle();
  assert.match(document.body.textContent, /Project library/);
  assert.equal(
    document.querySelector<HTMLInputElement>(".library input")!.value,
    "LUNAR",
  );
  assert.equal(select("Filter by format").value, "1:1");
  assert.equal(select("Sort projects").value, "title");
  assert.equal(document.querySelectorAll(".library-list li").length, 1);
  assert.equal(network.mock.callCount(), 0);
});

test("library clears account data and retries a failed page without losing loaded projects", async (t) => {
  const { render, click } = await projectWorkspace(t);
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 35));
    });
  let attempts = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init?: RequestInit) => {
      const user = new Headers(init?.headers).get("X-Profile-Id");
      assert.ok(url.startsWith("/api/v1/projects?"));
      const second = url.includes("cursor=more");
      if (second && ++attempts === 1)
        return Response.json(
          { error: { code: "UNAVAILABLE" } },
          { status: 503 },
        );
      return Response.json({
        items: [
          {
            id: second ? "2" : "1",
            title: user + (second ? " two" : " one"),
            updatedAt: new Date().toISOString(),
            revision: 1,
            state: "draft",
            aspectRatio: "9:16",
            targetSeconds: 45,
          },
        ],
        nextCursor: second ? undefined : "more",
      });
    },
  );
  await render("Alice");
  await click("Projects");
  await settle();
  await click("Load more");
  await settle();
  assert.match(document.body.textContent, /Alice one/);
  await click("Try again");
  await settle();
  assert.match(document.body.textContent, /Alice two/);
  await click("Create project");
  await click("Cancel");
  await settle();
  assert.match(document.body.textContent, /Alice two/);
  await render("Bob");
  await settle();
  assert.doesNotMatch(document.body.textContent, /Alice/);
  assert.match(document.body.textContent, /Bob one/);
});

test("a focused library refreshes projects created in another tab", async (t) => {
  const { render, click, window } = await projectWorkspace(t);
  let created = false;
  const requests = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      items: created
        ? [
            {
              id: "new",
              title: "From another tab",
              updatedAt: new Date().toISOString(),
              revision: 1,
              state: "draft",
              aspectRatio: "9:16",
              targetSeconds: 45,
            },
          ]
        : [],
    }),
  );
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
  await render("Alice");
  await click("Projects");
  await settle();
  assert.match(document.body.textContent, /No projects yet/);
  created = true;
  await act(async () => {
    window.dispatchEvent(new window.Event("focus"));
  });
  await settle();
  assert.match(document.body.textContent, /From another tab/);
  assert.equal(requests.mock.callCount(), 2);
});
