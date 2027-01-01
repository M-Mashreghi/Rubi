/* Google Calendar: read-only list of the person's events, shown in the month calendar.
 * Two ways in, both read-only, and events are fetched straight from Google and never stored in Drive:
 *  - the calendar's secret iCal address (no sign-in, works in every browser; js/ical.js reads it), or
 *  - Google sign-in with its own calendar.readonly scope (needs the OAuth client ID in manifest.json). */
(function () {
	"use strict";
	const { $, el } = H;
	const SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
	const API = "https://www.googleapis.com/calendar/v3";
	const KEY = "hamyar_gcal";
	const ICAL_KEY = "rubi_ical_urls";
	const ICAL_ORIGIN = "https://calendar.google.com/*";
	const ICAL_COLORS = ["#4285f4", "#0b8043", "#e67c73", "#f6bf26", "#8e24aa", "#039be5"];
	const icsCache = new Map(); // url -> { at, text }
	const cache = new Map();
	const TTL = 10 * 60 * 1000;

	async function token(interactive) {
		const r = await Compat.identity.getAuthToken({ interactive, scopes: [SCOPE] });
		const tok = typeof r === "string" ? r : r && r.token;
		if (!tok) throw new Error("no-token");
		return tok;
	}
	async function get(url, retried = false) {
		const tok = await token(false);
		const res = await fetch(url, { headers: { Authorization: "Bearer " + tok } });
		if (res.status === 401 && !retried) {
			await Compat.identity.removeCachedAuthToken({ token: tok });
			return get(url, true);
		}
		if (!res.ok) throw new Error("Calendar " + res.status);
		return res.json();
	}
	const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

	function expand(ev, calColor) {
		const allDay = !!(ev.start && ev.start.date);
		const start = allDay ? new Date(ev.start.date + "T12:00") : new Date(ev.start.dateTime);
		const end = !ev.end ? new Date(start) : allDay ? new Date(ev.end.date + "T12:00") : new Date(ev.end.dateTime);
		if (allDay && ev.end) end.setDate(end.getDate() - 1); // end date is exclusive
		// Every day the event touches: a party from 21:00 to 2:00 is on both days, one that ends at midnight is not.
		const days = [dayKey(start)];
		const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
		while (d < end && days.length <= 62) {
			days.push(dayKey(d));
			d.setDate(d.getDate() + 1);
		}
		const tf = new Intl.DateTimeFormat(I18n.locale, { hour: "2-digit", minute: "2-digit" });
		return { title: ev.summary || "(—)", link: ev.htmlLink, allDay, start, end: allDay ? null : end, days, timeText: allDay ? "" : tf.format(start), color: calColor };
	}

	async function icalUrls() {
		return (await chrome.storage.local.get(ICAL_KEY))[ICAL_KEY] || [];
	}
	async function icsText(url) {
		const hit = icsCache.get(url);
		if (hit && Date.now() - hit.at < TTL) return hit.text;
		const res = await fetch(url, { credentials: "omit", cache: "no-store" });
		if (!res.ok) throw new Error("iCal " + res.status);
		const text = await res.text();
		if (!/BEGIN:VCALENDAR/.test(text)) throw new Error("iCal: not a calendar");
		icsCache.set(url, { at: Date.now(), text });
		return text;
	}
	const dayLink = (ev) => {
		const d = new Date(ev.start.dateTime || ev.start.date + "T12:00");
		return `https://calendar.google.com/calendar/r/day/${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
	};
	async function icalEvents(from, to) {
		const urls = await icalUrls();
		const lists = await Promise.allSettled(urls.map(async (u, i) => {
			const text = await icsText(u);
			return ICal.between(text, from, to).map((e) => ({ ...expand(e, ICAL_COLORS[i % ICAL_COLORS.length]), link: dayLink(e) }));
		}));
		// One calendar that can't be read doesn't hide the others.
		if (lists.every((r) => r.status === "rejected")) throw lists[0].reason;
		return lists.flatMap((r) => r.value || []);
	}
	async function oauthEvents(from, to) {
		const cals = await get(`${API}/users/me/calendarList?minAccessRole=reader&fields=items(id,selected,backgroundColor)`);
		const chosen = (cals.items || []).filter((c) => c.selected !== false).slice(0, 15);
		const q = `timeMin=${encodeURIComponent(from.toISOString())}&timeMax=${encodeURIComponent(to.toISOString())}&singleEvents=true&orderBy=startTime&maxResults=250&fields=items(summary,htmlLink,start,end,status)`;
		const lists = await Promise.all(chosen.map((c) => get(`${API}/calendars/${encodeURIComponent(c.id)}/events?${q}`).then((r) => (r.items || []).filter((e) => e.status !== "cancelled").map((e) => expand(e, c.backgroundColor))).catch(() => [])));
		return lists.flat();
	}

	const GCal = {
		async isOn() {
			const o = await chrome.storage.local.get([KEY, ICAL_KEY]);
			return !!o[KEY] || !!(o[ICAL_KEY] || []).length;
		},
		async events(from, to) {
			const k = from.toISOString() + to.toISOString();
			const hit = cache.get(k);
			if (hit && Date.now() - hit.at < TTL) return hit.list;
			// Only the connected ways in count, so a failed sign-in shows as a problem and not as an empty calendar.
			const jobs = [];
			if ((await icalUrls()).length) jobs.push(icalEvents(from, to));
			if ((await chrome.storage.local.get(KEY))[KEY]) jobs.push(oauthEvents(from, to));
			if (!jobs.length) return [];
			const parts = await Promise.allSettled(jobs);
			if (parts.every((p) => p.status === "rejected")) throw parts[0].reason;
			const list = parts.flatMap((p) => (p.status === "fulfilled" ? p.value : [])).sort((a, b) => a.start - b.start);
			if (parts.every((p) => p.status === "fulfilled")) cache.set(k, { at: Date.now(), list });
			return list;
		},
		/** Events by day ("yyyy-mm-dd") for a list of days, whole days included. fail: Google couldn't be read. */
		async byDay(days) {
			const map = {};
			if (!days.length || !(await GCal.isOn())) return { map, fail: false };
			const a = days[0], b = days[days.length - 1];
			const list = await GCal.events(new Date(a.getFullYear(), a.getMonth(), a.getDate()), new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1)).catch(() => null);
			for (const ev of list || []) for (const k of ev.days) (map[k] ||= []).push(ev);
			return { map, fail: !list };
		}
	};

	/** Adds a calendar from its secret iCal address. Returns the message to show (and ok). */
	GCal.addIcal = async function (raw) {
		const url = ICal.normalizeUrl(raw);
		if (!url) return { ok: false, msg: t("icalBad") };
		try {
			// Reading calendar.google.com needs the browser's OK once (asked only for that one site).
			const ok = chrome.permissions ? await chrome.permissions.request({ origins: [ICAL_ORIGIN] }).catch(() => false) : true;
			if (!ok) throw new Error(t("icalNoPerm"));
			icsCache.delete(url);
			await icsText(url);
			const urls = await icalUrls();
			if (!urls.includes(url)) await chrome.storage.local.set({ [ICAL_KEY]: [...urls, url] });
			return { ok: true, msg: t("icalOk") };
		} catch (e) {
			const m = String((e && e.message) || e);
			return { ok: false, msg: /iCal (401|403|404)/.test(m) ? t("icalDenied") : t("connectFailed", { msg: m.slice(0, 120) }) };
		}
	};
	const icalName = (u, i) => (icsCache.get(u) && ICal.name(icsCache.get(u).text)) || t("icalCal", { n: H.num(i + 1) });
	const oauthIsOn = async () => !!(await chrome.storage.local.get(KEY))[KEY];
	async function signIn() {
		await token(true);
		await chrome.storage.local.set({ [KEY]: true });
	}
	async function signOut() {
		try {
			await Compat.identity.removeCachedAuthToken({ token: await token(false) });
		} catch {}
		await chrome.storage.local.set({ [KEY]: false });
	}

	/* ---------- the connect card (Settings › Calendar & time, and the first-run setup) ---------- */
	const cards = new Set();
	// Every open copy of the card and the month calendar follow a change of the connection.
	function changed() {
		cache.clear();
		Cal.render();
		for (const c of cards) c.isConnected ? c.redraw() : cards.delete(c);
	}
	const logo = (src, size) => el("img", { src, alt: "", width: String(size), height: String(size) });
	GCal.card = function () {
		const box = el("div", { class: "gc-card" });
		let note = "", bad = false, linkOpen = null, typed = "";
		const say = (msg, isBad = false) => {
			note = msg;
			bad = isBad;
			const p = box.querySelector(".gc-msg");
			if (p) { p.textContent = msg; p.classList.toggle("error", isBad); }
		};
		const removeBtn = (run) => el("button", { type: "button", class: "gc-off", onclick: async () => { await run(); say(""); changed(); } }, t("disconnect"));
		box.redraw = async function () {
			const [oauthOn, urls] = [await oauthIsOn(), await icalUrls()];
			const canSignIn = !!(H.oauthReady && H.oauthReady()), on = oauthOn || urls.length > 0;
			// Names come from the files themselves; read the ones not seen yet, without holding up the card.
			const unread = urls.filter((u) => !icsCache.has(u));
			if (unread.length) Promise.allSettled(unread.map(icsText)).then((r) => r.some((x) => x.status === "fulfilled") && box.isConnected && box.redraw());
			const rows = [];
			if (oauthOn) rows.push(el("li", {}, el("span", { class: "gc-src" }, logo("icons/brands/google-com.svg", 18)), el("span", { class: "grow" }, el("strong", {}, t("gcByAccount")), el("small", { class: "muted gc-names", dir: "auto" })), removeBtn(signOut)));
			urls.forEach((u, i) => rows.push(el("li", {}, el("span", { class: "gc-src" }, el("i", { class: "ev-c", style: `background:${ICAL_COLORS[i % ICAL_COLORS.length]}` })),
				el("span", { class: "grow" }, el("strong", {}, el("bdi", {}, icalName(u, i))), el("small", { class: "muted" }, t("gcByLink"))),
				removeBtn(async () => { await chrome.storage.local.set({ [ICAL_KEY]: urls.filter((x) => x !== u) }); icsCache.delete(u); }))));

			const go = !oauthOn && canSignIn ? el("button", { type: "button", class: "gc-google", onclick: async () => {
				go.disabled = true;
				say(t("gcConnecting"));
				try {
					await signIn();
					say(t("icalOk"));
					changed();
				} catch (e) {
					say(H.oauthError(e), true);
					// Browsers without Google sign-in still have the link; show that way in.
					linkOpen = true;
					box.querySelector(".gc-link").open = true;
				}
				go.disabled = false;
			} }, logo("icons/brands/google-com.svg", 20), el("span", {}, t("gcConnect"))) : null;

			const url = el("input", { type: "url", class: "gc-url grow", dir: "ltr", autocomplete: "off", spellcheck: "false", placeholder: "https://calendar.google.com/calendar/ical/…/basic.ics", title: t("icalLabel"), "aria-label": t("icalLabel"), value: typed, oninput: (e) => (typed = e.target.value) });
			const add = el("button", { type: "button", class: "btn gc-add", onclick: async () => {
				add.disabled = true;
				say(t("gcConnecting"));
				const r = await GCal.addIcal(url.value);
				say(r.msg, !r.ok);
				add.disabled = false;
				if (r.ok) { typed = ""; linkOpen = false; changed(); }
			} }, t("icalAdd"));
			url.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add.click(); } });
			const link = el("details", { class: "gc-link", open: linkOpen ?? (!on && !canSignIn), ontoggle: (e) => (linkOpen = e.target.open) },
				el("summary", {}, el("span", {}, on ? "＋" : "🔗"), t(on ? "gcAddMore" : "gcLinkT")),
				on ? go : null,
				el("ol", { class: "gc-steps" },
					el("li", {}, t("gcStep1"), " ", el("a", { href: "https://calendar.google.com/calendar/r/settings", target: "_blank", rel: "noopener" }, t("gcOpenSettings") + " ↗")),
					el("li", {}, t("gcStep2")),
					el("li", {}, t("gcStep3"))),
				el("div", { class: "gc-row" }, url, add));

			box.classList.toggle("on", on);
			box.replaceChildren(...[
				el("div", { class: "gc-top" }, el("span", { class: "gc-logo" }, logo("icons/brands/calendar-google-com.svg", 34)),
					el("div", { class: "grow" }, el("strong", { class: "gc-title" }, t("gcal")), el("p", { class: "muted small" }, t("gcIntro"))),
					el("span", { class: "gc-state" }, t(on ? "gcStateOn" : "gcStateOff"))),
				rows.length ? el("ul", { class: "gc-list" }, ...rows) : null,
				on ? null : go,
				on ? null : el("ul", { class: "gc-facts" }, el("li", {}, "👁 " + t("gcRead")), el("li", {}, "🔒 " + t("gcDirect"))),
				go && !on ? el("div", { class: "gc-or" }, el("span", {}, t("gcOr"))) : null,
				link,
				el("div", { class: "gc-foot" }, el("p", { class: "gc-msg small" + (bad ? " error" : ""), role: "status" }, note),
					on ? el("button", { type: "button", class: "link-btn gc-refresh", onclick: async (e) => {
						e.target.disabled = true;
						icsCache.clear();
						cache.clear();
						await Cal.render();
						const now = new Date(), ok = await GCal.events(new Date(now.getFullYear(), now.getMonth(), now.getDate()), new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)).then(() => true, () => false);
						say(t(ok ? "gcRefreshed" : "gcalFail"), !ok);
						e.target.disabled = false;
					} }, "↻ " + t("gcRefresh")) : null)
			].filter(Boolean));
			if (oauthOn) get(`${API}/users/me/calendarList?minAccessRole=reader&fields=items(summary,selected)`).then((r) => {
				const names = box.querySelector(".gc-names");
				if (names) names.textContent = (r.items || []).filter((c) => c.selected !== false).slice(0, 15).map((c) => c.summary).join(" · ");
			}).catch(() => {});
		};
		cards.add(box);
		box.redraw();
		return box;
	};

	const home = GCal.card();
	$("gcalCard").replaceWith(home);
	home.id = "gcalCard";
	GCal.renderSettings = home.redraw;
	$("gcalOpenSet").addEventListener("click", () => H.settingsSection("calendar/google"));
	let lang = I18n.lang;
	H.onRefresh(() => {
		if (I18n.lang === lang) return;
		lang = I18n.lang;
		for (const c of cards) if (c.isConnected) c.redraw();
	});

	window.GCal = GCal;
})();
