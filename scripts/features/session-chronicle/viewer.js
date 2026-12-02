/**
 * Session Chronicle viewer (style A, PLAN §30.2–30.4). Plain DOM, no Foundry calls: the Foundry
 * window and the public website (tools/chronicle-site/) both use it.
 *
 * Data (built by chronicle-data.js in Foundry, saved as JSON for the website):
 * {
 *   campaign, generated,
 *   sessions: [{ number, title, subtitle, date, brief, recap /* HTML, people linked as
 *     <a class="lcv-npc" data-person="key"> *\/, learned: [HTML], leads: [{ id, html, resolvedIn }],
 *     table: [text], people: [key], notes: { key: HTML } }],      // oldest first
 *   people: { key: { name, aliases: [], img } }
 * }
 *
 * createChronicleView({ root, data, labels, isGM, onResolve, onPortrait, onClose, onReplay, start, keys })
 *   keys: "inside" (default: shortcuts only while the pointer or focus is in the view, so a Foundry
 *   window never takes the canvas's arrow keys) or "always" (the website, where the view is the page)
 *   → { show(view, arg), update(data), destroy() }
 * createIntroCard({ root, data, session, labels, onContinue, onSkip }) → { close() }
 */

const esc = value => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const strip = html => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ICONS = {
  sessions: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.6c2.6.2 4.3 1.9 5 5.4"/></svg>',
  leads: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.6 2.6 0 1 1 3.6 2.4c-.7.3-1.1.9-1.1 1.6v.6M12 17.2v.1"/></svg>',
  learned: '<svg viewBox="0 0 24 24"><path d="M12 3l9 9-9 9-9-9z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>'
};

function initials(name) {
  const words = String(name).replace(/["“”(].*?["”)]/g, " ").split(/\s+/)
    .filter(w => w && !/^(the|of|a|an|dr\.?|doctor|sir|lady|lord|captain|sheriff)$/i.test(w));
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? words.at(-1)[0] : (words[0]?.[1] ?? ""))).toUpperCase();
}

function avatar(person, cls = "") {
  if (person?.img) return `<span class="lcv-av ${cls}"><img src="${esc(person.img)}" alt="" loading="lazy"></span>`;
  return `<span class="lcv-av mono ${cls}">${esc(initials(person?.name ?? "?"))}</span>`;
}

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Labels with {placeholders}; a missing label shows its key. */
function labeller(labels) {
  return (key, data = {}) => String(labels?.[key] ?? key).replace(/{(\w+)}/g, (_, k) => data[k] ?? "");
}

/* -------------------------------------------- */
/*  The "Previously on…" card                   */
/* -------------------------------------------- */

export function createIntroCard({ root = document.body, data, session, labels, onContinue, onSkip }) {
  const L = labeller(labels);
  const s = data.sessions.find(x => x.number === session) ?? data.sessions.at(-1);
  const lines = (s?.brief ?? "").match(/[^.!?…]+[.!?…]+["”’)]*|[^.!?…]+$/g)?.map(l => l.trim()).filter(Boolean) ?? [];
  const el = document.createElement("div");
  el.className = "lcv-intro";
  el.setAttribute("role", "dialog");
  el.innerHTML = `<div class="lcv-intro-bars"></div>
    <div class="lcv-intro-body">
      <div class="lcv-eyebrow">${esc(L("PreviouslyOn"))}</div>
      <h1>${esc(data.campaign)}</h1>
      <div class="lcv-intro-sub"><span></span>${esc(L("SessionTitle", { n: s?.number ?? "", title: s?.title ?? "" }))}<span></span></div>
      <div class="lcv-intro-brief">${lines.map((l, i) => `<p style="animation-delay:${0.6 + i * 1.1}s">${esc(l)}</p>`).join("")}</div>
      <div class="lcv-intro-btns">
        <button type="button" class="lcv-btn primary" data-act="continue">${esc(L("Continue"))} →</button>
        <button type="button" class="lcv-btn" data-act="skip">${esc(L("Skip"))}</button>
      </div>
      <div class="lcv-keys"><kbd>→</kbd> ${esc(L("KeyContinue"))} <kbd>Esc</kbd> ${esc(L("KeySkip"))}</div>
    </div>`;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    el.classList.add("closing");
    setTimeout(() => el.remove(), 250);
  };
  const go = act => {
    // The first key or click only shows every line if they are still fading in.
    if (!el.classList.contains("shown") && act === "continue" && lines.length) {
      el.classList.add("shown");
      return;
    }
    close();
    (act === "continue" ? onContinue : onSkip)?.(s?.number);
  };
  const onKey = event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); go("skip"); }
    else if (["ArrowRight", "Enter", " "].includes(event.key)) { event.preventDefault(); event.stopPropagation(); go("continue"); }
  };
  el.addEventListener("click", event => {
    const act = event.target.closest("[data-act]")?.dataset.act;
    if (act === "skip") { close(); onSkip?.(s?.number); } else if (act === "continue") { close(); onContinue?.(s?.number); }
  });
  document.addEventListener("keydown", onKey, true);
  setTimeout(() => el.classList.add("shown"), 600 + lines.length * 1100 + 400);
  root.append(el);
  return { close, element: el };
}

