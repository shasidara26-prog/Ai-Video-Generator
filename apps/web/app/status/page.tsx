"use client";
import { readHealth } from "./health";
import { useQuery } from "@tanstack/react-query";
import { useSelector, useDispatch } from "react-redux";
import { toggleDetails, type RootState } from "../providers";

export default function Home() {
  const show = useSelector((s: RootState) => s.ui.details);
  const dispatch = useDispatch();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/v1/health", { signal });
      return readHealth(response);
    },
    retry: false,
    refetchInterval: 10000,
  });
  const degraded = health.isSuccess && health.data.degraded;
  const online = health.isSuccess && !degraded;
  return (
    <main className="mx-auto max-w-5xl px-7 py-12 text-zinc-950">
      <header className="flex items-center justify-between border-b border-zinc-200 pb-6">
        <span className="text-xl font-bold tracking-tight">Video Studio</span>
        <span className="text-sm text-zinc-600">Local development</span>
      </header>
      <section className="mt-28 max-w-xl">
        <h1 className="text-5xl font-semibold tracking-tighter">
          Studio workspace
        </h1>
        <div className="my-7 flex items-center gap-3" role="status">
          <span
            className={
              "size-2.5 rounded-full " +
              (online
                ? "bg-emerald-600"
                : degraded
                  ? "bg-amber-600"
                  : health.isPending
                    ? "bg-zinc-400"
                    : "bg-red-600")
            }
          />
          {online
            ? "API connected"
            : degraded
              ? "API degraded"
              : health.isPending
                ? "Checking API…"
                : "API unavailable"}
        </div>
        <button
          className="cursor-pointer rounded-full bg-black px-5 py-3 text-sm text-white hover:bg-zinc-700"
          aria-expanded={show}
          onClick={() => dispatch(toggleDetails())}
        >
          {show ? "Hide" : "Show"} connection details
        </button>
        {show && (
          <div className="mt-6 rounded-xl bg-zinc-50 p-5 text-sm leading-7">
            <p>GET /api/v1/health</p>
            <p>MongoDB · {health.isSuccess ? health.data.mongo : "unknown"}</p>
            <button
              className="cursor-pointer underline"
              onClick={() => health.refetch()}
            >
              Check again
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
