"use client";
import { Sun, Moon } from "lucide-react";
import { useEffect } from "react";
export function Theme() {
  useEffect(() => {
    try {
      document.documentElement.classList.toggle(
        "night",
        localStorage.getItem("forma-theme") === "dark",
      );
    } catch {
      /* Keep the default theme when storage is blocked. */
    }
  }, []);
  return (
    <button
      type="button"
      aria-label="Toggle light and dark mode"
      className="theme tool"
      onClick={() => {
        const dark = document.documentElement.classList.toggle("night");
        try {
          localStorage.setItem("forma-theme", dark ? "dark" : "light");
        } catch {
          /* Theme still applies to this page. */
        }
      }}
    >
      <Moon size={18} />
      <Sun size={18} />
    </button>
  );
}
export function Logo() {
  return (
    <a href="/" aria-label="Forma home" className="wordmark">
      <svg
        viewBox="0 0 32 32"
        width="27"
        height="27"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M2 30V3H31L23 11H10V22ZM13 14H25L13 26Z" />
      </svg>
      Forma
    </a>
  );
}
