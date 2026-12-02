/**
 * The website's page script: loads data.json and shows the chronicle on the newest session.
 * A visitor gets the "Previously on…" card the first time they see a new session (remembered in
 * this browser only), and "Replay intro" plays it again.
 */
import { createChronicleView, createIntroCard } from "./viewer.js";

const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };

export async function start({ labels, back, showBack }) {
  const root = document.getElementById("chronicle");
  const slug = root.dataset.slug;
  let data;
  try {
    data = await (await fetch("data.json", { cache: "no-cache" })).json();
  } catch {
    root.textContent = "The chronicle could not be loaded.";
    return;
  }
  document.title = data.campaign;
  const hash = new URLSearchParams(location.hash.slice(1));
  const start = { view: hash.get("view") ?? "session" };
  if (hash.get("session")) start.session = Number(hash.get("session"));
  if (hash.get("person")) start.person = hash.get("person");

  const intro = n => createIntroCard({ data, session: n, labels, onContinue: s => view.show("session", s), onSkip: () => {} });
  const view = createChronicleView({ root, data, labels, start, keys: "always", onReplay: n => intro(n) });

  if (showBack) {
    const a = document.createElement("a");
    a.className = "site-back";
    a.href = "../";
    a.textContent = `← ${back}`;
    view.element.querySelector(".lcv-brand")?.prepend(a);
  }

  // Keep the address in step with the view, so a link opens the same place.
  const sync = () => {
    const s = view.state;
    const params = new URLSearchParams({ view: s.view });
    if (s.view === "session" && s.session) params.set("session", s.session);
    if (s.view === "people" && s.person) params.set("person", s.person);
    history.replaceState(null, "", `#${params}`);
  };
  view.element.addEventListener("click", () => setTimeout(sync));

  const newest = data.sessions.at(-1)?.number;
  const seenKey = `lcv-seen-${slug}`;
  if (newest && Number(read(seenKey)) !== newest && !location.hash) {
    write(seenKey, String(newest));
    intro(newest);
  }
}
