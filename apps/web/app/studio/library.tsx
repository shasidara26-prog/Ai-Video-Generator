import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  ArrowDownWideNarrow,
  FolderOpen,
  LayoutGrid,
  List,
  LockKeyhole,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  limits,
  ratios,
  type LibraryItem,
  type ProjectFilters,
  type ProjectPage,
} from "../../../../packages/runtime/project";
import { listProjects } from "../session";

const titles = [
  "Alpine light",
  "Tidal giants",
  "Solar power",
  "Color in motion",
  "The lunar cycle",
  "Sound waves",
  "Glacier trails",
  "Deep currents",
  "Light and shadow",
];
const artwork = ["alpine", "water", "solar", "glass", "moon", "waves"];
function cover(item: LibraryItem) {
  const index = titles.indexOf(item.title);
  if (index >= 0) return artwork[index % artwork.length];
  const seed = Array.from(item.id).reduce(
    (n, char) => (n * 31 + char.charCodeAt(0)) >>> 0,
    0,
  );
  return artwork[seed % artwork.length];
}

function examples(
  filters: ProjectFilters,
  cursor: string,
  started: number,
): ProjectPage {
  const ages = [5, 120, 1440, 2880, 5760, 10080, 11520, 12960, 14400];
  const formats = [
    "9:16",
    "16:9",
    "16:9",
    "9:16",
    "1:1",
    "16:9",
    "1:1",
    "9:16",
    "16:9",
  ] as const;
  const items = titles
    .map((title, i): LibraryItem => ({
      id: "sample-" + i,
      title,
      state: "draft",
      revision: 1,
      aspectRatio: formats[i],
      targetSeconds: ([45, 60, 45, 30, 45, 30, 60, 30, 45] as const)[i],
      updatedAt: new Date(started - ages[i] * 60000).toISOString(),
    }))
    .filter(
      (x) =>
        (!filters.format || filters.format === x.aspectRatio) &&
        x.title.toLowerCase().includes(filters.q.toLowerCase()),
    );
  if (filters.sort === "oldest") items.reverse();
  if (filters.sort === "title")
    items.sort((a, b) => a.title.localeCompare(b.title));
  const start = Number(cursor);
  return {
    items: items.slice(start, start + 6),
    nextCursor: items.length > start + 6 ? String(start + 6) : undefined,
  };
}

