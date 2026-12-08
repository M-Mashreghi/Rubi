/* Live camera background (Settings › Background, and a card on the fun page). Off until the person turns it on
 * and allows the camera. The picture is only shown in this tab: it is never recorded, saved or sent, and the
 * camera is switched off whenever the tab is hidden. The choices are kept on this computer only, because they
 * belong to this computer's camera. */
(function () {
	"use strict";
	const { $, el, num, toast } = H;
	const KEY = "rubi_cam";
	const LOOKS = { natural: "", soft: "blur(6px) saturate(1.1)", bw: "grayscale(1) contrast(1.1)", vintage: "sepia(0.6) contrast(1.05) saturate(0.9)", neon: "saturate(2.2) contrast(1.25) hue-rotate(40deg)", dream: "blur(14px) saturate(1.5) brightness(1.05)", warm: "sepia(0.25) saturate(1.3) hue-rotate(-10deg)", cool: "saturate(0.9) hue-rotate(15deg) brightness(1.02)" };
	const DEF = { on: false, mirror: true, look: "soft", blur: 0, bright: 100, zoom: 106, device: "", hd: false };
	const get = () => { try { return { ...DEF, ...(JSON.parse(localStorage.getItem(KEY) || "{}")) }; } catch { return { ...DEF }; } };
	const put = (patch) => { const c = { ...get(), ...patch }; try { localStorage.setItem(KEY, JSON.stringify(c)); } catch {} return c; };
	let stream = null, video = null, starting = false, devices = [];
	const ui = new Set();

	function node() {
		if (!video) {
			video = el("video", { id: "camBg", class: "bg-video cam-bg", muted: true, autoplay: true, playsinline: true, hidden: true });
			video.muted = true;
			$("bgVideo").after(video);
		}
		return video;
	}
	/** The picture's look: a preset plus the person's own blur, brightness and zoom. */
	function filterOf(c) {
		return [LOOKS[c.look] ?? "", c.blur ? `blur(${c.blur}px)` : "", c.bright !== 100 ? `brightness(${c.bright / 100})` : ""].filter(Boolean).join(" ") || "none";
	}
	function look() {
		const c = get(), v = node();
		v.classList.toggle("mirror", !!c.mirror);
		v.style.setProperty("--cam-filter", filterOf(c));
		v.style.setProperty("--cam-zoom", String(c.zoom / 100));
		document.querySelectorAll(".cam-preview video").forEach((p) => { p.classList.toggle("mirror", !!c.mirror); p.style.setProperty("--cam-filter", filterOf(c)); });
	}
	async function listDevices() {
		try { devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput"); } catch { devices = []; }
		sync();
	}
	async function start() {
		if (stream || starting) return true;
		if (!navigator.mediaDevices?.getUserMedia) { toast(t("camNone")); return false; }
		starting = true;
		const c = get();
		const size = c.hd ? { width: { ideal: 1920 }, height: { ideal: 1080 } } : { width: { ideal: 1280 }, height: { ideal: 720 } };
		try {
			stream = await navigator.mediaDevices.getUserMedia({ video: { ...size, ...(c.device ? { deviceId: { exact: c.device } } : { facingMode: "user" }) }, audio: false });
		} catch (e) {
			// the chosen camera may be unplugged: fall back to any camera once
			if (c.device && e && (e.name === "OverconstrainedError" || e.name === "NotFoundError")) {
				put({ device: "" }); starting = false; return start();
			}
			starting = false;
			toast(t(e && e.name === "NotFoundError" ? "camNone" : "camDenied"));
			return false;
		}
		starting = false;
		if (!get().on || document.hidden) { stop(); return true; }
		const v = node();
		v.srcObject = stream;
		v.hidden = false;
		v.play().catch(() => {});
		look();
		wall(true);
		listDevices();
		sync();
		return true;
	}
	function stop() {
		stream?.getTracks().forEach((x) => x.stop());
		stream = null;
		if (video) { video.srcObject = null; video.hidden = true; }
		wall(false);
		sync();
	}
	async function restart() { if (!stream) return; stream.getTracks().forEach((x) => x.stop()); stream = null; await start(); }
	/** With the camera behind them, the boxes turn see-through like with a wallpaper. */
	function wall(on) {
		const root = document.documentElement;
		root.classList.toggle("cam-on", on);
		if (on) {
			root.classList.add("has-wall");
			root.style.setProperty("--wall-dim", String(Math.max(0, Math.min(85, Themes.dim())) / 100));
		} else if (!Themes.hasWall() && !Themes.hasVideo()) root.classList.remove("has-wall");
	}
	async function setOn(on) {
		put({ on });
		if (on) { const ok = await start(); if (!ok) put({ on: false }); else H.bump("camOn"); }
		else stop();
		sync();
	}
	function sync() { ui.forEach((f) => f()); }

	/** The controls. `full` adds the camera list, sliders and a small live preview (settings). */
	function controls(full) {
		const sw = el("input", { type: "checkbox", class: "switch", onchange: (e) => setOn(e.target.checked) });
		const mirror = el("input", { type: "checkbox", onchange: (e) => { put({ mirror: e.target.checked }); look(); sync(); } });
		const looks = el("div", { class: "cam-looks" }, ...Object.keys(LOOKS).map((k) => el("button", { type: "button", class: "cam-look", "data-look": k, onclick: () => { put({ look: k }); look(); sync(); } }, el("span", { class: "cam-sw", style: `filter:${LOOKS[k] || "none"}` }), el("small", {}, t("camLook_" + k)))));
		const box = el("div", { class: "cam-ctl" + (full ? " full" : "") },
			el("label", { class: "tog-card" }, el("span", { class: "tc-ic" }, "📷"), el("span", { class: "grow" }, el("strong", {}, t("camOn")), el("small", { class: "muted" }, t("camPrivacy"))), sw));
		const opts = el("div", { class: "cam-opts" });
		let refreshFull = () => {};
		if (full) {
			const pv = el("video", { muted: true, autoplay: true, playsinline: true });
			pv.muted = true;
			const preview = el("div", { class: "cam-preview" }, pv, el("span", { class: "cam-off-note muted small" }, t("camOffNote")));
			const sel = el("select", { onchange: async (e) => { put({ device: e.target.value }); await restart(); sync(); } });
			const range = (key, min, max, step, fmt) => {
				const out = el("output", { class: "small muted" });
				const r = el("input", { type: "range", min, max, step, oninput: (e) => { put({ [key]: +e.target.value }); out.textContent = fmt(+e.target.value); look(); } });
				return [el("label", { class: "range-row" }, el("span", {}, t("cam_" + key)), r, out), (v) => { r.value = v; out.textContent = fmt(v); }];
			};
			const [blurRow, setBlur] = range("blur", 0, 24, 1, (v) => num(v) + " px");
			const [brightRow, setBright] = range("bright", 40, 160, 5, (v) => num(v) + (I18n.lang === "fa" ? "٪" : "%"));
			const [zoomRow, setZoom] = range("zoom", 100, 160, 2, (v) => num(v) + (I18n.lang === "fa" ? "٪" : "%"));
			const hd = el("input", { type: "checkbox", onchange: async (e) => { put({ hd: e.target.checked }); await restart(); } });
			const reset = el("button", { type: "button", class: "link-btn", onclick: () => { put({ look: DEF.look, blur: 0, bright: 100, zoom: DEF.zoom, mirror: true }); look(); sync(); } }, t("resetDefault"));
			opts.append(preview,
				el("div", { class: "cam-side" },
					el("label", { class: "fld" }, el("span", {}, t("camDevice")), sel),
					el("div", { class: "fun-row" }, el("label", { class: "g-free" }, mirror, " " + t("camMirror")), el("label", { class: "g-free" }, hd, " " + t("camHd")))),
				el("div", { class: "cam-wide" }, el("small", { class: "muted" }, t("camLook")), looks, blurRow, brightRow, zoomRow, reset));
			refreshFull = (n) => {
				pv.srcObject = stream || null;
				preview.classList.toggle("live", !!stream);
				if (stream) pv.play().catch(() => {});
				pv.classList.toggle("mirror", !!n.mirror);
				pv.style.setProperty("--cam-filter", filterOf(n));
				const cur = stream?.getVideoTracks()[0]?.getSettings().deviceId || n.device;
				sel.replaceChildren(el("option", { value: "" }, t("camAuto")), ...devices.map((d, i) => el("option", { value: d.deviceId }, d.label || t("camN", { n: num(i + 1) }))));
				sel.value = devices.some((d) => d.deviceId === n.device) ? n.device : "";
				if (!n.device && cur && devices.some((d) => d.deviceId === cur)) sel.title = devices.find((d) => d.deviceId === cur).label;
				sel.disabled = devices.length < 2 && !stream;
				hd.checked = !!n.hd;
				setBlur(n.blur); setBright(n.bright); setZoom(n.zoom);
			};
		} else {
			opts.append(el("div", { class: "fun-row" }, el("label", { class: "g-free" }, mirror, " " + t("camMirror"))), el("small", { class: "muted" }, t("camLook")), looks,
				el("button", { type: "button", class: "link-btn", onclick: () => { H.settingsSection("background"); setTimeout(() => holder.scrollIntoView({ block: "start", behavior: "smooth" }), 350); } }, "⚙️ " + t("camMore")));
		}
		box.append(opts);
		const refresh = () => {
			const n = get();
			sw.checked = n.on; mirror.checked = n.mirror;
			looks.querySelectorAll(".cam-look").forEach((b) => b.classList.toggle("on", b.dataset.look === n.look));
			box.classList.toggle("off", !n.on);
			refreshFull(n);
		};
		refresh();
		ui.add(() => (box.isConnected ? refresh() : null));
		return box;
	}

	// settings › background: its own card, next to the video background
	const sec = document.querySelector('.set-sec[data-sec="background"]');
	const holder = el("div", { class: "cam-set set-card" });
	if (sec) {
		const anchor = sec.querySelector('h4[data-i18n="videoBg"]') || $("wallDimRow");
		anchor.before(el("h4", { "data-i18n": "camTitle" }, t("camTitle")), holder);
		holder.append(controls(true));
	}
	// fun page card
	const funBody = el("div", { class: "fun-cam" }, el("p", { class: "muted", style: "margin:0;line-height:1.8" }, t("camIntro")), controls(false));
	H.funCard("cam", { icon: "📷", title: "camTitle", order: 65, body: funBody });
	let lang = I18n.lang;
	H.onRefresh(() => {
		if (stream) wall(true);
		if (I18n.lang === lang) return;
		lang = I18n.lang;
		holder.replaceChildren(controls(true));
		funBody.replaceChildren(el("p", { class: "muted", style: "margin:0;line-height:1.8" }, t("camIntro")), controls(false));
	});
	// The camera is only on while this tab is in front.
	document.addEventListener("visibilitychange", () => {
		if (!get().on) return;
		if (document.hidden) stop(); else start();
	});
	navigator.mediaDevices?.addEventListener?.("devicechange", listDevices);
	listDevices();
	if (get().on && !document.hidden) start();
	look();
	window.CamBg = { start, stop, setOn, get, put, LOOKS, filterOf, look, get stream() { return stream; } };
})();