/* -------------------------------------------- */
/*  The chronicle                               */
/* -------------------------------------------- */

export function createChronicleView({ root, data, labels, isGM = false, onResolve, onPortrait, onClose, onReplay, start = {}, keys = "inside" }) {
  const L = labeller(labels);
  let d = data;
  const state = {
    view: start.view ?? "session",
    session: start.session ?? d.sessions.at(-1)?.number ?? null,
    person: start.person ?? null,
    query: "",
    peopleFilter: "all",
    searchType: "all"
  };

  const el = document.createElement("div");
  el.className = "lcv";
  el.innerHTML = `<header class="lcv-top">
      <div class="lcv-brand"><div class="lcv-eyebrow">${esc(L("Title"))}</div><h2></h2></div>
      <label class="lcv-search">${ICONS.search}<input type="search" placeholder="${esc(L("Search"))}" aria-label="${esc(L("Search"))}"><kbd>/</kbd></label>
      <span class="lcv-sp"></span>
      ${onClose ? `<button type="button" class="lcv-hb x" data-act="close" aria-label="${esc(L("Close"))}">✕</button>` : ""}
    </header>
    <div class="lcv-main"><nav class="lcv-rail"></nav><section class="lcv-view"></section></div>`;
  root.append(el);
  const $ = sel => el.querySelector(sel);
  const input = $(".lcv-search input");

  const sessionOf = n => d.sessions.find(s => s.number === n);
  const personOf = key => d.people[key];
  const leadsAll = () => d.sessions.flatMap(s => s.leads.map(l => ({ ...l, from: s.number })));
  const appearances = key => d.sessions.filter(s => s.people.includes(key));

  /* ---------- rail ---------- */
  function renderRail() {
    $(".lcv-brand h2").textContent = d.campaign ?? "";
    const leads = leadsAll();
    const learned = d.sessions.reduce((n, s) => n + s.learned.length, 0);
    const nav = [
      ["session", "sessions", L("Sessions"), d.sessions.length],
      ["people", "people", L("People"), Object.keys(d.people).length],
      ["leads", "leads", L("Leads"), leads.filter(l => !l.resolvedIn).length],
      ["learned", "learned", L("Learned"), learned]
    ];
    const newest = d.sessions.at(-1)?.number;
    $(".lcv-rail").innerHTML = `<ul class="lcv-nav">${nav.map(([view, icon, label, n]) =>
      `<li><button type="button" data-view="${view}" class="${state.view === view ? "on" : ""}">${ICONS[icon]}<span>${esc(label)}</span><em>${n}</em></button></li>`).join("")}</ul>
      <div class="lcv-tl-h">${esc(L("Timeline"))}<i>${esc(L("NewestFirst"))}</i></div>
      <ol class="lcv-tl">${[...d.sessions].reverse().map(s => `<li><button type="button" data-session="${s.number}"
        class="${state.view === "session" && state.session === s.number ? "on" : ""}"><b>${s.number}</b><span class="t">${esc(s.title)}
        <small>${esc(formatDate(s.date))}${s.number === newest ? ` · <span class="new">${esc(L("New"))}</span>` : ""}</small></span></button></li>`).join("")}</ol>`;
  }

  /* ---------- views ---------- */
  const vhead = (eyebrow, title, right = "") => `<div class="lcv-vhead"><div><div class="lcv-eyebrow">${eyebrow}</div><h3>${title}</h3></div>
    <span class="lcv-sp"></span>${right}</div>`;

  function personRow(key, note) {
    const p = personOf(key);
    if (!p) return "";
    return `<li><button type="button" class="lcv-person" data-person="${esc(key)}">${avatar(p)}<span><span class="nm">${esc(p.name)}</span>
      ${note ? `<span class="ln">${esc(strip(note))}</span>` : ""}</span></button></li>`;
  }

  function leadItems(leads) {
    return leads.map(l => `<li class="${l.resolvedIn ? "done" : ""}">${l.html}</li>`).join("");
  }

  function renderSession() {
    const s = sessionOf(state.session) ?? d.sessions.at(-1);
    if (!s) return `<div class="lcv-empty">${esc(L("NothingYet"))}</div>`;
    state.session = s.number;
    const i = d.sessions.indexOf(s);
    const prev = d.sessions[i - 1]?.number;
    const next = d.sessions[i + 1]?.number;
    const right = `<button type="button" class="lcv-hb nav" data-session="${prev ?? ""}" ${prev ? "" : "disabled"} aria-label="${esc(L("Prev"))}">‹</button>
      <span class="lcv-pos">${esc(L("OfN", { n: i + 1, m: d.sessions.length }))}</span>
      <button type="button" class="lcv-hb nav" data-session="${next ?? ""}" ${next ? "" : "disabled"} aria-label="${esc(L("Next"))}">›</button>
      ${onReplay ? `<button type="button" class="lcv-hb" data-act="replay">↺ ${esc(L("ReplayIntro"))}</button>` : ""}`;
    const eyebrow = esc(L("SessionN", { n: s.number })) + (s.date ? ` · ${esc(formatDate(s.date))}` : "");
    // Table talk and list items are HTML already (escaped at import).
    const talk = s.table.slice(0, 2).map(q => `<blockquote class="lcv-q">${q}</blockquote>`).join("");
    const more = s.table.slice(2);
    return vhead(eyebrow, esc(s.title), right) + `<div class="lcv-vbody"><div class="lcv-report">
      <article class="lcv-recap">${s.subtitle ? `<p class="lcv-subtitle">${esc(s.subtitle)}</p>` : ""}${s.recap}</article>
      <div class="lcv-col">
        ${s.people.length ? `<h4>${esc(L("PeopleH"))}</h4><ul class="lcv-people">${s.people.map(k => personRow(k, s.notes?.[k])).join("")}</ul>` : ""}
        ${s.table.length ? `<h4>${esc(L("TableTalk"))}</h4><div class="lcv-talk">${talk}</div>
          ${more.length ? `<details class="lcv-fold"><summary>${esc(L("AtTheTable", { n: more.length }))}</summary>${more.map(q => `<blockquote class="lcv-q small">${q}</blockquote>`).join("")}</details>` : ""}` : ""}
      </div>
      <div class="lcv-col">
        ${s.learned.length ? `<h4>${esc(L("LearnedH"))}</h4><ul class="lcv-learned">${s.learned.map(x => `<li>${x}</li>`).join("")}</ul>` : ""}
        ${s.leads.length ? `<h4>${esc(L("LeadsH"))}</h4><ul class="lcv-leads">${leadItems(s.leads)}</ul>` : ""}
      </div>
    </div></div>`;
  }

  function renderPeople() {
    const keys = Object.keys(d.people);
    const last = d.sessions.at(-1)?.number ?? 0;
    const recent = new Set(d.sessions.filter(s => s.number > last - 3).flatMap(s => s.people));
    const shown = keys.filter(k => state.peopleFilter === "all" || recent.has(k))
      .sort((a, b) => (appearances(b).at(-1)?.number ?? 0) - (appearances(a).at(-1)?.number ?? 0) || d.people[a].name.localeCompare(d.people[b].name));
    if (!state.person || !d.people[state.person]) state.person = shown[0] ?? null;
    const chips = `<div class="lcv-chips">${[["all", L("All")], ["recent", L("SeenRecently")]].map(([f, label]) =>
      `<button type="button" class="lcv-hb ${state.peopleFilter === f ? "on" : ""}" data-filter="${f}">${esc(label)}</button>`).join("")}</div>`;
    const cards = shown.map(k => {
      const p = d.people[k];
      const seen = appearances(k);
      const lastS = seen.at(-1);
      return `<button type="button" class="lcv-pc ${state.person === k ? "on" : ""}" data-person="${esc(k)}">${avatar(p)}<span class="bd">
        <span class="nm">${esc(p.name)}</span><span class="ln">${esc(strip(lastS?.notes?.[k] ?? ""))}</span>
        <span class="mt">${esc(L("SeenIn", { n: seen.length }))}${lastS ? ` · ${esc(L("LastSeen"))} <i>${esc(L("SessionN", { n: lastS.number }))}</i>` : ""}</span></span></button>`;
    }).join("");
    return vhead(esc(L("PeopleCount", { n: keys.length, m: d.sessions.length })), esc(L("People")), chips)
      + `<div class="lcv-vbody"><div class="lcv-pbody"><div class="lcv-pgrid">${cards || `<div class="lcv-empty">${esc(L("NoResults"))}</div>`}</div>
      <aside class="lcv-pdet">${state.person ? personDetail(state.person) : ""}</aside></div></div>`;
  }

  function personDetail(key) {
    const p = d.people[key];
    const seen = appearances(key);
    const hero = isGM && onPortrait
      ? `<button type="button" class="lcv-hero-av" data-act="portrait" data-person="${esc(key)}" title="${esc(L("SetPortrait"))}">${avatar(p, "big")}</button>`
      : avatar(p, "big");
    return `<div class="lcv-hero">${hero}<div><h3>${esc(p.name)}</h3>
      ${p.aliases?.length ? `<div class="lcv-aka">${esc(L("AlsoKnown", { names: p.aliases.join(", ") }))}</div>` : ""}
      <div class="lcv-seen">${esc(L("SeenIn", { n: seen.length }))}${seen.length ? ` · ${esc(L("LastSeen"))} <b>${esc(L("SessionN", { n: seen.at(-1).number }))}</b>` : ""}</div></div></div>
      <h4>${esc(L("SessionBySession"))}</h4>
      <ol class="lcv-ptl">${seen.map((s, i) => `<li class="${i === seen.length - 1 ? "last" : ""}"><b>${s.number}</b>
        <div class="sh"><button type="button" class="lcv-link" data-session="${s.number}">${esc(L("SessionTitle", { n: s.number, title: s.title }))}</button>
        <span class="lcv-sp"></span>${esc(formatDate(s.date))}</div>${s.notes?.[key] ? `<div class="nt">${s.notes[key]}</div>` : ""}</li>`).join("")}</ol>`;
  }

  function leadCard(l) {
    const box = isGM && onResolve
      ? `<label class="lcv-gm"><input type="checkbox" data-lead="${esc(l.id)}" ${l.resolvedIn ? "checked" : ""}> ${esc(L("ResolvedBox"))} <span class="lcv-gmb">${esc(L("GM"))}</span></label>` : "";
    return `<div class="lcv-lc ${l.resolvedIn ? "done" : ""}"><div class="qq">${l.html}</div><div class="ft">
      <button type="button" class="lcv-tag" data-session="${l.from}"><b>${l.from}</b>${esc(L("SessionN", { n: l.from }))}</button>
      ${l.resolvedIn ? `<span class="res">✓ ${esc(L("ResolvedIn", { n: l.resolvedIn }))}</span>` : ""}<span class="lcv-sp"></span>${box}</div></div>`;
  }

  function renderLeads() {
    const all = leadsAll().reverse();
    const open = all.filter(l => !l.resolvedIn);
    const done = all.filter(l => l.resolvedIn);
    return vhead(esc(L("OpenN", { n: open.length, m: done.length })), esc(L("Leads")))
      + `<div class="lcv-vbody scroll"><div class="lcv-lsec"><h4>${esc(L("Open"))} <em>${open.length}</em></h4><div class="lcv-lgrid">${open.map(leadCard).join("")}</div></div>
      ${done.length ? `<div class="lcv-lsec"><h4>${esc(L("Resolved"))} <em>${done.length}</em></h4><div class="lcv-lgrid">${done.map(leadCard).join("")}</div></div>` : ""}</div>`;
  }

  function renderLearned() {
    const groups = [...d.sessions].reverse().filter(s => s.learned.length);
    const total = groups.reduce((n, s) => n + s.learned.length, 0);
    return vhead(esc(L("LearnedCount", { n: total })), esc(L("Learned")))
      + `<div class="lcv-vbody scroll">${groups.map((s, i) => `<section class="lcv-kg ${i === 0 ? "first" : ""}"><div class="sh"><b>${s.number}</b><div>
        <button type="button" class="lcv-link big" data-session="${s.number}">${esc(s.title)}</button><small>${esc(formatDate(s.date))}</small></div></div>
        <ul class="lcv-learned">${s.learned.map(x => `<li>${x}</li>`).join("")}</ul></section>`).join("")}</div>`;
  }

  function highlight(text, q) {
    const safe = esc(text);
    if (!q) return safe;
    return safe.replace(new RegExp(`(${escRe(esc(q))})`, "gi"), "<mark>$1</mark>");
  }

  function snippet(text, q, size = 90) {
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return text.slice(0, size * 2);
    const from = Math.max(0, i - size);
    return `${from > 0 ? "…" : ""}${text.slice(from, i + q.length + size)}${i + q.length + size < text.length ? "…" : ""}`;
  }

  function renderSearch() {
    const q = state.query.trim();
    const has = t => t.toLowerCase().includes(q.toLowerCase());
    const sessions = d.sessions.filter(s => has(`${s.title} ${s.brief ?? ""} ${strip(s.recap)}`)).reverse();
    const people = Object.entries(d.people).filter(([k, p]) => has([p.name, ...(p.aliases ?? []), ...d.sessions.map(s => strip(s.notes?.[k] ?? ""))].join(" ")));
    const leads = leadsAll().filter(l => has(strip(l.html))).reverse();
    const learned = d.sessions.flatMap(s => s.learned.map(x => ({ s, text: strip(x) }))).filter(x => has(x.text)).reverse();
    const counts = { sessions: sessions.length, people: people.length, leads: leads.length, learned: learned.length };
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const type = state.searchType;
    const chips = `<div class="lcv-chips">${[["all", L("Everything"), total], ["sessions", L("Sessions"), counts.sessions], ["people", L("People"), counts.people],
      ["leads", L("Leads"), counts.leads], ["learned", L("Learned"), counts.learned]].map(([t, label, n]) =>
      `<button type="button" class="lcv-hb ${type === t ? "on" : ""}" data-stype="${t}">${esc(label)} ${n}</button>`).join("")}</div>`;
    const show = t => type === "all" || type === t;
    const groups = [];
    if (show("sessions") && sessions.length) groups.push(`<div class="lcv-sgrp"><h4>${esc(L("Sessions"))} <em>${sessions.length}</em></h4>${sessions.map(s => {
      const text = strip(s.recap);
      const n = (text.toLowerCase().match(new RegExp(escRe(q.toLowerCase()), "g")) ?? []).length;
      return `<button type="button" class="lcv-hit" data-session="${s.number}"><span class="num">${s.number}</span><span class="bd">
        <span class="tt">${highlight(s.title, q)} <small>${esc(formatDate(s.date))}${n ? ` · ${esc(L("Matches", { n }))}` : ""}</small></span>
        <span class="sn">${highlight(snippet(text, q), q)}</span></span></button>`;
    }).join("")}</div>`);
    if (show("people") && people.length) groups.push(`<div class="lcv-sgrp"><h4>${esc(L("People"))} <em>${people.length}</em></h4>${people.map(([k, p]) => {
      const note = strip(appearances(k).at(-1)?.notes?.[k] ?? "");
      return `<button type="button" class="lcv-hit" data-person="${esc(k)}">${avatar(p, "small")}<span class="bd"><span class="tt">${highlight(p.name, q)}</span>
        <span class="one">${highlight(note, q)}</span></span></button>`;
    }).join("")}</div>`);
    if (show("leads") && leads.length) groups.push(`<div class="lcv-sgrp"><h4>${esc(L("Leads"))} <em>${leads.length}</em></h4>${leads.map(l =>
      `<button type="button" class="lcv-hit" data-session="${l.from}"><span class="gl">?</span><span class="bd"><span class="one it ${l.resolvedIn ? "st" : ""}">${highlight(strip(l.html), q)}</span>
      <span class="mt">${esc(l.resolvedIn ? L("ResolvedIn", { n: l.resolvedIn }) : L("Open"))} · ${esc(L("FromSession", { n: l.from }))}</span></span></button>`).join("")}</div>`);
    if (show("learned") && learned.length) groups.push(`<div class="lcv-sgrp"><h4>${esc(L("Learned"))} <em>${learned.length}</em></h4>${learned.map(x =>
      `<button type="button" class="lcv-hit" data-session="${x.s.number}"><span class="dm"></span><span class="bd"><span class="one">${highlight(x.text, q)}</span>
      <span class="mt">${esc(L("SessionTitle", { n: x.s.number, title: x.s.title }))}</span></span></button>`).join("")}</div>`);
    return vhead(esc(L("Results", { n: total })), `“${esc(q)}”`, chips)
      + `<div class="lcv-vbody scroll">${groups.length ? `<div class="lcv-sbody">${groups.join("")}</div>` : `<div class="lcv-empty">${esc(L("NoResults"))}</div>`}</div>`;
  }

  function render() {
    renderRail();
    const view = state.query.trim() ? "search" : state.view;
    const html = { session: renderSession, people: renderPeople, leads: renderLeads, learned: renderLearned, search: renderSearch }[view]();
    const v = $(".lcv-view");
    v.innerHTML = html;
    // "data-current", not "data-view": a container must never look like a button (clicks inside it).
    v.dataset.current = view;
    el.dataset.current = view;
  }

  function show(view, arg) {
    state.query = "";
    input.value = "";
    state.view = view;
    if (view === "session" && arg !== undefined) state.session = Number(arg);
    if (view === "people" && arg !== undefined) state.person = arg;
    render();
    $(".lcv-view .lcv-vbody")?.scrollTo?.(0, 0);
    $(".lcv-recap")?.scrollTo?.(0, 0);
  }

  /* ---------- events ---------- */
  el.addEventListener("click", event => {
    // Only buttons and links act; any other click (text, a fold's summary) is left alone.
    const t = event.target.closest("button, a");
    if (!t || t.disabled || !el.contains(t)) return;
    if (t.dataset.act === "close") return onClose?.();
    if (t.dataset.act === "replay") return onReplay?.(state.session);
    if (t.dataset.act === "portrait") return onPortrait?.(t.dataset.person);
    if (t.dataset.view) return show(t.dataset.view);
    if (t.dataset.filter) { state.peopleFilter = t.dataset.filter; return render(); }
    if (t.dataset.stype) { state.searchType = t.dataset.stype; return render(); }
    if (t.dataset.person) { event.preventDefault(); return show("people", t.dataset.person); }
    if (t.dataset.session) return show("session", t.dataset.session);
  });
  // A portrait that fails to load becomes the monogram.
  el.addEventListener("error", event => {
    const img = event.target;
    if (img?.tagName !== "IMG" || !img.closest(".lcv-av")) return;
    const av = img.closest(".lcv-av");
    const name = av.closest("[data-person]")?.dataset.person;
    av.classList.add("mono");
    av.textContent = initials(d.people[name]?.name ?? "?");
  }, true);
  el.addEventListener("change", event => {
    const box = event.target.closest("input[data-lead]");
    if (box) onResolve?.(box.dataset.lead, box.checked, state.session);
  });
  input.addEventListener("input", () => {
    state.query = input.value;
    state.searchType = "all";
    render();
  });
  const onKey = event => {
    if (!el.isConnected) return;
    if (keys !== "always" && !el.contains(document.activeElement) && !el.matches(":hover")) return;
    const typing = event.target.closest?.("input, textarea, select, [contenteditable]");
    if (event.key === "/" && !typing) { event.preventDefault(); input.focus(); return; }
    if (event.key === "Escape") {
      if (state.query) { state.query = ""; input.value = ""; render(); event.preventDefault(); event.stopPropagation(); }
      else if (onClose) { event.preventDefault(); event.stopPropagation(); onClose(); }
      return;
    }
    if (typing || state.view !== "session" || state.query) return;
    const i = d.sessions.findIndex(s => s.number === state.session);
    if (event.key === "ArrowLeft" && i > 0) show("session", d.sessions[i - 1].number);
    if (event.key === "ArrowRight" && i < d.sessions.length - 1) show("session", d.sessions[i + 1].number);
  };
  document.addEventListener("keydown", onKey);

  render();
  return {
    element: el,
    state,
    show,
    update(next) { d = next; render(); },
    destroy() { document.removeEventListener("keydown", onKey); el.remove(); }
  };
}
