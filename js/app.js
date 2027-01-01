(function () {
	"use strict";
	const $ = (id) => document.getElementById(id);
	const el = (tag, attrs = {}, ...children) => {
		const n = document.createElement(tag);
		for (const [k, v] of Object.entries(attrs)) {
			if (v == null || v === false) continue;
			if (k === "class") n.className = v;
			else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
			else if (v === true) n.setAttribute(k, "");
			else if (v !== false && v != null) n.setAttribute(k, v);
		}
		for (const c of children) if (c != null) n.append(c);
		return n;
	};
	const nf = (opts) => new Intl.NumberFormat(I18n.locale, opts);
	const num = (n, opts) => nf(opts).format(n);
	const setting = (k, def) => {
		const v = Store.get().settings[k];
		return v === undefined ? def : v;
	};
	const WIDGETS = ["calendar", "weather", "rates", "prayer", "daily", "tools", "habits", "expenses", "sounds", "alerts", "snippets", "pomodoro", "focusStats", "care", "goals", "journal", "worldclock", "football", "trip", "history"];
	const widgetOn = (w) => (setting("widgets", {}) || {})[w] !== false;

	/* ---------- shared helpers for the widget scripts ---------- */
	const changeHandlers = new Set();
	window.H = { $, el, num, setting, widgetOn, onRefresh: (fn) => changeHandlers.add(fn) };

	/** A typed amount as a number: Persian and Arabic digits, and either way of writing ("1,200.50", "1.200,50", "12,5"). */
	H.parseNum = (raw) => {
		let s = String(raw ?? "").replace(/[۰-۹]/g, (c) => "۰۱۲۳۴۵۶۷۸۹".indexOf(c)).replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c))
			.replace(/[\s٬،'’]/g, "").replace(/٫/g, ".");
		const comma = s.lastIndexOf(","), dot = s.lastIndexOf(".");
		if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
		// One comma with two digits after it is a decimal comma; groups of three are thousands.
		else if (comma >= 0) s = /^[+-]?\d{1,3}(,\d{3})+$/.test(s) && !/^[+-]?0,/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
		else if (/^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(s) || (I18n.lang === "de" && /^[+-]?[1-9]\d{0,2}\.\d{3}$/.test(s))) s = s.replace(/\./g, "");
		return s === "" ? NaN : Number(s);
	};

	// Number boxes take only 0-9, so digits typed on a Persian or Arabic keyboard are turned into those.
	document.addEventListener("beforeinput", (e) => {
		if (!e.data || !/[۰-۹٠-٩٫]/.test(e.data) || !e.target.matches?.('input[type="number"]')) return;
		e.preventDefault();
		document.execCommand("insertText", false, e.data.replace(/[۰-۹٠-٩]/g, (c) => (c.charCodeAt(0) & 15) % 10).replace(/٫/g, "."));
	});

	/* ---------- what is on top ----------
	 * While a modal dialog is open, only the things inside it can be clicked. So messages and menus are put inside
	 * the dialog on top, and shown in the browser's top layer, where nothing covers or cuts them. */
	const toastEl = $("toast"); // it moves from dialog to dialog, so it is kept here and not looked up again
	const openedDialogs = [];
	const nativeShowModal = HTMLDialogElement.prototype.showModal;
	HTMLDialogElement.prototype.showModal = function () {
		nativeShowModal.call(this);
		const i = openedDialogs.indexOf(this);
		if (i >= 0) openedDialogs.splice(i, 1);
		openedDialogs.push(this);
		if (!toastEl.hidden) raiseToast();
	};
	const topDialog = () => openedDialogs.findLast((d) => d.open && d.isConnected) || document.body;
	function raise(node) {
		const home = topDialog();
		if (node.parentNode !== home) home.append(node);
		if (!node.showPopover) return;
		node.popover = "manual";
		if (!node.matches(":popover-open")) node.showPopover();
	}
	document.addEventListener("close", () => { closeMenu(); if (!toastEl.hidden) raiseToast(); }, true);
	// A dialog that draws itself again throws out everything in it; a message on screen comes back.
	const redrawn = new MutationObserver(() => !toastEl.hidden && !toastEl.isConnected && raiseToast());
	function raiseToast() {
		raise(toastEl);
		redrawn.disconnect();
		redrawn.observe(toastEl.parentNode, { childList: true });
	}

	/** May a window open by itself now (weekly summary, celebration, what's new)? Not over another window or the tour,
	 * and not in front of someone who is writing: what they type or the Enter they press would go to the wrong place. */
	let lastInput = 0;
	for (const ev of ["keydown", "input", "pointerdown"]) document.addEventListener(ev, () => (lastInput = Date.now()), { capture: true, passive: true });
	H.mayInterrupt = () => {
		const a = document.activeElement;
		const writing = a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && !/^(checkbox|radio|range|button|file)$/.test(a.type) && a.value;
		return document.visibilityState === "visible" && !writing && Date.now() - lastInput > 4000 && !menuEl
			&& !document.querySelector("dialog[open], #celebrate, #breathe") && !(H.tourOpen && H.tourOpen()) && !document.documentElement.classList.contains("focus-on");
	};

	/* ---------- toast ---------- */
	let toastTimer;
	const hideToast = () => {
		toastEl.hidden = true;
		redrawn.disconnect();
		document.body.append(toastEl);
	};
	function toast(msg, action) {
		toastEl.replaceChildren(el("span", {}, msg));
		if (action) toastEl.append(el("button", { class: "link-btn", type: "button", onclick: () => { hideToast(); action.run(); } }, action.label || t("undo")));
		toastEl.hidden = false;
		raiseToast();
		clearTimeout(toastTimer);
		// Long messages stay long enough to be read.
		toastTimer = setTimeout(hideToast, action ? 6000 : Math.max(3000, String(msg).length * 70));
	}
	H.toast = toast;

	/* ---------- popup menus (tile ⋯, engine picker, side panel tools) ---------- */
	let menuEl = null;
	function closeMenu() {
		if (menuEl) menuEl.remove();
		menuEl = null;
	}
	// items: [{label, icon, run, danger, sub: [...items], active}] or "-" for a divider.
	function menu(anchor, items, opts = {}) {
		closeMenu();
		const build = (list) =>
			el("div", { class: "menu", role: "menu" }, ...list.map((it) =>
				it === "-" ? el("hr", {}) :
				el("div", { class: "menu-item-wrap" + (it.sub ? " has-sub" : "") },
					el("button", { type: "button", role: "menuitem", class: "menu-item" + (it.danger ? " danger" : "") + (it.active ? " active" : ""), onclick: it.sub ? (e) => e.currentTarget.parentNode.classList.toggle("open") : () => { closeMenu(); it.run(); } },
						el("span", { class: "mi-icon" }, it.icon || ""), el("span", { class: "mi-label", dir: "auto" }, it.label), it.sub ? el("span", { class: "mi-arrow" }, "‹") : null),
					it.sub ? build(it.sub) : null)));
		menuEl = build(items);
		menuEl.classList.add("menu-root");
		if (opts.className) menuEl.classList.add(opts.className);
		raise(menuEl);
		const r = anchor.getBoundingClientRect(), m = menuEl.getBoundingClientRect();
		let top = r.bottom + 6, left = document.dir === "rtl" ? r.right - m.width : r.left;
		if (top + m.height > innerHeight - 8) top = Math.max(8, r.top - m.height - 6);
		left = Math.min(Math.max(8, left), innerWidth - m.width - 8);
		menuEl.style.top = top + "px";
		menuEl.style.left = left + "px";
		menuEl.querySelector(".menu-item").focus();
	}
	document.addEventListener("pointerdown", (e) => menuEl && !menuEl.contains(e.target) && !e.target.closest("[data-menu-open]") && closeMenu());
	document.addEventListener("keydown", (e) => e.key === "Escape" && menuEl && (closeMenu(), e.preventDefault(), e.stopPropagation()), true);
	window.addEventListener("resize", closeMenu);
	window.addEventListener("blur", closeMenu);
	H.menu = menu;
	H.closeMenu = closeMenu;

	/* ---------- dates (all three calendars) ---------- */
	// Builds "weekday day month year" for any calendar; Chrome's own ordering for fa-persian is odd.
	function fmtDate(d, cal, withWeekday = true) {
		const f = new Intl.DateTimeFormat(`${I18n.locale}-u-ca-${cal}`, { weekday: withWeekday ? "long" : undefined, day: "numeric", month: "long", year: "numeric" });
		if (I18n.lang !== "fa") return f.format(d);
		const p = {};
		for (const x of f.formatToParts(d)) p[x.type] = x.value;
		return [p.weekday, p.day, p.month, p.year, cal === "islamic-umalqura" ? "ق" : ""].filter(Boolean).join(" ");
	}
	H.fmtDate = fmtDate;
	const CALS = ["persian", "gregory", "islamic-umalqura"];
	H.calOrder = () => {
		const main = setting("calendar", I18n.lang === "fa" ? "persian" : "gregory");
		return [main, ...CALS.filter((c) => c !== main)];
	};

	/* ---------- clock & greeting ---------- */
	function tick() {
		const d = new Date();
		$("time").textContent = new Intl.DateTimeFormat(I18n.locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
		const [main, second] = H.calOrder();
		$("date").textContent = `${fmtDate(d, main)} · ${fmtDate(d, second, false)}`;
		const dp = {};
		for (const x of new Intl.DateTimeFormat(`${I18n.locale}-u-ca-${main}`, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).formatToParts(d)) dp[x.type] = x.value;
		$("dateShort").textContent = `${dp.weekday} ${dp.day} ${dp.month}`;
		$("dateYear").textContent = dp.year + (main === "islamic-umalqura" && I18n.lang === "fa" ? " ق" : "");
		const h = d.getHours();
		const part = t(h < 5 ? "gNight" : h < 12 ? "gMorning" : h < 17 ? "gDay" : h < 21 ? "gEvening" : "gNight");
		const name = setting("name", "");
		const bd = setting("birthday", "");
		const bdToday = bd && bd.date && window.EvCore && EvCore.matches({ date: bd.date, repeat: "yearly", cal: bd.cal || "gregory" }, new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12));
		$("greeting").textContent = bdToday ? t(name ? "happyBirthdayName" : "happyBirthday", { name }) : name ? t("greetName", { part, name }) : part;
		$("greeting").classList.toggle("bday", !!bdToday);
	}

	/* ---------- search ---------- */
	const ENGINES = {
		google: ["Google", "https://www.google.com/search?q=", "https://www.google.com/search?tbm=isch&q="],
		bing: ["Bing", "https://www.bing.com/search?q=", "https://www.bing.com/images/search?q="],
		duckduckgo: ["DuckDuckGo", "https://duckduckgo.com/?q=", "https://duckduckgo.com/?ia=images&iax=images&q="],
		brave: ["Brave", "https://search.brave.com/search?q=", "https://search.brave.com/images?q="],
		yandex: ["Yandex", "https://yandex.com/search/?text=", "https://yandex.com/images/search?text="]
	};
	const engine = () => ENGINES[setting("engine", "google")] || ENGINES.google;
	H.ENGINES = ENGINES;
	// A web address: http(s)://…, localhost, an IP address, or a name that ends in letters (so "3.14" is a search).
	function isUrl(q) {
		if (/^https?:\/\/\S+$/i.test(q)) return true;
		const m = /^([^\s/?#:]+)(:\d{1,5})?([/?#]\S*)?$/.exec(q);
		if (!m) return false;
		if (/^localhost$/i.test(m[1])) return true;
		if (/^\d{1,3}(\.\d{1,3}){3}$/.test(m[1])) return m[1].split(".").every((n) => n <= 255);
		return /^(?:[\p{L}\p{N}_-]+\.)+(?:\p{L}{2,}|xn--[a-z0-9-]+)$/iu.test(m[1]);
	}
	// Search history stays on this device only, and only when turned on in Settings.
	const HIST = "hamyar_search_hist";
	const hist = () => {
		try {
			return JSON.parse(localStorage.getItem(HIST) || "[]");
		} catch {
			return [];
		}
	};
	const saveHist = (h) => {
		try {
			localStorage.setItem(HIST, JSON.stringify(h.slice(0, 30)));
		} catch {}
	};
	function go(q) {
		if (!q) return;
		if (setting("searchHistory", false)) saveHist([q, ...hist().filter((x) => x !== q)]);
		location.href = isUrl(q) ? (/^https?:\/\//i.test(q) ? q : "https://" + q) : engine()[1] + encodeURIComponent(q);
	}
	$("searchForm").addEventListener("submit", (e) => {
		e.preventDefault();
		go($("searchInput").value.trim());
	});
	let histSel = -1, typed = ""; // typed: what the person wrote, while the arrow keys show other searches in the box
	function renderHist() {
		const q = (histSel >= 0 ? typed : $("searchInput").value).trim().toLowerCase();
		const list = setting("searchHistory", false) ? hist().filter((x) => !q || x.toLowerCase().includes(q)).slice(0, 8) : [];
		const ul = $("searchHist");
		ul.hidden = !list.length || document.activeElement !== $("searchInput");
		histSel = Math.min(histSel, list.length - 1);
		ul.replaceChildren(...list.map((x, i) => el("li", { role: "option", class: i === histSel ? "sel" : null, "aria-selected": String(i === histSel) },
			el("button", { type: "button", class: "hist-q", dir: "auto", onmousedown: (e) => { e.preventDefault(); go(x); } }, "🕘 ", x),
			el("button", { type: "button", class: "hist-x", title: t("delete"), "aria-label": t("delete"), onmousedown: (e) => { e.preventDefault(); saveHist(hist().filter((y) => y !== x)); renderHist(); } }, "✕")
		)));
		return list;
	}
	$("searchInput").addEventListener("focus", renderHist);
	$("searchInput").addEventListener("input", () => { histSel = -1; renderHist(); });
	$("searchInput").addEventListener("blur", () => setTimeout(() => ($("searchHist").hidden = true), 100));
	$("searchInput").addEventListener("keydown", (e) => {
		if (e.key === "Escape") {
			// The first Escape closes the list; the next one clears the box, as the browser does.
			if (!$("searchHist").hidden) { e.preventDefault(); $("searchHist").hidden = true; }
			return;
		}
		if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
		const list = renderHist();
		if (list.length) {
			e.preventDefault();
			if (histSel < 0) typed = $("searchInput").value;
			if (e.key === "ArrowDown") histSel = histSel + 1 >= list.length ? -1 : histSel + 1;
			else histSel = histSel - 1 < -1 ? list.length - 1 : histSel - 1;
			$("searchInput").value = histSel >= 0 ? list[histSel] : typed;
			renderHist();
		}
	});

	// Image search: upload to Google Lens, or search by image link / keyword.
	$("imageBtn").addEventListener("click", () => { $("imageUrl").value = ""; $("imageDialog").showModal(); });
	$("imageClose").addEventListener("click", () => $("imageDialog").close());
	$("lensFile").addEventListener("change", () => {
		if (!$("lensFile").files.length) return;
		$("lensUpload").submit();
		$("imageDialog").close();
		setTimeout(() => ($("lensFile").value = ""), 1000);
	});
	const dz = $("lensUpload");
	dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("over"); });
	dz.addEventListener("dragleave", () => dz.classList.remove("over"));
	dz.addEventListener("drop", (e) => {
		e.preventDefault();
		dz.classList.remove("over");
		const f = [...(e.dataTransfer.files || [])].find((x) => x.type.startsWith("image/"));
		if (!f) return;
		const dt = new DataTransfer();
		dt.items.add(f);
		$("lensFile").files = dt.files;
		$("lensFile").dispatchEvent(new Event("change"));
	});
	$("imageUrlForm").addEventListener("submit", (e) => {
		e.preventDefault();
		const v = $("imageUrl").value.trim();
		if (!v) return;
		const url = /^https?:\/\//i.test(v) ? "https://lens.google.com/uploadbyurl?url=" + encodeURIComponent(v) : engine()[2] + encodeURIComponent(v);
		$("imageDialog").close();
		location.href = url;
	});

	// Voice search (Chrome's speech recognition). The new-tab page can't show the microphone prompt itself,
	// so the first time we open a small page that asks for it.
	const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
	$("voiceBtn").hidden = !Rec;
	let rec = null;
	const voiceStatus = (msg) => { $("voiceStatus").textContent = msg || ""; $("voiceStatus").hidden = !msg; };
	$("voiceBtn").addEventListener("click", () => {
		if (rec) return rec.stop();
		rec = new Rec();
		rec.lang = I18n.locale === "en-GB" ? "en-US" : I18n.locale;
		rec.interimResults = true;
		rec.onstart = () => { $("voiceBtn").classList.add("on"); voiceStatus(t("listening")); };
		rec.onresult = (e) => {
			const r = [...e.results].map((x) => x[0].transcript).join("");
			$("searchInput").value = r;
			if (e.results[e.results.length - 1].isFinal) go(r.trim());
		};
		rec.onerror = (e) => {
			if (e.error === "not-allowed" || e.error === "service-not-allowed") {
				voiceStatus(t("micNeeded"));
				chrome.tabs.create({ url: chrome.runtime.getURL("mic.html") });
			} else voiceStatus(e.error === "no-speech" ? t("noSpeech") : t("voiceError"));
		};
		rec.onend = () => { $("voiceBtn").classList.remove("on"); rec = null; setTimeout(() => $("voiceStatus").textContent === t("listening") && voiceStatus(""), 50); };
		try {
			rec.start();
		} catch {
			rec = null;
		}
	});

	/* ---------- bookmarks ---------- */
	const favicon = (url) => Compat.favicon(url, 64);
	function normalizeUrl(raw) {
		const s = raw.trim();
		// "example.com:8080" has no scheme either, so look for "://".
		const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
		const u = new URL(full ? s : "https://" + s);
		if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("protocol");
		// A name without a dot (a device at home, like http://nas) is fine when it is written in full.
		if (!full && !/[.:]/.test(u.hostname) && u.hostname !== "localhost") throw new Error("host");
		return u.toString();
	}
	let editingBm = null;
	let bmKind = "bookmark";
	const folders = () => Store.list("folder");
	// Folders can sit inside folders: a folder's own "folder" field is its parent.
	const alive = (id) => { const f = id && Store.get().items[id]; return !!(f && !f.deleted); };
	const parentOf = (x) => (alive(x.folder) ? x.folder : "");
	function descendants(id) {
		const out = new Set([id]);
		let grew = true;
		while (grew) {
			grew = false;
			for (const f of folders()) if (!out.has(f.id) && out.has(f.folder)) { out.add(f.id); grew = true; }
		}
		return out;
	}
	// Folders as "Parent / Child" labels for pickers, leaving out a folder and everything under it.
	function folderOptions(skip) {
		const bad = skip ? descendants(skip) : new Set();
		const path = (f) => { const p = []; let x = f, n = 0; while (x && n++ < 12) { p.unshift((x.emoji ? x.emoji + " " : "") + x.title); x = alive(x.folder) ? Store.get().items[x.folder] : null; } return p.join(" / "); };
		return folders().filter((f) => !bad.has(f.id)).map((f) => ({ id: f.id, label: path(f), f })).sort((a, b) => a.label.localeCompare(b.label));
	}
	const childrenOf = (id) => [...Store.list("bookmark").filter((x) => x.folder === id), ...folders().filter((x) => x.folder === id)].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt - b.createdAt);
	function renderBmKind() {
		document.querySelectorAll("#bmKind .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.kind === bmKind));
		document.querySelectorAll("#bmDialog .bm-only").forEach((n) => (n.hidden = bmKind === "folder"));
		$("bmFolderLabel").textContent = t(bmKind === "folder" ? "parentFolder" : "kFolder");
		$("bmUrl").required = bmKind === "bookmark";
		$("bmDialogTitle").textContent = t(editingBm ? (bmKind === "folder" ? "editFolder" : "editShortcut") : bmKind === "folder" ? "newFolder" : "newShortcut");
	}
	function openBmDialog(bm, folderId = "", kind = "bookmark") {
		editingBm = bm || null;
		bmKind = bm ? bm.type : kind;
		$("bmKind").hidden = !!bm;
		$("bmName").value = bm ? bm.title : "";
		$("bmUrl").value = bm && bm.url ? bm.url : "";
		$("bmEmoji").value = bm && bm.emoji ? bm.emoji : "";
		$("bmFolder").replaceChildren(el("option", { value: "" }, t("noFolder")), ...folderOptions(bm && bm.type === "folder" ? bm.id : null).map((o) => el("option", { value: o.id }, o.label)));
		$("bmFolder").value = bm ? parentOf(bm) : folderId;
		$("bmDelete").hidden = !bm;
		$("bmImport").hidden = !!bm;
		$("bmError").hidden = true;
		renderBmKind();
		$("bmDialog").showModal();
		$(bm || bmKind === "folder" ? "bmName" : "bmUrl").focus();
	}
	document.querySelectorAll("#bmKind .seg-btn").forEach((b) => b.addEventListener("click", () => { bmKind = b.dataset.kind; renderBmKind(); }));
	$("bmForm").addEventListener("submit", (e) => {
		const emoji = $("bmEmoji").value.trim();
		const bad = (key, field) => {
			e.preventDefault();
			$("bmError").textContent = t(key);
			$("bmError").hidden = false;
			$(field).focus();
		};
		if (bmKind === "folder") {
			const title = $("bmName").value.trim();
			if (!title) return bad("needName", "bmName");
			const parent = $("bmFolder").value || "";
			if (editingBm && alive(editingBm.id)) Store.update(editingBm.id, { title, emoji, folder: descendants(editingBm.id).has(parent) ? "" : parent });
			else Store.add("folder", { title, emoji: emoji || "📁", folder: parent, order: Store.list("bookmark").length + folders().length });
			if (editingBm && openFolderId === editingBm.id) renderFolder();
			return;
		}
		let url;
		try {
			url = normalizeUrl($("bmUrl").value);
		} catch {
			return bad("invalidUrl", "bmUrl");
		}
		const title = $("bmName").value.trim() || new URL(url).hostname.replace(/^www\./, "");
		const folder = $("bmFolder").value || "";
		// The shortcut being edited may have been deleted in another tab meanwhile; then it is saved as a new one.
		if (editingBm && alive(editingBm.id)) Store.update(editingBm.id, { title, url, emoji, folder });
		else Store.add("bookmark", { title, url, emoji, folder });
	});
	$("bmUrl").addEventListener("blur", () => {
		if ($("bmName").value.trim()) return;
		try {
			$("bmName").value = new URL(normalizeUrl($("bmUrl").value)).hostname.replace(/^www\./, "").split(".")[0];
		} catch {}
	});
	$("bmDelete").addEventListener("click", () => {
		if (!editingBm) return;
		const snap = { ...editingBm };
		delete snap.id;
		$("bmDialog").close();
		if (snap.type === "folder") {
			// What was inside a deleted folder (shortcuts and folders) moves up one level.
			const up = parentOf(editingBm);
			const inside = childrenOf(editingBm.id);
			if (openFolderId === editingBm.id) {
				if (up) openFolderId = up;
				else if ($("folderDialog").open) $("folderDialog").close();
			}
			Store.batch(() => {
				inside.forEach((x) => Store.update(x.id, { folder: up }));
				Store.remove(editingBm.id);
			});
			toast(t("folderDeleted"), { run: () => Store.batch(() => { const f = Store.add("folder", snap); inside.forEach((x) => Store.update(x.id, { folder: f.id })); }) });
		} else {
			Store.remove(editingBm.id);
			toast(t("shortcutDeleted"), { run: () => Store.add("bookmark", snap) });
		}
	});

	// A folder's face: a tidy 2×2 grid of what is inside (always four cells, so it looks balanced),
	// with "+N" in the last cell when there is more. An empty folder shows its own emoji.
	function folderPreview(item, inside, cls = "") {
		if (!inside.length) return el("span", { class: "bm-icon folder-icon empty " + cls }, el("span", { class: "fold-emoji" }, item.emoji || "📁"));
		const more = inside.length > 4 ? inside.length - 3 : 0;
		const cells = inside.slice(0, more ? 3 : 4).map((b) => el("span", { class: "fcell" }, b.type === "folder" || b.emoji ? el("span", { class: "mini-emoji" }, b.emoji || "📁") : Brands.img(b.url, b.title, 16)));
		if (more) cells.push(el("span", { class: "fcell more" }, "+" + more));
		while (cells.length < 4) cells.push(el("span", { class: "fcell blank" }));
		return el("span", { class: "bm-icon folder-icon " + cls }, ...cells);
	}
	// Main grid holds shortcuts outside folders plus the folders; both share one order.
	let dragId = null;
	function tile(item, siblings) {
		const isFolder = item.type === "folder";
		const inside = isFolder ? childrenOf(item.id) : [];
		const icon = isFolder
			? folderPreview(item, inside)
			: el("span", { class: "bm-icon" }, item.emoji ? el("span", { class: "bm-emoji" }, item.emoji) : Brands.img(item.url, item.title, 28));
		const main = isFolder
			? el("button", { type: "button", class: "bm-open", onclick: () => openFolder(item.id) }, icon, el("span", { class: "bm-name", dir: "auto" }, item.title))
			: el("a", { href: item.url, title: item.url, onclick: () => bmClick(item), onauxclick: (e) => e.button === 1 && bmClick(item) }, icon, el("span", { class: "bm-name", dir: "auto" }, item.title));
		return el(
			"li",
			{
				class: "bm",
				"data-id": item.id,
				draggable: "true",
				ondragstart: () => (dragId = item.id),
				ondragend: () => (dragId = null),
				oncontextmenu: (e) => { e.preventDefault(); tileMenu(e.currentTarget.querySelector(".bm-edit"), item); },
				ondragover: (e) => e.preventDefault(),
				ondrop: (e) => {
					e.preventDefault();
					if (!dragId || dragId === item.id) return;
					const dragged = Store.get().items[dragId];
					// Dropping a shortcut or another folder on a folder moves it into the folder.
					if (isFolder && dragged && dragged.type === "bookmark") return Store.update(dragId, { folder: item.id });
					if (isFolder && dragged && dragged.type === "folder" && !descendants(dragId).has(item.id)) return Store.update(dragId, { folder: item.id });
					const all = siblings();
					const from = all.findIndex((x) => x.id === dragId), to = all.findIndex((x) => x.id === item.id);
					if (from < 0 || to < 0) return;
					// It takes the place of the tile it was dropped on, whichever side it came from.
					const [moved] = all.splice(from, 1);
					all.splice(to, 0, moved);
					Store.batch(() => all.forEach((x, i) => x.order !== i && Store.update(x.id, { order: i })));
				}
			},
			main,
			el("button", { class: "bm-edit", type: "button", "data-menu-open": true, "aria-haspopup": "menu", "aria-label": t("moreOptions") + " " + item.title, title: t("moreOptions"), onclick: (e) => { e.preventDefault(); tileMenu(e.currentTarget, item); } }, "⋯")
		);
	}
	function tileMenu(anchor, item) {
		if (item.type === "folder") {
			const fMove = [{ icon: "", label: t("noFolder"), active: !parentOf(item), run: () => Store.update(item.id, { folder: "" }) }, ...folderOptions(item.id).map((o) => ({ icon: "", label: o.label, active: item.folder === o.id, run: () => Store.update(item.id, { folder: o.id }) }))];
			return menu(anchor, [
				{ icon: "📂", label: t("open"), run: () => openFolder(item.id) },
				{ icon: "↗", label: t("openAllTabs"), run: () => Store.list("bookmark").filter((x) => x.folder === item.id).forEach((b) => chrome.tabs.create({ url: b.url, active: false })) },
				{ icon: "✎", label: t("edit"), run: () => openBmDialog(item) },
				{ icon: "📁", label: t("moveTo"), sub: fMove },
				"-",
				{ icon: "🗑", label: t("delete"), danger: true, run: () => { openBmDialog(item); $("bmDelete").click(); } }
			]);
		}
		const moveTo = [{ icon: "", label: t("noFolder"), active: !item.folder, run: () => Store.update(item.id, { folder: "" }) }, ...folderOptions(null).map((o) => ({ icon: "", label: o.label, active: item.folder === o.id, run: () => Store.update(item.id, { folder: o.id }) }))];
		menu(anchor, [
			{ icon: "↗", label: t("open"), run: () => (location.href = item.url) },
			{ icon: "⧉", label: t("openNewTab"), run: () => chrome.tabs.create({ url: item.url, active: false }) },
			{ icon: "✎", label: t("edit"), run: () => openBmDialog(item) },
			{ icon: "📁", label: t("moveTo"), sub: moveTo },
			{ icon: "🔗", label: t("copyLink"), run: async () => { try { await navigator.clipboard.writeText(item.url); toast(t("copied")); } catch {} } },
			"-",
			{ icon: "🗑", label: t("delete"), danger: true, run: () => { const snap = { ...item }; delete snap.id; Store.remove(item.id); toast(t("shortcutDeleted"), { run: () => Store.add("bookmark", snap) }); } }
		]);
	}
	/* Smart shortcuts: count clicks per part of the day (kept on this device) and, when turned on,
	 * show the shortcuts used most at this time of day first. Folders count their shortcuts' clicks. */
	const BM_CLICKS = "kamyar_bm_clicks";
	const bucket = (h = new Date().getHours()) => (h >= 5 && h < 12 ? "m" : h >= 12 && h < 17 ? "a" : h >= 17 && h < 23 ? "e" : "n");
	const readClicks = () => { try { return JSON.parse(localStorage.getItem(BM_CLICKS) || "{}"); } catch { return {}; } };
	function bmClick(item) {
		const c = readClicks();
		const b = bucket();
		const r = (c[item.id] ||= {});
		r[b] = (r[b] || 0) + 1;
		r.last = Date.now();
		if (item.folder) { const f = (c[item.folder] ||= {}); f[b] = (f[b] || 0) + 1; }
		try { localStorage.setItem(BM_CLICKS, JSON.stringify(c)); } catch {}
	}
	function smartSort(list) {
		const c = readClicks(), b = bucket();
		// This part of the day counts most; the rest of the day a little, so new habits still show.
		const score = (x) => { const r = c[x.id] || {}; return (r[b] || 0) * 3 + ["m", "a", "e", "n"].reduce((s, k) => s + (r[k] || 0), 0) * 0.5; };
		return list.map((x, i) => [x, score(x), i]).sort((p, q) => q[1] - p[1] || p[2] - q[2]).map((p) => p[0]);
	}
	const topItems = () => [...Store.list("bookmark"), ...folders()].filter((x) => !parentOf(x)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt - b.createdAt);
	function renderBookmarks() {
		const list = setting("smartBm", false) ? smartSort(topItems()) : topItems();
		const items = list.map((x) => tile(x, topItems));
		items.push(el("li", { class: "bm" }, el("button", { class: "bm-add", type: "button", onclick: () => openBmDialog() }, el("span", { class: "bm-icon" }, "+"), el("span", { class: "bm-name" }, t("add")))));
		$("bookmarkList").replaceChildren(...items);
		if (openFolderId) renderFolder();
	}
	let openFolderId = null;
	function openFolder(id) {
		openFolderId = id;
		renderFolder();
		const dlg = $("folderDialog");
		if (dlg.open) return;
		// The folder grows out of its own tile, so it is clear which folder opened.
		const tileEl = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
		dlg.showModal();
		if (tileEl && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
			const a = tileEl.getBoundingClientRect(), b = dlg.getBoundingClientRect();
			const dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
			dlg.animate([{ transform: `translate(${dx}px, ${dy}px) scale(.15)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
		}
	}
	function renderFolder() {
		const f = Store.get().items[openFolderId];
		if (!f || f.deleted) return $("folderDialog").open && $("folderDialog").close();
		// Breadcrumb: Main / Parent / This folder; each part opens that level.
		const trail = [];
		for (let x = f, n = 0; x && n < 12; n++, x = alive(x.folder) ? Store.get().items[x.folder] : null) trail.unshift(x);
		$("folderTitle").replaceChildren(...trail.flatMap((x, i) => [
			i ? el("span", { class: "crumb-sep" }, " / ") : "",
			i < trail.length - 1 ? el("button", { type: "button", class: "crumb", onclick: () => openFolder(x.id) }, (x.emoji ? x.emoji + " " : "") + x.title) : el("span", {}, x.title)
		]));
		$("folderBack").hidden = !parentOf(f);
		const id = openFolderId;
		const inside = () => childrenOf(id);
		$("folderFace").replaceChildren(folderPreview(f, inside(), "big"));
		const nIn = inside().length;
		$("folderCount").textContent = nIn ? t(nIn === 1 ? "folderCount1" : "folderCount", { n: num(nIn) }) : t("folderEmpty");
		const items = inside().map((x) => tile(x, inside));
		items.push(el("li", { class: "bm" }, el("button", { class: "bm-add", type: "button", onclick: () => openBmDialog(null, id) }, el("span", { class: "bm-icon" }, "+"), el("span", { class: "bm-name" }, t("add")))));
		$("folderList").replaceChildren(...items);
	}
	H.openBmDialog = openBmDialog;
	H.openNote = (id) => openNote(id);
	$("folderClose").addEventListener("click", () => $("folderDialog").close());
	$("folderBack").addEventListener("click", () => { const f = Store.get().items[openFolderId]; if (f && parentOf(f)) openFolder(f.folder); });
	$("folderDialog").addEventListener("close", () => (openFolderId = null));
	$("folderEdit").addEventListener("click", () => openBmDialog(Store.get().items[openFolderId]));

	/* Import sites from browsers: this browser's bookmarks and most-visited sites (asks for permission first),
	 * the shortcuts on Chrome's, Edge's or Firefox's own new-tab page (a short snippet run there copies them),
	 * or a bookmarks file that any browser can export. Nothing leaves this computer. */
	let ibItems = [];
	const ibPicked = new Set();
	const { isFirefox: isFx, isEdge } = Compat;
	const NTP_URL = isFx ? "about:home" : isEdge ? "edge://newtab" : "chrome://new-tab-page";
	// Runs in the console of the browser's own new-tab page: finds the shortcut tiles (also inside shadow DOM)
	// and copies them as JSON. It reads only the links on that page.
	const NTP_SNIPPET = `(() => {
  const TILE = /most-?visited|top-?sites?|tile|quick-?links?|shortcut|speed-?dial/i;
  const all = [], seen = new Set();
  const isTile = (n) => { for (let x = n, i = 0; x && i < 12; i++) { if (TILE.test((x.tagName || "") + " " + (x.id || "") + " " + (typeof x.className === "string" ? x.className : ""))) return true; x = x.parentNode || x.host; } return false; };
  const walk = (root) => root.querySelectorAll("*").forEach((n) => {
    if (n.shadowRoot) walk(n.shadowRoot);
    if (n.tagName === "A" && /^https?:/.test(n.href) && !seen.has(n.href)) {
      seen.add(n.href);
      all.push({ title: (n.getAttribute("aria-label") || n.title || n.innerText || "").trim().replace(/\\s+/g, " ").slice(0, 80), url: n.href, tile: isTile(n) });
    }
  });
  walk(document);
  const tiles = all.filter((x) => x.tile);
  const sites = (tiles.length ? tiles : all).map(({ title, url }) => ({ title, url }));
  copy(JSON.stringify({ source: "newtab", sites }));
  console.log(sites.length + " shortcuts copied. Paste them in Rubi.");
})();`;
	const clean = (u) => String(u || "").replace(/\/$/, "");
	function renderIb() {
		const q = $("ibFilter").value.trim().toLowerCase();
		const have = new Set(Store.list("bookmark").map((b) => clean(b.url)));
		const rows = [];
		let group = null;
		$("ibFilter").hidden = !ibItems.length;
		for (const it of ibItems) {
			if (q && !(it.title + " " + it.url).toLowerCase().includes(q)) continue;
			if (it.group !== group) {
				group = it.group;
				const inGroup = ibItems.filter((x) => x.group === group && !have.has(clean(x.url)));
				rows.push(el("div", { class: "ib-group" }, el("span", { class: "grow" }, it.group),
					inGroup.length > 1 ? el("button", { type: "button", class: "link-btn small", onclick: () => { const on = !inGroup.every((x) => ibPicked.has(x.url)); inGroup.forEach((x) => (on ? ibPicked.add(x.url) : ibPicked.delete(x.url))); renderIb(); } }, t("ibAll")) : ""));
			}
			const exists = have.has(clean(it.url));
			rows.push(el("label", { class: "ib-row" + (exists ? " exists" : "") },
				el("input", { type: "checkbox", disabled: exists, checked: ibPicked.has(it.url), onchange: (e) => { e.target.checked ? ibPicked.add(it.url) : ibPicked.delete(it.url); ibCount(); } }),
				el("img", { src: favicon(it.url), alt: "", width: "16", height: "16", loading: "lazy" }),
				el("span", { class: "ib-t", dir: "auto" }, it.title || it.url),
				el("span", { class: "ib-u", dir: "ltr" }, it.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 48))
			));
			if (rows.length > 600) break;
		}
		$("ibList").hidden = !ibItems.length;
		$("ibList").replaceChildren(...(rows.length ? rows : [el("p", { class: "muted small" }, t("nothingFound"))]));
		ibCount();
	}
	function ibCount() {
		$("ibCount").textContent = ibPicked.size ? t("nSelected", { n: num(ibPicked.size) }) : "";
		$("ibAdd").disabled = !ibPicked.size;
	}
	/** Add found sites to the list; the new-tab shortcuts are picked straight away, since that is what people move. */
	function ibAddItems(list, pick) {
		const have = new Set(Store.list("bookmark").map((b) => clean(b.url)));
		let n = 0;
		for (const it of list) {
			if (!it.url || !/^https?:\/\//i.test(it.url)) continue;
			if (ibItems.some((x) => x.url === it.url && x.group === it.group)) continue;
			ibItems.push(it);
			n++;
			if (pick && !have.has(clean(it.url))) ibPicked.add(it.url);
		}
		// keep the groups together, in the order they came
		const order = [...new Set(ibItems.map((x) => x.group))];
		ibItems.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
		renderIb();
		return n;
	}
	async function ibFromBrowser() {
		let ok = false;
		try { ok = await chrome.permissions.request({ permissions: ["bookmarks", "topSites"] }); } catch {}
		if (!ok) return toast(t("needPermission"));
		const list = [];
		try {
			// Firefox can also give the sites pinned on its own new-tab page
			const top = isFx ? await browser.topSites.get({ includePinned: true, includeSearchShortcuts: false, limit: 40 }) : await chrome.topSites.get();
			for (const s of top) list.push({ group: t(isFx ? "ntpShortcuts" : "mostVisited"), title: s.title, url: s.url, folder: "" });
		} catch {}
		try {
			const walk = (nodes, path, top) => {
				for (const n of nodes) {
					if (n.url && /^https?:/.test(n.url)) list.push({ group: path || t("browserBookmarks"), title: n.title, url: n.url, folder: top ? "" : path.split(" / ").pop() });
					// the bookmarks bar / toolbar keeps its sites at the top level; other folders become Rubi folders
					if (n.children) {
						const bar = n.folderType === "bookmarks-bar" || n.id === "1" || n.id === "toolbar_____";
						const named = n.title && n.parentId && n.parentId !== "0" && n.parentId !== "root________";
						walk(n.children, named ? (path ? path + " / " : "") + n.title : path, bar || (!named && top));
					}
				}
			};
			walk(await chrome.bookmarks.getTree(), "", true);
		} catch {}
		if (!ibAddItems(list, false)) toast(t("nothingFound"));
	}
	/** Sites from a pasted snippet result, a JSON list, a bookmarks HTML file, or plain links. */
	function ibParse(text, group) {
		text = String(text || "").trim();
		if (!text) return [];
		if (/^[[{]/.test(text)) {
			try {
				const j = JSON.parse(text);
				const arr = Array.isArray(j) ? j : j.sites || j.shortcuts || j.topSites || j.links || [];
				return arr.map((x) => (typeof x === "string" ? { url: x } : x)).filter((x) => x && x.url).map((x) => ({ group, title: String(x.title || x.name || x.label || ""), url: String(x.url), folder: "" }));
			} catch {}
		}
		if (/<a\s[^>]*href/i.test(text)) {
			const doc = new DOMParser().parseFromString(text, "text/html");
			return [...doc.querySelectorAll("a[href]")].map((a) => {
				// the folder is the nearest <DL> whose heading is not the toolbar
				const names = [];
				for (let x = a.parentElement; x; x = x.parentElement) {
					if (x.tagName !== "DL") continue;
					const h = x.previousElementSibling;
					if (h && h.tagName === "H3" && !h.hasAttribute("personal_toolbar_folder")) names.unshift(h.textContent.trim());
				}
				return { group: names.length ? group + " / " + names.join(" / ") : group, title: a.textContent.trim(), url: a.getAttribute("href"), folder: names.pop() || "" };
			});
		}
		return (text.match(/https?:\/\/[^\s"'<>]+/g) || []).map((url) => ({ group, title: "", url, folder: "" }));
	}
	function openIb() {
		ibItems = [];
		ibPicked.clear();
		$("ibFilter").value = "";
		$("ibNtp").hidden = true;
		$("ibNtpPaste").value = "";
		document.querySelectorAll(".ib-chip").forEach((c) => c.classList.remove("on"));
		renderIb();
		$("importBmDialog").showModal();
		// if the permission was given before, show this browser's sites straight away
		chrome.permissions?.contains?.({ permissions: ["bookmarks", "topSites"] }).then((has) => { if (has && !ibItems.length) { $("importBmDialog").querySelector('[data-src="browser"]').classList.add("on"); ibFromBrowser(); } }).catch(() => {});
	}
	H.openBrowserImport = openIb;
	$("ibNtpCode").value = NTP_SNIPPET;
	$("ibNtpUrl").textContent = NTP_URL;
	const copyBtn = (id, text) => $(id).addEventListener("click", async () => {
		try { await navigator.clipboard.writeText(text()); } catch { return; }
		const b = $(id), was = b.textContent;
		b.textContent = t("copied");
		setTimeout(() => (b.textContent = was), 1800);
	});
	copyBtn("ibNtpCopy", () => NTP_SNIPPET);
	copyBtn("ibNtpUrlCopy", () => NTP_URL);
	document.querySelectorAll(".ib-chip").forEach((c) => c.addEventListener("click", (e) => {
		const src = c.dataset.src;
		if (src === "file" && e.target.tagName === "INPUT") return;
		document.querySelectorAll(".ib-chip").forEach((x) => x.classList.toggle("on", x === c));
		$("ibNtp").hidden = src !== "ntp";
		if (src === "browser") ibFromBrowser();
		if (src === "ntp") $("ibNtpPaste").focus();
	}));
	$("ibNtpPaste").addEventListener("input", () => {
		const found = ibParse($("ibNtpPaste").value, t("ntpShortcuts"));
		if (!found.length) return;
		const n = ibAddItems(found, true);
		$("ibNtpPaste").value = "";
		$("ibNtp").hidden = true;
		toast(t("ibFound", { n: num(n || found.length) }));
	});
	$("ibFile").addEventListener("change", async (e) => {
		const f = e.target.files[0];
		e.target.value = "";
		if (!f) return;
		const found = ibParse(await f.text(), t("bookmarksFile"));
		if (!found.length) return toast(t("ibNoneInFile"));
		ibAddItems(found, false);
		toast(t("ibFound", { n: num(found.length) }));
	});
	$("bmImport").addEventListener("click", () => { $("bmDialog").close(); openIb(); });
	$("browsersBtn").addEventListener("click", () => { $("settingsDialog").close(); openIb(); });
	$("ibFilter").addEventListener("input", renderIb);
	// Enter in the filter box only filters; it must not add what is picked and close the window.
	$("ibFilter").addEventListener("keydown", (e) => e.key === "Enter" && e.preventDefault());
	$("importBmDialog").querySelector("form").addEventListener("submit", () => Store.batch(() => {
		const picked = ibItems.filter((it, i, a) => ibPicked.has(it.url) && a.findIndex((x) => x.url === it.url) === i);
		const folderIds = {};
		let order = Math.max(0, ...topItems().map((x) => x.order ?? 0)) + 1;
		picked.forEach((it) => {
			let folder = "";
			if (it.folder) folder = folderIds[it.folder] ||= (folders().find((f) => f.title === it.folder) || Store.add("folder", { title: it.folder.slice(0, 40), emoji: "📁" })).id;
			let title = it.title;
			try { title ||= new URL(it.url).hostname.replace(/^www\./, ""); } catch {}
			Store.add("bookmark", { title: (title || it.url).slice(0, 60), url: it.url, folder, ...(folder ? {} : { order: order++ }) });
		});
		// (the message waits until the window has closed)
		if (picked.length) setTimeout(() => toast(t("addedN", { n: num(picked.length) })));
	}));

	/* ---------- notes ---------- */
	let openNoteId = null;
	let noteSaveTimer = null;
	function openNote(id) {
		const n = Store.get().items[id];
		if (!n) return;
		openNoteId = id;
		$("noteTitleInput").value = n.title || "";
		$("noteBodyInput").value = n.body || "";
		$("noteSaved").textContent = "";
		$("noteDialog").showModal();
		$(n.body ? "noteBodyInput" : "noteTitleInput").focus();
	}
	function saveNoteSoon() {
		clearTimeout(noteSaveTimer);
		$("noteSaved").textContent = "…";
		noteSaveTimer = setTimeout(saveNoteNow, 400);
	}
	function saveNoteNow() {
		clearTimeout(noteSaveTimer);
		if (!openNoteId) return;
		const n = Store.get().items[openNoteId];
		const title = $("noteTitleInput").value, body = $("noteBodyInput").value;
		if (n && !n.deleted) {
			if (n.title !== title || n.body !== body) Store.update(openNoteId, { title, body });
		} else if ((title + body).trim()) openNoteId = Store.add("note", { title, body }).id; // deleted elsewhere while being written here
		$("noteSaved").textContent = t("saved");
	}
	$("noteTitleInput").addEventListener("input", saveNoteSoon);
	$("noteBodyInput").addEventListener("input", saveNoteSoon);
	// Enter in the title goes on to the text.
	$("noteTitleInput").addEventListener("keydown", (e) => {
		if (e.key !== "Enter" || e.isComposing) return;
		e.preventDefault();
		$("noteBodyInput").focus();
	});
	$("noteDialog").addEventListener("close", () => {
		saveNoteNow();
		const n = openNoteId && Store.get().items[openNoteId];
		if (n && !n.deleted && !(n.title || "").trim() && !(n.body || "").trim()) Store.remove(n.id);
		openNoteId = null;
	});
	$("newNote").addEventListener("click", () => openNote(Store.add("note", { title: "", body: "" }).id));
	$("deleteNote").addEventListener("click", () => {
		const n = Store.get().items[openNoteId];
		if (!n) return;
		const snap = { ...n, title: $("noteTitleInput").value, body: $("noteBodyInput").value };
		openNoteId = null;
		Store.remove(n.id);
		$("noteDialog").close();
		toast(t("noteDeleted"), { run: () => Store.add("note", { title: snap.title, body: snap.body, pinned: snap.pinned }) });
	});
	$("noteSearch").addEventListener("input", () => renderNotes());
	function renderNotes() {
		const q = $("noteSearch").value.trim().toLowerCase();
		const when = new Intl.DateTimeFormat(`${I18n.locale}-u-ca-${H.calOrder()[0]}`, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
		const notes = Store.list("note")
			.filter((n) => (n.title || "").trim() || (n.body || "").trim())
			.filter((n) => !q || (n.title + " " + n.body).toLowerCase().includes(q))
			.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt);
		const rows = notes.map((n) => {
			const title = (n.title || "").trim();
			const body = (n.body || "").trim();
			return el(
				"li",
				{ class: "note" + (n.pinned ? " pinned" : "") },
				el(
					"button",
					{ class: "note-open", type: "button", onclick: () => openNote(n.id) },
					el("strong", { dir: "auto" }, title || body.split("\n")[0].slice(0, 60)),
					el("span", { class: "note-snippet", dir: "auto" }, (title ? body : body.split("\n").slice(1).join(" ")).slice(0, 120)),
					el("span", { class: "muted small" }, when.format(new Date(n.updatedAt)))
				),
				el("button", { class: "icon-btn small pin", type: "button", "aria-pressed": String(!!n.pinned), title: t(n.pinned ? "unpin" : "pin"), "aria-label": t("pin"), onclick: () => Store.update(n.id, { pinned: !n.pinned }) }, "📌")
			);
		});
		if (!rows.length) rows.push(el("li", { class: "empty" }, t(q ? "notesNoMatch" : "notesEmpty")));
		$("noteList").replaceChildren(...rows);
	}

	/* ---------- settings ---------- */
	function applyTheme() {
		try {
			localStorage.setItem("hamyar_font", setting("font", "vazir"));
		} catch {}
		Themes.apply(setting("theme", "dark"), setting("accent", ""));
	}
	// "Day & night" switches by the clock, so check it every minute.
	setInterval(() => setting("theme", "dark") === "daynight" && applyTheme(), 60000);
	Themes.rotate().catch(() => {});
	function renderThemeGrid() {
		const cur = setting("theme", "dark");
		$("themeGrid").replaceChildren(
			...Themes.list.map((th) => {
				const prev = th.id === "auto" || th.id === "daynight"
					? el("span", { class: "tp tp-auto" + (th.id === "daynight" ? " tp-dn" : "") }, th.id === "daynight" ? el("em", {}, "☀️", el("span", {}, "🌙")) : "")
					: el("span", { class: "tp", style: `background:${th.bg}` }, el("i", { style: `background:${th.surface};border-color:${th.border}` }), el("b", { style: `background:${th.accent}` }));
				return el("button", { type: "button", class: "theme-card", role: "radio", "aria-checked": String(th.id === cur), title: th.names[I18n.lang] || th.names.en, onclick: () => { Store.setSetting("theme", th.id); renderThemeGrid(); } }, prev, el("span", { class: "tn" }, th.names[I18n.lang] || th.names.en));
			})
		);
		const acc = setting("accent", "");
		$("accentInput").value = acc || (Themes.byId[cur] || Themes.byId.auto).accent;
		$("accentReset").hidden = !acc;
		$("wallRemove").hidden = !Themes.hasWall();
		$("wallDimRow").hidden = !(Themes.hasWall() || Themes.hasVideo());
		$("wallDim").value = Themes.dim();
		$("boxAlphaNoWall").hidden = Themes.hasWall() || Themes.hasVideo();
		drawBoxAlpha();
		renderWalls();
	}
	$("accentInput").addEventListener("change", (e) => { Store.setSetting("accent", e.target.value); renderThemeGrid(); });
	$("accentReset").addEventListener("click", () => { Store.setSetting("accent", ""); renderThemeGrid(); });
	// A picture can be too big for the browser's storage; say so instead of showing nothing.
	async function useWall(id) {
		const ok = await Themes.useWall(id).catch(() => false);
		if (!ok) toast(t("wallTooBig"));
		return ok;
	}
	async function renderWalls() {
		let list = await Themes.walls().catch(() => []);
		// A wallpaper chosen before collections existed joins the collection.
		if (!list.length && Themes.hasWall() && !/^([bc]-|bing$)/.test(String(Themes.activeWall() || ""))) {
			try {
				const id = await Themes.addWall(localStorage.getItem("hamyar_wall"));
				localStorage.setItem("hamyar_wall_id", id);
				list = await Themes.walls();
			} catch {}
		}
		const active = Themes.hasWall() ? Themes.activeWall() : null;
		const set = Themes.wallSet();
		// The ✓ in the corner puts a picture in the rotation set (or takes it out).
		const setBtn = (id) => el("button", { type: "button", class: "wall-set" + (set.includes(id) ? " on" : ""), "aria-pressed": String(set.includes(id)), title: t("slideToggle"), "aria-label": t("slideToggle"), onclick: () => slideToggle(id) }, "✓");
		const thumb = (w, src, extra = {}) => el("div", { class: "wall-th" + (w.id === active ? " on" : "") + (set.includes(w.id) ? " in-set" : "") },
			el("button", { type: "button", class: "wall-pick", "aria-pressed": String(w.id === active), title: extra.title || t("useWallpaper"), onclick: extra.pick || (async () => { await useWall(w.id); renderThemeGrid(); }) }, el("img", { src, alt: "", loading: "lazy" })),
			extra.noSet ? null : setBtn(w.id),
			extra.badge ? el("span", { class: "wall-badge" }, extra.badge) : null,
			extra.del || null);
		$("colorWalls").replaceChildren(...Themes.colors().map((w) => el("div", { class: "wall-th color" + (w.id === active ? " on" : "") },
			el("button", { type: "button", class: "wall-pick", "aria-pressed": String(w.id === active), title: t("useWallpaper"), onclick: async () => { if (await useWall(w.id)) Store.setSetting("wallBuiltin", w.id); renderThemeGrid(); } }, el("img", { src: w.thumb, alt: "" })))));
		$("builtinWalls").replaceChildren(...Themes.BUILTIN.map((w) => thumb(w, w.thumb, { pick: async () => { if (await useWall(w.id)) Store.setSetting("wallBuiltin", w.id); renderThemeGrid(); } })));
		$("wallGrid").replaceChildren(
			...list.map((w) => thumb(w, w.data, { del: el("button", { type: "button", class: "wall-x", title: t("delete"), "aria-label": t("delete"), onclick: async () => {
				await Themes.removeWall(w.id);
				if (set.includes(w.id)) Themes.toggleInSet(w.id, false);
				if (w.id === active) {
					const rest = await Themes.walls();
					if (rest.length) await useWall(rest[0].id);
					else Themes.setWallpaper(null);
				}
				renderThemeGrid();
			} }, "✕") })),
			el("button", { type: "button", class: "wall-add", title: t("addPictures"), onclick: () => $("wallInput").click() }, "+", el("small", {}, t("addPictures")))
		);
		await renderBing(thumb, active);
		$("wallRotate").value = Themes.rotation();
		$("wallOrder").value = Themes.order();
		$("slideInfo").textContent = set.length ? t("slideCount").replace("{n}", num(set.length)) : t("slideNone");
		$("slideInfo").classList.toggle("muted", !set.length);
		$("slideClear").hidden = !set.length;
		$("slideMine").hidden = !list.length;
	}
	/* Bing picture of the day: today's one is a live choice that changes by itself every day;
	 * the earlier days can be saved into "My pictures". */
	async function renderBing(thumb, active) {
		const allowed = await Themes.bingAllowed();
		const rec = allowed ? await Themes.getBing() : null;
		const items = [];
		if (rec) {
			items.push(thumb({ id: "bing" }, rec.data, { badge: t("bingToday"), title: rec.title || t("bingToday") }));
			for (const b of Themes.bingList().slice(1)) {
				items.push(thumb({ id: "bing-" + b.key }, Themes.BING + b.urlbase + "_320x180.jpg", { noSet: true, title: (b.title || "") + " · " + t("bingSave"), pick: async () => {
					const id = await Themes.saveBing(b.urlbase).catch(() => null);
					if (!id) return toast(t("bingFailed"));
					await useWall(id);
					toast(t("bingSaved"));
					renderThemeGrid();
				} }));
			}
		} else {
			items.push(el("button", { type: "button", class: "wall-add bing-add", onclick: async () => {
				if (!(await Themes.bingAsk())) return toast(t("needPermission"));
				const r = await Themes.bingRefresh(true).catch(() => null);
				if (!r) return toast(t("bingFailed"));
				await useWall("bing");
				renderThemeGrid();
			} }, el("span", { class: "bing-ic" }, "🌄"), el("small", {}, t("bingOn"))));
		}
		$("bingWalls").replaceChildren(...items);
		const cr = $("bingCredit");
		cr.hidden = !rec;
		if (rec) cr.replaceChildren("📷 ", rec.link && /^https:\/\//.test(rec.link) ? el("a", { href: rec.link, target: "_blank", rel: "noopener" }, rec.title || rec.copyright) : (rec.title || ""), rec.copyright ? el("span", {}, " · " + rec.copyright) : null);
		// Look for today's picture in the background; draw again if a new one came.
		if (allowed && !renderBing.busy) {
			renderBing.busy = true;
			Themes.bingRefresh().then((n) => { if (n && rec && n.key !== rec.key) renderThemeGrid(); }).catch(() => {}).finally(() => { renderBing.busy = false; });
		}
	}
	async function slideToggle(id) {
		const was = Themes.wallSet();
		const s = Themes.toggleInSet(id, !was.includes(id));
		// The first picture of a set: turn the rotation on (each new tab) and show something from the set.
		if (s.length && Themes.rotation() === "off") Themes.rotation("tab");
		if (s.length === 1 && was.length === 0 && Themes.activeWall() !== id) await useWall(id);
		renderThemeGrid();
	}
	$("wallOrder").addEventListener("change", (e) => Themes.order(e.target.value));
	$("slideMine").addEventListener("click", async () => {
		const own = (await Themes.walls()).map((w) => w.id);
		Themes.setWallSet([...Themes.wallSet(), ...own]);
		if (Themes.rotation() === "off") Themes.rotation("tab");
		renderThemeGrid();
	});
	$("slideBuiltin").addEventListener("click", () => {
		Themes.setWallSet([...Themes.wallSet(), ...Themes.BUILTIN.map((w) => w.id)]);
		if (Themes.rotation() === "off") Themes.rotation("tab");
		renderThemeGrid();
	});
	$("slideClear").addEventListener("click", () => { Themes.setWallSet([]); renderThemeGrid(); });
	$("wallRemove").addEventListener("click", () => {
		Themes.setWallpaper(null);
		localStorage.removeItem("hamyar_wall_id");
		Themes.setWallSet([]);
		Themes.rotation("off");
		Store.setSetting("wallBuiltin", "");
		renderThemeGrid();
	});
	$("wallInput").addEventListener("change", async (e) => {
		const files = [...e.target.files];
		e.target.value = "";
		let first = null, bad = 0;
		for (const f of files) {
			try {
				const id = await Themes.addWall(await Themes.readWallpaper(f));
				first ||= id;
			} catch {
				bad++;
			}
		}
		if (first && !(await Themes.useWall(first))) toast(t("wallTooBig"));
		if (bad) toast(t("wallBad"));
		renderThemeGrid();
	});
	$("wallRotate").addEventListener("change", (e) => Themes.rotation(e.target.value));
	$("fontSelect").addEventListener("change", (e) => Store.setSetting("font", e.target.value));
	$("weekStartSelect").addEventListener("change", (e) => Store.setSetting("weekStart", e.target.value));
	$("searchHistChk").addEventListener("change", (e) => { Store.setSetting("searchHistory", e.target.checked); if (!e.target.checked) saveHist([]); });
	$("clearHist").addEventListener("click", () => { saveHist([]); toast(t("historyCleared")); });
	$("wallDim").addEventListener("input", (e) => Themes.setDim(Number(e.target.value)));
	function drawBoxAlpha() {
		const [a, h] = Themes.boxAlpha();
		$("boxAlpha").value = a;
		$("boxAlphaH").value = h;
		$("boxAlphaOut").textContent = num(a) + (I18n.lang === "fa" ? "٪" : "%");
		$("boxAlphaHOut").textContent = num(h) + (I18n.lang === "fa" ? "٪" : "%");
	}
	$("boxAlpha").addEventListener("input", (e) => { Themes.setBoxAlpha(Number(e.target.value), null); drawBoxAlpha(); });
	$("boxAlphaH").addEventListener("input", (e) => { Themes.setBoxAlpha(null, Number(e.target.value)); drawBoxAlpha(); });
	$("boxAlphaReset").addEventListener("click", () => { Themes.setBoxAlpha(60, 85); drawBoxAlpha(); });
	// The box opacity and a ready-made wallpaper choice also travel with the data (Drive / Chrome Sync).
	const saveAlpha = () => Store.setSetting("boxAlpha", Themes.boxAlpha());
	$("boxAlpha").addEventListener("change", saveAlpha);
	$("boxAlphaH").addEventListener("change", saveAlpha);
	$("boxAlphaReset").addEventListener("click", saveAlpha);
	H.onRefresh(() => {
		const ba = setting("boxAlpha", null);
		if (Array.isArray(ba) && String(ba) !== String(Themes.boxAlpha())) Themes.setBoxAlpha(ba[0], ba[1]);
		const wb = setting("wallBuiltin", "");
		const localAt = Number(localStorage.getItem("hamyar_wall_at") || 0);
		if (wb && wb !== Themes.activeWall() && Store.settingTime("wallBuiltin") > localAt) Themes.useWall(wb).catch(() => {});
		if (Themes.takePrefs(setting("wallPrefs", null), Store.settingTime("wallPrefs")) && $("settingsDialog").open) renderThemeGrid();
	});
	$("langSelect").replaceChildren(...I18n.langs.map((l) => el("option", { value: l }, I18n.names[l])));
	const widgetLabel = { calendar: "wCalendar", weather: "wWeather", rates: "wRates", prayer: "wPrayer", pomodoro: "wPomodoro", tools: "wTools", daily: "wDaily", habits: "wHabits", expenses: "wExpenses", sounds: "wSounds", alerts: "wAlerts", snippets: "wSnippets", focusStats: "wFocusStats", care: "wCare", goals: "wGoals", journal: "wJournal", worldclock: "wWorldClock", football: "wFootball", trip: "wTrip", history: "wHistory" };
	H.WIDGETS = WIDGETS;
	H.widgetLabel = widgetLabel;
	function renderWidgetToggles() {
		$("widgetToggles").replaceChildren(
			...WIDGETS.map((w) =>
				el("label", { class: "check" }, el("input", { type: "checkbox", checked: widgetOn(w), onchange: (e) => Store.setSetting("widgets", { ...(setting("widgets", {}) || {}), [w]: e.target.checked }) }), " ", el("span", {}, t(widgetLabel[w])))
			)
		);
	}
	$("settingsBtn").addEventListener("click", async () => {
		$("nameInput").value = setting("name", "");
		renderThemeGrid();
		$("fontSelect").value = setting("font", "vazir");
		$("weekStartSelect").value = setting("weekStart", "");
		$("searchHistChk").checked = setting("searchHistory", false);
		$("langSelect").value = I18n.lang;
		$("calSelect").value = H.calOrder()[0];
		$("engineSelect").value = setting("engine", "google");
		$("baseSelect").value = setting("base", "USD");
		$("iranHol").checked = setting("iranHolidays", true);
		$("worldDays").checked = setting("worldDays", true);
		$("navasanInput").value = setting("navasanKey", "");
		$("stocksInput").value = setting("stocks", Rates.DEF_STOCKS) ?? Rates.DEF_STOCKS;
		$("settingsMsg").textContent = "";
		renderWidgetToggles();
		renderChromeSyncInfo();
		// Open at once; the Drive and Google Calendar lines fill in when their state has been read.
		if (!$("settingsDialog").open) $("settingsDialog").showModal();
		await renderDriveInfo();
		if (window.GCal) await GCal.renderSettings();
	});
	$("nameInput").addEventListener("change", (e) => Store.setSetting("name", e.target.value.trim()));
	$("langSelect").addEventListener("change", (e) => Store.setSetting("lang", e.target.value));
	$("calSelect").addEventListener("change", (e) => Store.setSetting("calendar", e.target.value));
	$("engineSelect").addEventListener("change", (e) => Store.setSetting("engine", e.target.value));
	$("baseSelect").addEventListener("change", (e) => Store.setSetting("base", e.target.value));
	$("iranHol").addEventListener("change", (e) => Store.setSetting("iranHolidays", e.target.checked));
	$("worldDays").addEventListener("change", (e) => Store.setSetting("worldDays", e.target.checked));
	$("navasanInput").addEventListener("change", (e) => Store.setSetting("navasanKey", e.target.value.trim()));
	$("stocksInput").addEventListener("change", (e) => Store.setSetting("stocks", e.target.value.trim()));
	/* ---------- backup file ----------
	 * The file holds the synced data (items and settings) plus what is kept only on this computer and is worth keeping:
	 * focus history and focus-mode sites, Google Calendar links, the sound mix and a few layout choices.
	 * Pictures and videos are left out (too big); ready-made wallpapers come back by name. */
	const LOCAL_KEYS = ["kamyar_pomo_log", "kamyar_focus", "rubi_ical_urls", "kamyar_sounds"];
	const LOCAL_PREFS = ["rubi_rails", "rubi_mask", "rubi_scale", "rubi_cam", "hamyar_side", "hamyar_todo_view", "hamyar_tool", "kamyar_daily", "kamyar_svc_group", "kamyar_webfocus_block", "kamyar_shot_fmt", "kamyar_shot_q", "kamyar_shot_auto", "hamyar_wall_id"];
	async function localBackup() {
		const storage = await chrome.storage.local.get(LOCAL_KEYS).catch(() => ({}));
		if (storage.kamyar_sounds) storage.kamyar_sounds = { ...storage.kamyar_sounds, playing: false, byFocus: false, endAt: 0 };
		const prefs = {};
		for (const k of LOCAL_PREFS) {
			const v = localStorage.getItem(k);
			if (v != null && (k !== "hamyar_wall_id" || Themes.SHARED.test(v))) prefs[k] = v;
		}
		return { storage, prefs };
	}
	async function restoreLocal(local) {
		if (!local || typeof local !== "object") return;
		const inc = local.storage && typeof local.storage === "object" ? local.storage : {};
		const cur = await chrome.storage.local.get(LOCAL_KEYS).catch(() => ({}));
		const next = {};
		const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : null);
		if (obj(inc.kamyar_pomo_log)) {
			const log = { ...(cur.kamyar_pomo_log || {}) };
			for (const [d, n] of Object.entries(inc.kamyar_pomo_log)) if (/^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(n)) log[d] = Math.max(log[d] || 0, n);
			next.kamyar_pomo_log = log;
		}
		if (obj(inc.kamyar_focus) && Array.isArray(inc.kamyar_focus.sites)) {
			const f = cur.kamyar_focus || { on: false, sites: [] };
			next.kamyar_focus = { ...f, sites: [...new Set([...(f.sites || []), ...inc.kamyar_focus.sites.filter((x) => typeof x === "string")])] };
		}
		if (Array.isArray(inc.rubi_ical_urls) && window.ICal) {
			const urls = inc.rubi_ical_urls.map((u) => ICal.normalizeUrl(u)).filter(Boolean);
			next.rubi_ical_urls = [...new Set([...(cur.rubi_ical_urls || []), ...urls])];
		}
		if (obj(inc.kamyar_sounds) && !(cur.kamyar_sounds && cur.kamyar_sounds.playing)) next.kamyar_sounds = { ...inc.kamyar_sounds, playing: false, byFocus: false, endAt: 0 };
		if (Object.keys(next).length) await chrome.storage.local.set(next);
		const prefs = obj(local.prefs) || {};
		for (const k of LOCAL_PREFS) {
			const v = prefs[k];
			if (typeof v !== "string") continue;
			if (k === "hamyar_wall_id") { if (Themes.SHARED.test(v) && v !== Themes.activeWall()) await Themes.useWall(v).catch(() => {}); }
			else if (k === "rubi_scale") window.UiScale?.set(v);
			else try { localStorage.setItem(k, v); } catch {}
		}
	}
	H.restoreLocal = restoreLocal;
	$("exportBtn").addEventListener("click", async () => {
		const blob = new Blob([JSON.stringify({ ...Store.get(), local: await localBackup() }, null, 2)], { type: "application/json" });
		const a = el("a", { href: URL.createObjectURL(blob), download: `rubi-backup-${new Date().toISOString().slice(0, 10)}.json` });
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	});
	$("importInput").addEventListener("change", async (e) => {
		const f = e.target.files[0];
		e.target.value = "";
		if (!f) return;
		let msg;
		try {
			const json = JSON.parse(await f.text());
			if (window.DastyarImport && DastyarImport.isDastyar(json)) {
				const res = DastyarImport.importInto(json, { replace: true });
				msg = dastyarSummary(res);
				if (res.undo) H.toast(t("dastyarReplaced"), { label: t("undo"), run: res.undo });
			} else {
				if (!json || typeof json !== "object" || (!json.items && !json.settings)) throw new Error("not a backup");
				const incoming = Store.normalize(json);
				const n = Object.values(incoming.items).filter((i) => !i.deleted).length;
				// Things deleted after the backup was made come back: that is what a backup is for.
				const cur = Store.get().items;
				for (const it of Object.values(incoming.items)) if (!it.deleted && cur[it.id]?.deleted) it.updatedAt = Math.max(Date.now(), cur[it.id].updatedAt + 1);
				Store.replace(Store.merge(Store.get(), incoming), "local");
				await restoreLocal(json.local);
				msg = t("importedN", { n: num(n) });
			}
		} catch {
			msg = t("importBad");
		}
		$("settingsMsg").textContent = msg;
		// The first-run setup opens the same file picker; tell it too.
		window.dispatchEvent(new CustomEvent("rubi-imported", { detail: msg }));
	});

	/* ---------- moving from Dastyar ---------- */
	function dastyarSummary(n) {
		const parts = [["todos", "kTasks"], ["boards", "kBoards"], ["labels", "kLabels"], ["notes", "kNotes"], ["bookmarks", "kShortcuts"], ["birthdays", "kBirthdays"]]
			.filter(([k]) => n[k])
			.map(([k, key]) => t(key, { n: num(n[k]) }));
		return parts.length ? t("dastyarDone", { list: parts.join(I18n.lang === "fa" ? "، " : ", ") }) : t("dastyarNothing");
	}
	$("dastyarBtn").addEventListener("click", () => {
		$("dastyarCode").value = DastyarImport.SNIPPET;
		$("dastyarMsg").textContent = "";
		$("dastyarMsg").className = "dastyar-msg";
		$("dastyarDialog").showModal();
	});
	$("dastyarCopy").addEventListener("click", async () => {
		try {
			await navigator.clipboard.writeText(DastyarImport.SNIPPET);
		} catch {
			$("dastyarCode").select();
			document.execCommand("copy");
		}
		$("dastyarCopy").textContent = t("copied");
		setTimeout(() => ($("dastyarCopy").textContent = t("copyCode")), 2000);
	});
	$("dastyarFile").addEventListener("change", async (e) => {
		const f = e.target.files[0];
		e.target.value = "";
		if (!f) return;
		const msg = $("dastyarMsg");
		try {
			const res = DastyarImport.importInto(JSON.parse(await f.text()), { replace: $("dastyarReplace").checked });
			msg.textContent = dastyarSummary(res);
			msg.className = "dastyar-msg ok";
			if (res.undo) H.toast(t("dastyarReplaced"), { label: t("undo"), run: res.undo });
		} catch {
			msg.textContent = t("importBad");
			msg.className = "dastyar-msg bad";
		}
	});

	/* ---------- keyboard shortcuts ---------- */
	const KEYS = [
		["/", "kbSearch", () => $("searchInput").focus()],
		["t", "kbTask", () => Todos.openEditor(null)],
		["k", "kbTasksPage", () => $("openTasksPage").click()],
		["n", "kbNote", () => $("newNote").click()],
		["e", "kbEvent", () => Events.openEditor(null)],
		["b", "kbShortcut", () => openBmDialog()],
		["v", "kbVoice", () => !$("voiceBtn").hidden && $("voiceBtn").click()],
		["i", "kbImage", () => $("imageBtn").click()],
		["l", "kbTranslate", () => H.openTranslator && H.openTranslator()],
		[",", "kbSettings", () => $("settingsBtn").click()],
		["?", "kbHelp", () => showKeys()],
	];
	function showKeys() {
		$("keysList").replaceChildren(...KEYS.flatMap(([k, label]) => [el("dt", {}, el("kbd", {}, k)), el("dd", {}, t(label))]));
		if ($("settingsDialog").open) $("settingsDialog").close();
		$("keysDialog").showModal();
	}
	$("showKeys").addEventListener("click", showKeys);
	document.addEventListener("keydown", (e) => {
		if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
		const tg = e.target;
		if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
		if (document.querySelector("dialog[open]")) return;
		if (H.tourOpen && H.tourOpen()) return;
		// On a keyboard that is not set to Latin letters (Persian, for example) the key's place counts.
		const place = e.code === "Slash" ? (e.shiftKey ? "?" : "/") : e.code === "Comma" ? "," : /^Key[A-Z]$/.test(e.code) ? e.code[3].toLowerCase() : "";
		const key = /^[ -~]$/.test(e.key) ? e.key.toLowerCase() : e.key.length === 1 ? place : "";
		const hit = KEYS.find(([k]) => k === key);
		if (!hit) return;
		e.preventDefault();
		hit[2]();
	});

	/* ---------- Drive sync ---------- */
	const sync = { state: "local", email: "", busy: false, pending: false, last: 0 };
	const oauthReady = () => {
		const id = ((chrome.runtime.getManifest().oauth2 || {}).client_id || "");
		return !!id && !id.startsWith("PASTE_");
	};
	function renderSyncChip() {
		const chip = $("syncChip");
		if (sync.state === "local") {
			// No Drive: show Chrome Sync, which needs no setup.
			const cs = ChromeSync.status;
			const state = cs.state === "full" ? "error" : cs.state === "error" ? "error" : cs.email ? "ok" : "local";
			chip.dataset.state = state;
			$("syncText").textContent = t(cs.state === "full" ? "syncFull" : cs.state === "error" ? "syncError" : cs.email ? "syncChrome" : "syncChromeNoAccount");
			chip.title = cs.email ? t("account", { email: cs.email }) : "";
			return;
		}
		chip.dataset.state = sync.state;
		const key = { syncing: "syncing", ok: "syncOk", offline: "syncOffline", error: "syncError", auth: "syncAuth" }[sync.state];
		let txt = t(key);
		if (sync.state === "ok" && sync.last) txt += " · " + new Intl.DateTimeFormat(I18n.locale, { hour: "2-digit", minute: "2-digit" }).format(new Date(sync.last));
		$("syncText").textContent = txt;
		chip.title = sync.email ? t("account", { email: sync.email }) : "";
	}
	function renderChromeSyncInfo() {
		const cs = ChromeSync.status;
		$("chromeSyncInfo").textContent = cs.email ? t("chromeSyncInfo", { email: cs.email }) : t("chromeSyncNoAccount");
		$("chromeSyncUsage").textContent = cs.bytes ? t("chromeSyncUsage", { used: num(Math.max(1, Math.round(cs.bytes / 1024))) + (I18n.lang === "fa" ? " کیلوبایت" : " KB") }) : "";
		document.querySelectorAll("[data-needs-oauth]").forEach((n) => (n.hidden = !oauthReady()));
	}
	ChromeSync.onStatus(() => {
		renderSyncChip();
		if ($("settingsDialog").open) renderChromeSyncInfo();
	});
	async function renderDriveInfo() {
		const on = await Drive.isEnabled();
		$("driveBtn").textContent = t(on ? "disconnect" : "connectDrive");
		$("driveBtn").classList.toggle("btn-ghost", on);
		$("driveInfo").textContent = on ? t("driveOn", { who: sync.email ? t("driveOnWho", { email: sync.email }) : "" }).replace("  ", " ") : t("driveOptional");
	}
	async function runSync(interactive = false) {
		if (!(await Drive.isEnabled()) && !interactive) return;
		if (sync.busy) {
			sync.pending = true;
			return;
		}
		if (!navigator.onLine) {
			sync.state = "offline";
			return renderSyncChip();
		}
		sync.busy = true;
		sync.state = "syncing";
		renderSyncChip();
		try {
			const before = JSON.stringify(Store.get());
			const merged = interactive ? await Drive.connect() : await Drive.sync(Store.get());
			if (JSON.stringify(merged) !== before) Store.replace(Store.merge(Store.get(), merged), "drive");
			sync.state = "ok";
			sync.last = Date.now();
			sync.email = await Drive.getEmail();
		} catch (e) {
			console.warn("[Rubi] sync failed", e);
			sync.state = !navigator.onLine ? "offline" : e && e.status === 401 ? "auth" : "error";
			if (interactive) throw e;
		} finally {
			sync.busy = false;
			renderSyncChip();
			if (sync.pending) {
				sync.pending = false;
				scheduleSync(500);
			}
		}
	}
	let syncTimer;
	function scheduleSync(ms = 2500) {
		clearTimeout(syncTimer);
		syncTimer = setTimeout(() => runSync(false), ms);
	}
	H.oauthError = (e) => {
		const msg = String((e && e.message) || e);
		// "bad client id" / "Invalid OAuth2 Client ID": the client ID exists but was made for another extension ID
		// (usually a copy installed with Load unpacked). Only an empty ID is "missing".
		if (!oauthReady()) return t("oauthMissing");
		if (/bad client id|invalid.*client|client.*invalid|unauthorized_client|redirect_uri_mismatch/i.test(msg)) return t("oauthWrongId", { id: chrome.runtime.id });
		if (/access_denied|not approve|did not approve|canceled|cancelled/i.test(msg)) return t("oauthDenied");
		return t("connectFailed", { msg: msg.slice(0, 120) });
	};
	H.oauthReady = oauthReady;
	H.driveConnect = () => runSync(true);
	$("driveBtn").addEventListener("click", async () => {
		const btn = $("driveBtn");
		btn.disabled = true;
		try {
			if (await Drive.isEnabled()) {
				await Drive.disconnect();
				sync.state = "local";
				sync.email = "";
				$("settingsMsg").textContent = t("disconnected");
			} else {
				await runSync(true);
				$("settingsMsg").textContent = t("connected");
			}
		} catch (e) {
			$("settingsMsg").textContent = H.oauthError(e);
		} finally {
			btn.disabled = false;
			renderSyncChip();
			renderDriveInfo();
		}
	});
	$("syncChip").addEventListener("click", async () => {
		if (sync.state === "local") {
			ChromeSync.pull();
			return $("settingsBtn").click();
		}
		if (sync.state === "auth") {
			try {
				await runSync(true);
			} catch {}
			return;
		}
		runSync(false);
	});
	window.addEventListener("online", () => scheduleSync(300));
	window.addEventListener("offline", () => {
		if (sync.state !== "local") {
			sync.state = "offline";
			renderSyncChip();
		}
	});
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") scheduleSync(300);
		else {
			Store.flush();
			ChromeSync.flush();
		}
	});

	/* ---------- wiring ---------- */
	function renderAll() {
		const lang = setting("lang", null);
		if (lang && lang !== I18n.lang) I18n.set(lang); // triggers renderAll again via onChange
		applyTheme();
		document.title = t("brandFull");
		$("searchInput").placeholder = t("searchPh", { engine: engine()[0] });
		document.querySelectorAll("[data-widget]").forEach((w) => (w.hidden = !widgetOn(w.dataset.widget)));
		tick();
		renderBookmarks();
		renderNotes();
		renderSyncChip();
		if ($("settingsDialog").open) renderWidgetToggles();
		changeHandlers.forEach((fn) => {
			try {
				fn();
			} catch (e) {
				console.error(e);
			}
		});
	}
	I18n.onChange(() => renderAll());

	window.hamyarReady = (async function init() {
		Store.onSaveError(() => toast(t("saveFailed")));
		await Store.load().catch((e) => { console.error(e); setTimeout(() => toast(t("loadFailed")), 500); });
		if (!Store.list("bookmark").length && !setting("seeded", false)) {
			[["Google", "https://www.google.com"], ["Gmail", "https://mail.google.com"], ["YouTube", "https://www.youtube.com"], ["Drive", "https://drive.google.com"]].forEach(([title, url]) => Store.add("bookmark", { title, url, seed: true }));
			Store.setSetting("seeded", true);
		}
		// 2.3: the new one-screen look starts in the dark navy theme; a later choice in Settings is kept.
		if (!setting("look23", false)) {
			if (setting("theme", "dark") === "auto") Store.setSetting("theme", "dark");
			Store.setSetting("look23", true);
		}
		renderAll();
		setInterval(tick, 10 * 1000);
		Store.subscribe((_, source) => {
			renderAll();
			if (source === "local") scheduleSync();
			if (source !== "other-tab") ChromeSync.schedulePush();
		});
		await ChromeSync.pull();
		// 5.5: the background choices joined the synced settings; a computer that had its own sends them once.
		if (setting("wallPrefs", undefined) === undefined) {
			const p = Themes.prefs();
			if (p.rotate !== "off" || p.set.length || p.order !== "seq" || p.dim !== 35) Store.setSetting("wallPrefs", p);
		}
		ChromeSync.schedulePush(800);
		if (await Drive.isEnabled()) {
			sync.last = await Drive.lastSync();
			sync.state = "ok";
			renderSyncChip();
			runSync(false);
		}
		$("searchInput").focus();
	})();
})();
