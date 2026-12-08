/* The two side bars can fold away: folded, the main bar shows only Rubi's logo and the second bar only your
 * profile picture; a click on either opens the bar again. Fold by dragging a bar toward its edge, or with the
 * small grip that shows on its inner edge on hover. Kept per computer, since it depends on the screen.
 * Also the mask for tasks, notes and read-later: the eye button blurs a list, with no text over it, so nobody
 * looking at your screen reads it; the same button shows it again. Also kept per computer. */
(function () {
	"use strict";
	const { $, el } = H;
	const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") || d; } catch { return d; } };
	const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

	/* ---------- folding bars ---------- */
	const main = document.querySelector(".rail:not(.rail-2)"), side = document.querySelector(".rail.rail-2");
	let fold = get("rubi_rails", { main: false, side: false });
	function applyFold() {
		main?.classList.toggle("folded", !!fold.main);
		side?.classList.toggle("folded", !!fold.side);
		document.documentElement.classList.toggle("fold-main", !!fold.main);
		document.documentElement.classList.toggle("fold-side", !!fold.side);
		document.querySelectorAll(".rail-keep").forEach((n) => n.classList.toggle("unfold", !!n.closest(".rail.folded")));
		const lab = (n, folded) => { if (!n) return; const s = t(folded ? "railOpen" : "sec_profile"); n.setAttribute("aria-label", s); n.dataset.label = s; };
		lab($("profileBtn"), fold.side);
		const logo = main?.querySelector(".rail-logo");
		if (logo) { logo.title = fold.main ? t("railOpen") : t("brandFull"); logo.setAttribute("role", fold.main ? "button" : ""); logo.tabIndex = fold.main ? 0 : -1; }
		window.dispatchEvent(new Event("resize"));
	}
	function setFold(which, v) { fold = { ...fold, [which]: v }; put("rubi_rails", fold); applyFold(); }
	document.querySelectorAll(".rail-grip").forEach((b) => b.addEventListener("click", () => setFold(b.dataset.fold, true)));

	/* Drag a bar toward its screen edge to fold it; drag a folded one back in (or click it) to open it.
	 * A drag that moved the bar swallows the click that follows, so no button fires by accident. */
	function draggable(bar, which) {
		if (!bar) return;
		let start = null, dx = 0, moved = false, swallow = false;
		const outward = () => (bar.getBoundingClientRect().left + bar.offsetWidth / 2 < innerWidth / 2 ? -1 : 1);
		bar.addEventListener("pointerdown", (e) => {
			if (e.button !== 0 || e.target.closest("input, textarea, select")) return;
			start = { x: e.clientX, y: e.clientY, dir: outward(), id: e.pointerId };
			dx = 0; moved = false;
		});
		bar.addEventListener("pointermove", (e) => {
			if (!start || e.pointerId !== start.id) return;
			const d = e.clientX - start.x;
			if (!moved && (Math.abs(d) < 8 || Math.abs(d) < Math.abs(e.clientY - start.y))) return;
			if (!moved) { moved = true; try { bar.setPointerCapture(e.pointerId); } catch {} bar.classList.add("dragging"); }
			// folded: only inward; open: only outward, with a little give the other way
			const toward = d * start.dir;
			dx = fold[which] ? Math.min(0, toward) : Math.max(-10, toward);
			bar.style.translate = `${dx * start.dir}px 0`;
			bar.style.opacity = fold[which] ? "" : String(Math.max(0.35, 1 - dx / 160));
		});
		const end = () => {
			if (!start) return;
			const wasFolded = fold[which];
			start = null;
			if (!moved) return;
			swallow = true; setTimeout(() => (swallow = false), 0);
			bar.classList.remove("dragging");
			bar.classList.add("snap");
			bar.style.translate = ""; bar.style.opacity = "";
			setTimeout(() => bar.classList.remove("snap"), 220);
			if (!wasFolded && dx > 40) setFold(which, true);
			else if (wasFolded && dx < -24) setFold(which, false);
		};
		bar.addEventListener("pointerup", end);
		bar.addEventListener("pointercancel", end);
		bar.addEventListener("click", (e) => { if (swallow) { e.stopPropagation(); e.preventDefault(); swallow = false; } }, true);
	}
	draggable(main, "main");
	draggable(side, "side");
	const logo = main?.querySelector(".rail-logo");
	logo?.addEventListener("click", () => fold.main && setFold("main", false));
	logo?.addEventListener("keydown", (e) => { if (fold.main && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setFold("main", false); } });
	// the profile button opens the bar when it is folded (settings.js ignores that click)
	$("profileBtn")?.addEventListener("click", () => fold.side && setFold("side", false));

	/* ---------- mask for tasks, notes and read-later ---------- */
	const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
	const SHUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.6A9.7 9.7 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-3.2 3.9M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18.5 12 18.5a9.3 9.3 0 0 0 4.4-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
	let mask = get("rubi_mask", { todo: false, note: false, later: false });
	const panel = document.querySelector(".side-panel");
	const current = () => document.querySelector(".side-tab.active")?.dataset.side || "todo";
	function applyMask() {
		for (const k of ["todo", "note", "later"]) panel?.classList.toggle("mask-" + k, !!mask[k]);
		document.documentElement.classList.toggle("mask-todo", !!mask.todo);
		const b = $("sideMask"), on = !!mask[current()];
		if (!b) return;
		b.innerHTML = on ? SHUT : EYE;
		b.setAttribute("aria-pressed", String(on));
		b.title = t(on ? "maskShow" : "maskTip");
		b.classList.toggle("on", on);
	}
	function setMask(k, v) { mask = { ...mask, [k]: v }; put("rubi_mask", mask); applyMask(); }
	$("sideMask")?.addEventListener("click", () => setMask(current(), !mask[current()]));
	document.querySelectorAll(".side-tab").forEach((b) => b.addEventListener("click", () => setTimeout(applyMask)));

	applyFold();
	applyMask();
	let lang = I18n.lang;
	H.onRefresh(() => { if (I18n.lang !== lang) { lang = I18n.lang; applyFold(); applyMask(); } });
	window.Rails = { setFold, setMask, get fold() { return fold; }, get mask() { return mask; } };
})();
