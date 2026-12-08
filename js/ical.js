/* iCal (.ics) reader for Google Calendar's "secret address in iCal format".
 * Needs no Google sign-in: the person pastes the private link once and Rubi reads it directly.
 * Turns VEVENTs into the same shape the Google Calendar API gives ({summary, start, end}), with
 * repeating events (RRULE, EXDATE, RECURRENCE-ID) expanded inside the asked-for range.
 * Also runs under Node for tests (module.exports). */
(function (root) {
	"use strict";
	const DAY = 86400000;
	const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
	const pad = (n) => String(n).padStart(2, "0");

	function unfold(text) {
		return String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");
	}
	function unescape(v) {
		return v.replace(/\\([nN,;\\])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
	}
	function parseLine(line) {
		// NAME;PARAM=a;PARAM2="b:c":VALUE
		let i = 0, inQ = false;
		for (; i < line.length; i++) {
			const ch = line[i];
			if (ch === '"') inQ = !inQ;
			else if (ch === ":" && !inQ) break;
		}
		const head = line.slice(0, i), value = line.slice(i + 1);
		const parts = head.split(";");
		const params = {};
		for (const p of parts.slice(1)) {
			const eq = p.indexOf("=");
			if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
		}
		return { name: parts[0].toUpperCase(), params, value };
	}

	/* ---------- time zones ---------- */
	const fmts = new Map();
	function tzOffset(ms, tz) {
		let f = fmts.get(tz);
		if (!f) {
			f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
			fmts.set(tz, f);
		}
		const p = {};
		for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
		return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
	}
	// Wall-clock time in a zone -> instant (ms). Unknown or missing zone -> this computer's local time.
	function wallToMs(c, tz) {
		if (tz === "UTC") return Date.UTC(c.y, c.m - 1, c.d, c.h, c.mi, c.s);
		if (tz) {
			try {
				const guess = Date.UTC(c.y, c.m - 1, c.d, c.h, c.mi, c.s);
				let ms = guess - tzOffset(guess, tz);
				const o2 = tzOffset(ms, tz);
				ms = guess - o2;
				return ms;
			} catch { /* unknown zone name */ }
		}
		return new Date(c.y, c.m - 1, c.d, c.h, c.mi, c.s).getTime();
	}

	// DTSTART-like property -> { allDay, c (wall components), tz, ms }
	function parseTime(prop, calTz) {
		if (!prop) return null;
		const v = prop.value.trim();
		const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
		if (!m) return null;
		const c = { y: +m[1], m: +m[2], d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0) };
		if (prop.params.VALUE === "DATE" || !m[4]) return { allDay: true, c, tz: null, ms: Date.UTC(c.y, c.m - 1, c.d) };
		const tz = m[7] ? "UTC" : prop.params.TZID || calTz || null;
		return { allDay: false, c, tz, ms: wallToMs(c, tz) };
	}
	function parseDuration(v) {
		const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec((v || "").trim());
		if (!m) return null;
		const ms = (((+(m[2] || 0) * 7 + +(m[3] || 0)) * 24 + +(m[4] || 0)) * 60 + +(m[5] || 0)) * 60000 + +(m[6] || 0) * 1000;
		return m[1] === "-" ? -ms : ms;
	}

	/* ---------- parsing ---------- */
	function parse(text) {
		const lines = unfold(text);
		const events = [];
		let calTz = null, cur = null, depth = 0;
		for (const line of lines) {
			if (!line) continue;
			const p = parseLine(line);
			if (p.name === "BEGIN") {
				if (p.value === "VEVENT" && depth === 0) cur = { props: {}, multi: { EXDATE: [] } };
				else if (cur) depth++;
				continue;
			}
			if (p.name === "END") {
				if (cur && depth > 0) depth--;
				else if (p.value === "VEVENT" && cur) {
					events.push(cur);
					cur = null;
				}
				continue;
			}
			if (!cur) {
				if (p.name === "X-WR-TIMEZONE") calTz = p.value.trim();
				continue;
			}
			if (depth > 0) continue; // VALARM and friends
			if (p.name === "EXDATE") cur.multi.EXDATE.push(p);
			else if (!(p.name in cur.props)) cur.props[p.name] = p;
		}
		return events.map((e) => build(e, calTz)).filter(Boolean);
	}
	function build(e, calTz) {
		const P = e.props;
		const start = parseTime(P.DTSTART, calTz);
		if (!start) return null;
		let dur;
		const end = parseTime(P.DTEND, calTz);
		if (end) dur = end.ms - start.ms;
		else if (P.DURATION) dur = parseDuration(P.DURATION.value);
		if (dur == null || dur < 0) dur = start.allDay ? DAY : 0;
		const exdates = new Set();
		for (const x of e.multi.EXDATE)
			for (const v of x.value.split(",")) {
				const t = parseTime({ params: x.params, value: v }, start.tz || calTz);
				if (t) exdates.add(start.allDay ? dateKeyC(t.c) : t.ms);
			}
		const rid = P["RECURRENCE-ID"] ? parseTime(P["RECURRENCE-ID"], start.tz || calTz) : null;
		return {
			uid: P.UID ? P.UID.value.trim() : "",
			summary: P.SUMMARY ? unescape(P.SUMMARY.value).trim() : "",
			status: P.STATUS ? P.STATUS.value.trim().toUpperCase() : "",
			start, dur, rrule: P.RRULE ? parseRule(P.RRULE.value) : null, exdates,
			recurrenceId: rid ? (start.allDay || rid.allDay ? dateKeyC(rid.c) : rid.ms) : null,
		};
	}
	function parseRule(v) {
		const r = {};
		for (const part of v.split(";")) {
			const [k, val] = part.split("=");
			if (k && val != null) r[k.toUpperCase()] = val;
		}
		const nums = (s) => (s ? s.split(",").map(Number).filter((n) => !isNaN(n)) : null);
		return {
			freq: r.FREQ,
			interval: Math.max(1, +r.INTERVAL || 1),
			count: r.COUNT ? +r.COUNT : null,
			until: r.UNTIL ? parseTime({ params: {}, value: r.UNTIL }, "UTC") : null,
			byDay: r.BYDAY ? r.BYDAY.split(",").map((s) => { const m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(s.trim()); return m ? { n: m[1] ? +m[1] : 0, wd: WD[m[2]] } : null; }).filter(Boolean) : null,
			byMonthDay: nums(r.BYMONTHDAY),
			byMonth: nums(r.BYMONTH),
			bySetPos: nums(r.BYSETPOS),
			wkst: r.WKST && r.WKST in WD ? WD[r.WKST] : 1,
		};
	}

	/* ---------- repeating events ---------- */
	// Date-only arithmetic on UTC days so DST never shifts a day.
	const dnum = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / DAY);
	const fromDnum = (n) => { const d = new Date(n * DAY); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
	const wdOf = (n) => (((n + 4) % 7) + 7) % 7; // day 0 (1970-01-01) was a Thursday
	const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
	const dateKeyC = (c) => `${c.y}-${pad(c.m)}-${pad(c.d)}`;

	function daysInMonth(y, m, r, startD) {
		const last = dim(y, m);
		let out = [];
		if (r.byMonthDay) {
			for (const md of r.byMonthDay) {
				const d = md > 0 ? md : last + md + 1;
				if (d >= 1 && d <= last) out.push(dnum(y, m, d));
			}
		} else if (r.byDay) {
			for (const b of r.byDay) {
				const all = [];
				for (let d = 1; d <= last; d++) if (wdOf(dnum(y, m, d)) === b.wd) all.push(dnum(y, m, d));
				if (!b.n) out.push(...all);
				else { const x = b.n > 0 ? all[b.n - 1] : all[all.length + b.n]; if (x != null) out.push(x); }
			}
		} else if (startD <= last) out.push(dnum(y, m, startD));
		if (r.byDay && r.byMonthDay) out = out.filter((n) => r.byDay.some((b) => b.wd === wdOf(n)));
		return out;
	}
	function setPos(list, r) {
		list = [...new Set(list)].sort((a, b) => a - b);
		if (!r.bySetPos) return list;
		return r.bySetPos.map((p) => (p > 0 ? list[p - 1] : list[list.length + p])).filter((x) => x != null).sort((a, b) => a - b);
	}
	// Day numbers of every occurrence from the first, in order; calls visit(dayNumber) until it returns false.
	// minDay lets a rule without COUNT skip ahead instead of walking every day since it began.
	function eachDay(ev, visit, minDay) {
		const r = ev.rrule, s = ev.start.c;
		const d0 = dnum(s.y, s.m, s.d);
		let k0 = 0;
		if (r.count == null && minDay > d0) {
			if (r.freq === "DAILY") k0 = Math.max(0, Math.floor((minDay - d0) / r.interval) - 1);
			else if (r.freq === "WEEKLY") k0 = Math.max(0, Math.floor((minDay - d0) / (7 * r.interval)) - 1);
		}
		const okMonth = (n) => !r.byMonth || r.byMonth.includes(fromDnum(n).m);
		const okDay = (n) => !r.byDay || r.byDay.some((b) => b.wd === wdOf(n));
		for (let k = k0; k < k0 + 20000; k++) {
			let cands = [];
			if (r.freq === "DAILY") {
				const n = d0 + k * r.interval;
				if (okMonth(n) && okDay(n) && (!r.byMonthDay || r.byMonthDay.includes(fromDnum(n).d))) cands = [n];
			} else if (r.freq === "WEEKLY") {
				const ws = d0 - ((wdOf(d0) - r.wkst + 7) % 7) + k * 7 * r.interval;
				const wds = r.byDay ? r.byDay.map((b) => b.wd) : [wdOf(d0)];
				for (let i = 0; i < 7; i++) if (wds.includes(wdOf(ws + i)) && okMonth(ws + i)) cands.push(ws + i);
			} else if (r.freq === "MONTHLY") {
				const mm = s.m - 1 + k * r.interval, y = s.y + Math.floor(mm / 12), m = (mm % 12) + 1;
				if (!r.byMonth || r.byMonth.includes(m)) cands = daysInMonth(y, m, r, s.d);
			} else if (r.freq === "YEARLY") {
				const y = s.y + k * r.interval;
				for (const m of r.byMonth || [s.m]) cands.push(...(r.byMonthDay || r.byDay ? daysInMonth(y, m, r, s.d) : s.d <= dim(y, m) ? [dnum(y, m, s.d)] : []));
			} else return;
			for (const n of setPos(cands, r)) if (n >= d0 && visit(n) === false) return;
		}
	}
	function occurrences(ev, fromMs, toMs) {
		const out = [];
		const at = (n) => {
			const c = { ...fromDnum(n), h: ev.start.c.h, mi: ev.start.c.mi, s: ev.start.c.s };
			return ev.start.allDay ? { c, ms: Date.UTC(c.y, c.m - 1, c.d) } : { c, ms: wallToMs(c, ev.start.tz) };
		};
		const within = (ms) => ms + Math.max(ev.dur, 1) > fromMs && ms < toMs;
		if (!ev.rrule) {
			if (within(ev.start.allDay ? localMsOfDate(ev.start.c) : ev.start.ms)) out.push(ev.start);
			return out;
		}
		const r = ev.rrule;
		const untilMs = r.until ? (ev.start.allDay ? Date.UTC(r.until.c.y, r.until.c.m - 1, r.until.c.d) : r.until.ms) : Infinity;
		let n = 0;
		const minDay = Math.floor(fromMs / DAY) - Math.ceil(ev.dur / DAY) - 2;
		eachDay(ev, (dn) => {
			if (r.count == null && dn < minDay) return;
			const o = at(dn);
			if (o.ms > untilMs) return false;
			if (r.count != null && ++n > r.count) return false;
			const cmp = ev.start.allDay ? localMsOfDate(o.c) : o.ms;
			if (cmp >= toMs) return false;
			if (!ev.exdates.has(ev.start.allDay ? dateKeyC(o.c) : o.ms) && within(cmp)) out.push(o);
		}, minDay);
		return out;
	}
	const localMsOfDate = (c) => new Date(c.y, c.m - 1, c.d).getTime();

	/* Events between two Dates, in the Google Calendar API's shape: { summary, start:{date|dateTime}, end:{...} }. */
	function between(text, from, to) {
		const list = parse(text);
		const fromMs = +from, toMs = +to;
		const overrides = new Map(); // uid -> Map(recurrenceId -> event)
		for (const e of list) if (e.recurrenceId != null) {
			if (!overrides.has(e.uid)) overrides.set(e.uid, new Map());
			overrides.get(e.uid).set(e.recurrenceId, e);
		}
		const out = [];
		const push = (e, o) => {
			if (e.status === "CANCELLED") return;
			if (e.start.allDay) {
				const endN = dnum(o.c.y, o.c.m, o.c.d) + Math.max(1, Math.round(e.dur / DAY));
				out.push({ summary: e.summary, allDay: true, start: { date: dateKeyC(o.c) }, end: { date: dateKeyC(fromDnum(endN)) } });
			} else out.push({ summary: e.summary, allDay: false, start: { dateTime: new Date(o.ms).toISOString() }, end: { dateTime: new Date(o.ms + e.dur).toISOString() } });
		};
		for (const e of list) {
			if (e.recurrenceId != null) {
				for (const o of occurrences({ ...e, rrule: null }, fromMs, toMs)) push(e, o);
				continue;
			}
			const ov = overrides.get(e.uid);
			for (const o of occurrences(e, fromMs, toMs)) {
				const id = e.start.allDay ? dateKeyC(o.c) : o.ms;
				if (ov && ov.has(id)) continue; // the moved or changed copy is listed on its own
				push(e, o);
			}
		}
		return out.sort((a, b) => String(a.start.dateTime || a.start.date).localeCompare(String(b.start.dateTime || b.start.date)));
	}

	// Accepts Google's secret iCal link (also webcal://). Returns the https URL, or "" if it isn't one.
	function normalizeUrl(s) {
		s = String(s || "").trim().replace(/^webcals?:\/\//i, "https://");
		try {
			const u = new URL(s);
			if (u.protocol !== "https:" || u.hostname !== "calendar.google.com" || !/\/calendar\/ical\//.test(u.pathname)) return "";
			return u.href;
		} catch { return ""; }
	}
	// The calendar's own name, from X-WR-CALNAME.
	function name(text) {
		const m = /^X-WR-CALNAME:(.*)$/m.exec(unfold(text).join("\n"));
		return m ? unescape(m[1]).trim() : "";
	}

	const ICal = { parse, between, normalizeUrl, name };
	if (typeof module !== "undefined" && module.exports) module.exports = ICal;
	else root.ICal = ICal;
})(typeof globalThis !== "undefined" ? globalThis : this);