function edited(iso: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + "m ago";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h ago";
  if (minutes < 2880) return "yesterday";
  if (minutes < 10080) return Math.floor(minutes / 1440) + "d ago";
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function Library({
  active,
  userId,
  demo,
  onCreate,
}: {
  active: boolean;
  userId: string;
  demo: boolean;
  onCreate: () => void;
}) {
  const [text, setText] = useState("");
  const [q, setQuery] = useState("");
  const [format, setFormat] = useState<ProjectFilters["format"]>();
  const [sort, setSort] = useState<ProjectFilters["sort"]>("updated");
  const [list, setList] = useState(false);
  const [started] = useState(Date.now);
  const [now, setNow] = useState(started);
  const [selected, setSelected] = useState<LibraryItem>();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const filters = { q, format, sort };
  const library = useInfiniteQuery({
    queryKey: ["projects", userId, demo, filters],
    queryFn: ({ pageParam, signal }) =>
      demo
        ? examples(filters, pageParam, started)
        : listProjects(userId, filters, pageParam, signal),
    initialPageParam: "",
    getNextPageParam: (page: ProjectPage) => page.nextCursor,
    retry: false,
    gcTime: 0,
    enabled: active,
    refetchOnWindowFocus: !demo,
  });
  // TanStack handles tab visibility. Also refresh when another window returns focus.
  const { refetch } = library;
  useEffect(() => {
    if (!active || demo) return;
    function refresh() {
      void refetch({ cancelRefetch: false });
    }
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [active, demo, refetch]);
  if (!active) return null;
  const items = library.data?.pages.flatMap((page) => page.items) ?? [];
  const searching = q !== text.trim();
  const filtered = !!(q || format);
  return (
    <div className="library">
      <div className="library-heading">
        <div>
          <h1>Project library</h1>
          <span>
            <LockKeyhole size={14} />
            {demo ? "Sample projects" : "Private workspace"}
          </span>
        </div>
        <button className="primary" onClick={onCreate}>
          <Plus size={18} />
          Create project
        </button>
      </div>
      <div className="library-tools">
        <label>
          <Search size={17} />
          <input
            type="search"
            placeholder="Search projects by title"
            aria-label="Search projects by title"
            value={text}
            maxLength={limits.title}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter by format"
          value={format ?? ""}
          onChange={(e) => setFormat(ratios.find((r) => r === e.target.value))}
        >
          <option value="">All formats</option>
          {ratios.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <label>
          <ArrowDownWideNarrow size={16} />
          <select
            aria-label="Sort projects"
            value={sort}
            onChange={(e) => setSort(e.target.value as ProjectFilters["sort"])}
          >
            <option value="updated">Last updated</option>
            <option value="oldest">Oldest first</option>
            <option value="title">Title A–Z</option>
          </select>
        </label>
        <div role="group" aria-label="Library layout">
          <button
            aria-label="Grid view"
            aria-pressed={!list}
            onClick={() => setList(false)}
          >
            <LayoutGrid size={17} />
          </button>
          <button
            aria-label="List view"
            aria-pressed={list}
            onClick={() => setList(true)}
          >
            <List size={18} />
          </button>
        </div>
      </div>
      {searching || library.isPending ? (
        <p role="status" className="library-empty">
          Loading projects…
        </p>
      ) : (
        <>
          {items.length > 0 ? (
            <ul className={list ? "library-list" : "library-grid"}>
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    onClick={() => {
                      setSelected(item);
                      dialog.current?.showModal();
                    }}
                    aria-label={"View details for " + item.title}
                    aria-describedby={"meta-" + item.id}
                  >
                    <span className="library-art">
                      <span className={"art-" + cover(item)} />
                      <b>Draft</b>
                    </span>
                    <span className="library-caption">
                      <strong>{item.title}</strong>
                      <span id={"meta-" + item.id}>
                        {item.aspectRatio} · {item.targetSeconds}s{" "}
                        <span>
                          · Edited{" "}
                          <time
                            dateTime={item.updatedAt}
                            title={new Date(item.updatedAt).toLocaleString()}
                          >
                            {edited(item.updatedAt, now)}
                          </time>
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            !library.isError && (
              <div className="library-empty" role="status">
                <FolderOpen size={34} />
                <h2>{filtered ? "No matching projects" : "No projects yet"}</h2>
                <p>
                  {filtered
                    ? "Try another title or format."
                    : "Create your first project to save a draft here."}
                </p>
                {filtered && (
                  <button
                    onClick={() => {
                      setFormat(undefined);
                      setText("");
                      setQuery("");
                    }}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            )
          )}
          {library.isError ? (
            <div role="alert" className="library-footer">
              Couldn’t load projects.{" "}
              <button
                onClick={() =>
                  library.isFetchNextPageError
                    ? library.fetchNextPage()
                    : library.refetch()
                }
              >
                Try again
              </button>
            </div>
          ) : (
            library.hasNextPage && (
              <div className="library-footer">
                <button
                  disabled={library.isFetching}
                  onClick={() => library.fetchNextPage()}
                >
                  {library.isFetchingNextPage ? "Loading…" : "Load more"}
                </button>
              </div>
            )
          )}
        </>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="draft-heading"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
        onClose={() => setSelected(undefined)}
      >
        {selected && (
          <div className="panel-content">
            <div className="work-heading">
              <h2 id="draft-heading">{selected.title}</h2>
              <button
                aria-label="Close details"
                onClick={() => dialog.current?.close()}
              >
                <X size={20} />
              </button>
            </div>
            <div className="library-art">
              <span className={"art-" + cover(selected)} />
              <b>Draft</b>
            </div>
            <p>
              {selected.aspectRatio} · {selected.targetSeconds}s · Revision{" "}
              {selected.revision}
            </p>
            <p>Last edited {new Date(selected.updatedAt).toLocaleString()}</p>
          </div>
        )}
      </dialog>
    </div>
  );
}
