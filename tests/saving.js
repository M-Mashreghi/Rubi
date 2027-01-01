/* Rubi checks for saving: every window saves with Enter and with its button, nothing is lost between tabs or when the
 * browser refuses to write, and menus and messages work inside windows. No internet and no keys needed.
 * Run: node tests/saving.js */
const { chromium } = require("playwright");
const path = require("path");

const EXT = path.resolve(__dirname, "..");
let failed = 0, passed = 0;
function check(name, ok, info) {
	if (ok) { passed++; console.log("  ✓ " + name); }
	else { failed++; console.log("  ✗ " + name + (info !== undefined ? "  → " + JSON.stringify(info) : "")); }
}

(async () => {
	const ctx = await chromium.launchPersistentContext("", {
		headless: true, channel: "chromium",
		args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
		viewport: { width: 1440, height: 900 }
	});
	const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker", { timeout: 20000 }));
	const url = `chrome-extension://${sw.url().split("/")[2]}/newtab.html`;
	await ctx.route(/^https?:\/\//, (r) => r.abort());
	const errors = [];
	const newTab = async (before) => {
		const p = await ctx.newPage();
		p.on("pageerror", (e) => errors.push(e.message));
		await p.addInitScript(() => {
			for (const k of ["kamyar_setup_done", "kamyar_tour_done", "rubi_pet_asked"]) localStorage.setItem(k, "1");
			localStorage.setItem("kamyar_journal_nudge", "x");
			localStorage.setItem("kamyar_upd_dismissed", "store");
			// windows that open by themselves are tested on purpose, below
			const d = new Date();
			localStorage.setItem("kamyar_brief_day", `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
			const auto = { briefAuto: false, weekAuto: false, celebrations: false };
			window.addEventListener("DOMContentLoaded", () => window.hamyarReady?.then(() => { for (const k in auto) if (H.setting(k) !== auto[k]) Store.setSetting(k, auto[k]); }));
		});
		if (before) await before(p);
		await p.goto(url);
		await p.waitForFunction(() => window.H && window.Store && document.querySelector("#bookmarkList .bm"), null, { timeout: 15000 });
		await p.waitForTimeout(400);
		return p;
	};
	const page = await newTab();
	const isOpen = (id) => page.evaluate((id) => document.getElementById(id).open, id);
	const has = (type, text) => page.evaluate(([type, text]) => Store.list(type).some((x) => [x.title, x.name, x.text, x.url, x.body].some((v) => String(v || "").includes(text))), [type, text]);
	const stored = (text) => page.evaluate(async (text) => JSON.stringify(await chrome.storage.local.get("hamyar_data")).includes(text), text);
	const toastText = () => page.evaluate(() => { const x = document.getElementById("toast"); return x.hidden ? "" : x.textContent; });

	console.log("Saving a site");
	for (const [how, keep] of [["enter", true], ["button", true], ["enter-in-name", true], ["cancel", false], ["escape", false]]) {
		await page.evaluate(() => H.openBmDialog());
		await page.fill("#bmUrl", how + "-test.com:8080/a");
		if (how === "enter") await page.press("#bmUrl", "Enter");
		else if (how === "button") await page.click("#bmSave");
		else if (how === "enter-in-name") await page.press("#bmName", "Enter");
		else if (how === "cancel") await page.click("#bmForm [data-close]");
		else await page.keyboard.press("Escape");
		await page.waitForTimeout(300);
		check(`${how}: the site is ${keep ? "saved" : "not saved"} and the window closes`, (await has("bookmark", how + "-test.com:8080")) === keep && (await stored(how + "-test.com:8080")) === keep && !(await isOpen("bmDialog")));
	}
	await page.evaluate(() => H.openBmDialog());
	await page.fill("#bmUrl", "not an address");
	await page.press("#bmUrl", "Enter");
	check("a wrong address says so and stays open", (await isOpen("bmDialog")) && (await page.isVisible("#bmError")));
	await page.click('#bmKind [data-kind="folder"]');
	await page.fill("#bmName", "  ");
	await page.press("#bmName", "Enter");
	check("a folder without a name says so and stays open", (await isOpen("bmDialog")) && (await page.isVisible("#bmError")));
	await page.fill("#bmName", "Outer");
	await page.press("#bmName", "Enter");
	await page.waitForTimeout(200);
	check("a folder is saved with Enter", await has("folder", "Outer"));
	check("editing a site that another tab deleted saves it again", await page.evaluate(() => {
		const b = Store.add("bookmark", { title: "Gone", url: "https://gone.com/" });
		H.openBmDialog(b);
		Store.remove(b.id);
		document.getElementById("bmName").value = "Gone 2";
		document.getElementById("bmSave").click();
		return Store.list("bookmark").some((x) => x.title === "Gone 2");
	}));
	check("an edited starter site is not dropped as a copy", await page.evaluate(() => {
		const s = Store.list("bookmark").find((x) => x.seed);
		Store.update(s.id, { title: "Mine" });
		const other = { items: { zz: { ...Store.get().items[s.id], id: "zz", title: "Google", seed: true } }, settings: {} };
		return Store.merge(Store.get(), other).items[s.id].title === "Mine";
	}));

	console.log("Other windows save with Enter");
	await page.evaluate(() => Todos.openEditor(null));
	await page.fill("#taskTitle", "Enter task");
	await page.press("#taskTitle", "Enter");
	await page.evaluate(() => document.getElementById("addBoardBtn").click());
	await page.fill("#boardName", "Enter board");
	await page.press("#boardName", "Enter");
	await page.evaluate(() => document.querySelector("#tripCard .trip-add").click());
	await page.fill("#tripTitle", "Enter trip");
	await page.fill("#tripDate", "2035-01-01");
	await page.press("#tripTitle", "Enter");
	await page.waitForTimeout(200);
	check("task, board and countdown", (await has("todo", "Enter task")) && (await has("board", "Enter board")) && (await has("trip", "Enter trip")));
	await page.evaluate(() => document.getElementById("newNote").click());
	await page.fill("#noteTitleInput", "Enter note");
	await page.press("#noteTitleInput", "Enter");
	await page.keyboard.type("the text");
	check("Enter in a note's title goes on to its text", (await isOpen("noteDialog")) && (await page.inputValue("#noteBodyInput")) === "the text");
	await page.click("#noteDialog [data-close]");
	await page.waitForTimeout(150);
	check("the note is saved", await has("note", "the text"));
	await page.evaluate(() => H.settingsSection ? H.settingsSection("profile") : document.getElementById("settingsBtn").click());
	await page.waitForTimeout(300);
	await page.evaluate(() => { for (let x = document.getElementById("nameInput"); x; x = x.parentElement) x.hidden = false; document.getElementById("nameInput").select(); });
	await page.focus("#nameInput");
	await page.keyboard.type("Sam");
	await page.keyboard.press("Enter");
	check("Enter in a settings box saves it and keeps the settings open", (await isOpen("settingsDialog")) && (await page.evaluate(() => H.setting("name"))) === "Sam");
	await page.click("#settingsDialog .set-close");
	const paste = (sites) => page.evaluate((s) => { H.openBrowserImport(); const ta = document.getElementById("ibNtpPaste"); ta.value = JSON.stringify(s); ta.dispatchEvent(new Event("input")); }, sites);
	await paste(["https://imp1.com/", "https://imp2.com/"]);
	await page.fill("#ibFilter", "imp1");
	await page.press("#ibFilter", "Enter");
	check("Enter in the import filter only filters", (await isOpen("importBmDialog")) && !(await has("bookmark", "imp1")));
	await page.click("#ibAdd");
	await page.waitForTimeout(200);
	check("picked sites are added", (await has("bookmark", "imp1")) && (await has("bookmark", "imp2")));
	await paste(["https://imp3.com/"]);
	await page.keyboard.press("Escape");
	await page.waitForTimeout(200);
	check("Escape adds nothing, also after an earlier import", !(await has("bookmark", "imp3")));

	console.log("Menus and messages inside windows");
	const outer = await page.evaluate(() => {
		const o = Store.list("folder").find((f) => f.title === "Outer"), i = Store.add("folder", { title: "Inner", emoji: "📁", folder: o.id });
		Store.add("bookmark", { title: "In1", url: "https://in1.com/", folder: i.id });
		return o.id;
	});
	await page.click(`#bookmarkList [data-id="${outer}"] .bm-open`);
	await page.waitForTimeout(350);
	await page.click('#folderList .bm:has-text("Inner") .bm-open');
	await page.hover('#folderList .bm:has-text("In1")');
	await page.click('#folderList .bm:has-text("In1") .bm-edit');
	check("the ⋯ menu opens next to its button", await page.evaluate(() => { const m = document.querySelector(".menu-root").getBoundingClientRect(), b = document.querySelector('#folderList .bm-edit').getBoundingClientRect(); return Math.abs(m.top - b.bottom) < 12 || Math.abs(m.bottom - b.top) < 12; }));
	await page.click(".menu-root .menu-item.danger");
	await page.waitForTimeout(150);
	const gone = !(await has("bookmark", "in1.com"));
	await page.click("#toast .link-btn");
	check("deleting inside a folder works, and so does Undo", gone && (await has("bookmark", "in1.com")));
	await page.click('#folderList .bm:has-text("In1") .bm-edit');
	await page.keyboard.press("Escape");
	await page.waitForTimeout(100);
	check("Escape closes the menu and not the folder", (await isOpen("folderDialog")) && !(await page.$(".menu-root")));
	await page.click("#folderEdit");
	await page.click("#bmDelete");
	await page.waitForTimeout(300);
	check("deleting the open folder goes up to its parent", (await isOpen("folderDialog")) && (await page.textContent("#folderTitle")) === "Outer");
	await page.keyboard.press("Escape");

	console.log("Nothing opens in front of someone who is writing");
	await page.fill("#searchInput", "hello");
	check("not while there is text in a box", !(await page.evaluate(() => H.mayInterrupt())));
	await page.fill("#searchInput", "");

	console.log("When the browser can't save");
	await page.evaluate(() => { window.realSet = chrome.storage.local.set; chrome.storage.local.set = () => Promise.reject(new Error("QUOTA_BYTES quota exceeded")); H.openBmDialog(); });
	await page.fill("#bmUrl", "full.com");
	await page.press("#bmUrl", "Enter");
	await page.waitForTimeout(400);
	check("it says that it was not saved", (await toastText()) === (await page.evaluate(() => t("saveFailed"))), await toastText());
	await page.evaluate(() => { chrome.storage.local.set = window.realSet; return Store.flush(); });
	check("and saves it as soon as it can", await stored("full.com"));

	console.log("Two tabs");
	const tab2 = await newTab();
	await Promise.all([page.evaluate(() => Store.add("note", { title: "from tab 1", body: "" })), tab2.evaluate(() => Store.add("note", { title: "from tab 2", body: "" }))]);
	await page.waitForTimeout(900);
	check("changes made at the same moment in two tabs are both kept", (await stored("from tab 1")) && (await stored("from tab 2")));
	await page.evaluate(() => chrome.storage.local.set({ kamyar_inbox: [{ url: "https://later.com/a", title: "Later A" }] }));
	await page.waitForTimeout(700);
	check("a link saved from the right-click menu is added once", (await page.evaluate(() => Store.list("later").filter((x) => x.url === "https://later.com/a").length)) === 1 && !(await page.evaluate(async () => (await chrome.storage.local.get("kamyar_inbox")).kamyar_inbox)));
	await page.evaluate(() => chrome.storage.local.set({ kamyar_focus: { on: true, sites: ["x.com", "https://www.youtube.com/feed"] } }));
	await page.waitForTimeout(400);
	const rules = await sw.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).map((r) => r.condition.requestDomains));
	check("focus mode blocks the chosen sites and no look-alikes", JSON.stringify(rules) === '[["x.com"],["youtube.com"]]', rules);
	await page.evaluate(() => chrome.storage.local.set({ kamyar_focus: { on: false, sites: [] } }));
	await tab2.close();

	console.log("Numbers, dates and times");
	const nums = await page.evaluate(() => [["12,50", 12.5], ["1,200.50", 1200.5], ["1.200,50", 1200.5], ["۱۲٬۵۰۰", 12500], ["1,200", 1200], ["0,125", 0.125]].filter(([s, n]) => H.parseNum(s) !== n));
	check("amounts are read in every way of writing", nums.length === 0, nums);
	const sums = await page.evaluate(() => [["1,5 kg in lb", "3.30693393"], ["-2^2", "-4"], ["2*-3", "-6"], ["200+10%", "220"]].filter(([q, a]) => H.calcAnswer(q)?.copy !== a));
	check("the calculator knows decimal commas, signs and percent", sums.length === 0, sums);
	const late = await page.evaluate(() => {
		const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return EvCore.dstr(d); };
		const x = Store.add("todo", { text: "Weekly", due: day(-10), repeat: "weekly", labels: [], priority: 0, done: false });
		document.getElementById("openTasksPage").click();
		return [x.id, day(4)];
	});
	await page.evaluate(([id]) => [...document.querySelectorAll(`#tasksPage [data-id="${id}"] input[type=checkbox], #tasksPage [data-id="${id}"] .check, #tasksPage [data-id="${id}"] button`)][0]?.click(), late);
	await page.waitForTimeout(150);
	check("a late repeating task moves to its next date from today on", (await page.evaluate((id) => Store.get().items[id].due, late[0])) === late[1], await page.evaluate((id) => Store.get().items[id].due, late[0]));
	await page.evaluate(() => document.getElementById("tasksPage").close());
	await page.evaluate(() => Events.openEditor(null));
	await page.fill("#evTitle", "Meeting");
	await page.fill("#evStart", "15:00");
	await page.fill("#evEnd", "16:00");
	await page.fill("#evStart", "17:30");
	await page.press("#evStart", "Tab");
	check("the end of an event follows a later start", (await page.inputValue("#evEnd")) === "18:30");
	await page.press("#evTitle", "Enter");
	check("the event is saved with Enter", await has("event", "Meeting"));
	await page.evaluate(() => { H.showView("tools"); const i = document.getElementById("habitTarget") || document.getElementById("goalTarget"); i.value = ""; i.focus(); i.id === "goalTarget" && (window.g = 1); });
	await page.keyboard.insertText("۱۲");
	check("Persian digits can be typed in number boxes", (await page.evaluate(() => document.activeElement.value)) === "12", await page.evaluate(() => [document.activeElement.id, document.activeElement.value]));

	const fixed = await newTab((p) => p.clock.setFixedTime(new Date("2026-06-10T10:20:45Z")));
	const offs = await fixed.evaluate(() => [...document.querySelectorAll("#wcList small")].map((x) => x.textContent));
	check("the world clock is right in every second of a minute", offs.length >= 3 && offs.every((x) => !/:(01|59)/.test(x)), offs);
	check("the home page says that rates could not be loaded", (await fixed.textContent("#tickerList")).includes(await fixed.evaluate(() => t("ratesFail"))));
	await fixed.close();

	check("no page errors", errors.length === 0, errors);
	await ctx.close();
	console.log(`\n${passed} passed, ${failed} failed`);
	process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
