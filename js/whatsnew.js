/* "What's new": after Rubi updates itself, a small window shows what came in each version since the last one
 * the person had, with buttons to try the new things. It can be opened again from Settings › About.
 * The notes ship with Rubi, so nothing is fetched. */
(function () {
	"use strict";
	const { $, el } = H;
	const vnum = (v) => (I18n.lang === "fa" ? v.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]) : v);
	// [version, [[icon, fa, en, fr, de, action?]...]]  action: "fun:<card>" or "set:<section>"
	const NOTES = [
		["5.7.1", [
			["✅", "ذخیره با کلید Enter درست شد: قبلاً در پنجره‌ی سایت، کار، بورد و شمارش معکوس، Enter همه‌چیز را بی‌صدا دور می‌ریخت", "Saving with Enter works: in the windows for sites, tasks, boards and countdowns, Enter used to throw everything away without a word", "Enregistrer avec Entrée fonctionne : dans les fenêtres des sites, tâches, tableaux et comptes à rebours, Entrée jetait tout sans rien dire", "Speichern mit Enter klappt: In den Fenstern für Websites, Aufgaben, Boards und Countdowns hat Enter bisher alles stillschweigend verworfen"],
			["💾", "اگر چیزی ذخیره نشود، روبی همان لحظه می‌گوید و خودش دوباره تلاش می‌کند؛ تغییرهای هم‌زمان در دو تب هم گم نمی‌شوند", "If something can't be saved, Rubi says so right away and tries again by itself; changes made in two tabs at once are no longer lost", "Si quelque chose ne peut pas être enregistré, Rubi le dit tout de suite et réessaie tout seul ; les changements faits dans deux onglets à la fois ne se perdent plus", "Wenn etwas nicht gespeichert werden kann, sagt Rubi es sofort und versucht es selbst noch einmal; gleichzeitige Änderungen in zwei Tabs gehen nicht mehr verloren"],
			["📁", "منوی ⋯ و دکمه‌ی «برگرداندن» داخل پوشه‌ها هم کار می‌کنند", "The ⋯ menu and the Undo button also work inside folders", "Le menu ⋯ et le bouton Annuler fonctionnent aussi dans les dossiers", "Das ⋯-Menü und „Rückgängig“ funktionieren auch in Ordnern"],
			["🛠️", "ده‌ها ایراد دیگر رفع شد: کارهای تکراری عقب‌افتاده، رویدادهای بعد از نیمه‌شب، ساعت جهانی، ماشین‌حساب، تقویم گوگل و عددهای فارسی", "Dozens of other fixes: late repeating tasks, events that end after midnight, the world clock, the calculator, Google Calendar and number boxes", "Des dizaines d'autres corrections : tâches répétées en retard, événements qui finissent après minuit, horloge mondiale, calculatrice, Google Agenda et champs de nombres", "Dutzende weitere Korrekturen: überfällige wiederkehrende Aufgaben, Termine über Mitternacht, Weltuhr, Rechner, Google Kalender und Zahlenfelder"]
		]],
		["5.7.0", [
			["📅", "تقویم گوگل حالا خیلی راحت‌تر وصل می‌شود: یک کارت تازه با دکمه‌ی گوگل، که از همان شروع کار هم پیشنهاد می‌شود", "Connecting Google Calendar is much easier: a new card with one Google button, also offered right at the start", "Connecter Google Agenda est bien plus simple : une nouvelle carte avec un seul bouton Google, proposée dès le début", "Google Kalender verbinden ist viel einfacher: eine neue Karte mit einem Google-Knopf, gleich zu Beginn angeboten", "set:calendar/google"],
			["✍️", "کارت تقویم جمع‌وجور شد: نشانگر را روی هر روز نگه دار تا پنجره‌ی کوچک رویدادهایش باز شود، و روی تاریخ زیر نام ماه بزن تا رویداد تازه بنویسی", "A smaller calendar card: rest the pointer on any day and a little window shows its events; click the date under the month's name to add one", "Une carte calendrier plus compacte : passez sur un jour, une petite fenêtre montre ses événements ; cliquez sur la date sous le mois pour en ajouter un", "Eine kompaktere Kalenderkarte: Zeig auf einen Tag, und ein kleines Fenster zeigt seine Termine; klick auf das Datum unter dem Monat für einen neuen"],
			["🖨", "چاپ و PDF ماه حالا رویدادهای تقویم گوگل را هم دارد؛ اگر روزی جا نداشت، فهرست کامل در صفحه‌ی دوم می‌آید", "The printed month and PDF now include Google Calendar events; when a day is too full, the complete list follows on a second page", "Le mois imprimé ou en PDF inclut les événements Google Agenda ; si un jour déborde, la liste complète suit en page 2", "Der gedruckte Monat und das PDF enthalten jetzt Google-Termine; ist ein Tag zu voll, folgt die ganze Liste auf Seite 2"],
			["🗂", "تنظیمات جمع‌وجور شد: هر بخش چند زبانه دارد و بالای فهرست می‌توانی هر تنظیمی را جستجو کنی", "Settings are tidier: sections are split into tabs, and you can search for any setting", "Réglages mieux rangés : des onglets dans chaque section et une recherche", "Aufgeräumte Einstellungen: Tabs in jedem Bereich und eine Suche", "set:general"],
			["🔄", "نسخه‌ی تازه خودش نصب می‌شود، حتی اگر همیشه یک تب روبی باز باشد: وقتی پشت کامپیوتر نیستی", "New versions install by themselves even if a Rubi tab is always open: while you are away from the computer", "Les nouvelles versions s’installent seules, même avec un onglet Rubi toujours ouvert : pendant votre absence", "Neue Versionen installieren sich selbst, auch wenn immer ein Rubi-Tab offen ist: während du weg bist"],
		]],
		["5.6.0", [
			["🐾", "حیوان‌ها برگشتند، این بار پیکسلی و سبک: تا پنج گربه، سگ، خرگوش یا روباه پایین صفحه راه می‌روند، چرت می‌زنند، با نوازش خرخر می‌کنند، با کشیدن بلند و پرت می‌شوند، برای غذا می‌آیند و دنبال کاموا می‌دوند", "The pets are back, now in light pixel art: up to five cats, pups, rabbits or a fox walk along the bottom of the page, nap, purr when stroked, can be picked up and tossed, come for food and chase a ball of yarn", "Les animaux reviennent, en pixel art léger : jusqu’à cinq chats, chiots, lapins ou un renard se promènent en bas de la page, font la sieste, ronronnent sous la caresse, se laissent prendre et lancer, viennent manger et courent après une pelote", "Die Tiere sind zurück, jetzt in leichter Pixelkunst: bis zu fünf Katzen, Welpen, Hasen oder ein Fuchs laufen unten über die Seite, machen Nickerchen, schnurren beim Streicheln, lassen sich hochheben und werfen, kommen zum Fressen und jagen ein Wollknäuel", "fun:pet"],
		]],
		["5.5.0", [
			["🧭", "راه‌اندازی اول کار حالا همه‌چیز را می‌پرسد: موتور جستجو، رنگ و فونت و اندازه‌ی صفحه، پس‌زمینه (عکس روز بینگ، عکس‌های چرخشی، عکس‌های خودت) و تقویم و تقویم گوگل", "The first-run setup now covers everything: search engine, colours, font and page size, the background (Bing's picture of the day, a rotating set, your own pictures) and the calendar with Google Calendar", "La configuration initiale couvre tout : moteur de recherche, couleurs, police et taille, fond (image du jour Bing, série tournante, vos images) et calendrier avec Google Agenda", "Die Ersteinrichtung fragt jetzt alles ab: Suchmaschine, Farben, Schrift und Größe, Hintergrund (Bing-Bild des Tages, wechselnde Auswahl, eigene Bilder) und Kalender mit Google Kalender", "set:background"],
			["💾", "تنظیمات پس‌زمینه‌ی چرخشی با حساب گوگلت به کامپیوترهای دیگر هم می‌رود، و فایل پشتیبان حالا آمار تمرکز، سایت‌های حالت تمرکز، تقویم‌های گوگل و چیدمان را هم نگه می‌دارد", "Your rotating-background choices now travel to your other computers, and the backup file also keeps focus history, focus-mode sites, Google calendars and layout choices", "Vos choix de fond tournant suivent sur vos autres ordinateurs, et la sauvegarde garde aussi l’historique de concentration, les sites du mode concentration, les agendas Google et la disposition", "Deine Einstellungen für den wechselnden Hintergrund kommen jetzt auf deine anderen Computer, und das Backup enthält auch Fokus-Verlauf, Fokus-Seiten, Google-Kalender und Layout", "set:data"],
			["⚡", "تب جدید حدود یک‌سوم سریع‌تر باز می‌شود و روبی سبک‌تر شد", "New tabs open about a third faster and Rubi got lighter", "Les nouveaux onglets s’ouvrent environ un tiers plus vite et Rubi est plus léger", "Neue Tabs öffnen etwa ein Drittel schneller, und Rubi ist leichter"],
			["🌐", "سایت‌هایی که آیکون ندارند حالا یک آیکون رنگی و مرتب می‌گیرند؛ نی‌نی‌سایت هم به سایت‌های ایرانی اضافه شد", "Sites without a logo now get a tidy coloured icon; Ninisite joins the Iranian sites", "Les sites sans logo reçoivent une jolie icône colorée ; Ninisite rejoint les sites iraniens", "Seiten ohne Logo bekommen jetzt ein schönes farbiges Symbol; Ninisite ist bei den iranischen Seiten dabei"],
			["🐾", "حیوان خانگی فعلاً برداشته شد", "The virtual pet is gone for now", "L’animal virtuel est retiré pour le moment", "Das virtuelle Haustier ist vorerst entfernt"],
		]],
		["5.3.0", [
			["🔁", "پس‌زمینه‌ی چرخشی: با ✓ گوشه‌ی هر عکس مجموعه‌ات را بساز (عکس‌های خودت، والپیپرهای آماده یا هر دو) و بگو با هر تب جدید یا هر چند ساعت، به ترتیب یا تصادفی عوض شود", "Rotating background: build a set with the ✓ on any picture (yours, ready-made or both) and have it change with every new tab or every few hours, in order or at random", "Fond tournant : composez une série avec le ✓ de chaque image (les vôtres, celles prêtes à l’emploi ou les deux) et changez-la à chaque onglet ou toutes les quelques heures, dans l’ordre ou au hasard", "Wechselnder Hintergrund: Stell mit dem ✓ an jedem Bild eine Auswahl zusammen (eigene, fertige oder beides) und lass sie bei jedem neuen Tab oder alle paar Stunden wechseln, der Reihe nach oder zufällig", "set:background"],
			["🌄", "عکس روز بینگ: هر روز یک عکس تازه و دیدنی، خودکار پس‌زمینه‌ی روبی می‌شود؛ عکس‌های هفت روز قبل را هم می‌توانی نگه داری", "Bing picture of the day: a fresh, beautiful photo becomes Rubi's background by itself every day; you can keep the last seven days' pictures too", "Image du jour Bing : chaque jour une nouvelle belle photo devient le fond de Rubi ; vous pouvez aussi garder celles des sept derniers jours", "Bing-Bild des Tages: Jeden Tag wird ein neues, schönes Foto von selbst Rubis Hintergrund; die Bilder der letzten sieben Tage kannst du auch behalten", "set:background"],
		]],
		["5.2.0", [
			["📜", "کارت تازه‌ی «در چنین روزی» زیر کارها و یادداشت‌ها؛ روی هر روز تقویم بزن تا تاریخ همان روز را نشان دهد", "A new \"On this day\" card under tasks and notes; click any day in the calendar to see its history", "Nouvelle carte « Ce jour-là » sous les tâches et notes ; cliquez sur un jour du calendrier pour voir son histoire", "Neue Karte „An diesem Tag“ unter Aufgaben und Notizen; klick auf einen Tag im Kalender, um seine Geschichte zu sehen"],
			["↔️", "نوار کناری را به سمت لبه‌ی صفحه بکش تا جمع شود؛ جمع‌شده در گوشه‌ی بالا می‌نشیند و با یک کلیک باز می‌شود", "Drag a side bar toward the screen edge to fold it; folded, it sits in the top corner and opens with a click", "Faites glisser une barre latérale vers le bord pour la replier ; repliée, elle se place dans le coin supérieur et s’ouvre d’un clic", "Zieh eine Seitenleiste zum Bildschirmrand, um sie einzuklappen; eingeklappt sitzt sie oben in der Ecke und öffnet sich mit einem Klick"],
			["👤", "عکس پروفایل حالا بالای نوار دوم است", "Your profile picture is now at the top of the second bar", "Votre photo de profil est désormais en haut de la deuxième barre", "Dein Profilbild ist jetzt oben auf der zweiten Leiste", "set:profile"],
			["📅", "جدول تقویم دلنشین‌تر شد", "The calendar looks softer and cleaner", "Le calendrier est plus doux et plus clair", "Der Kalender sieht weicher und aufgeräumter aus"],
			["🙈", "حالت پنهان حالا فقط فهرست را تار می‌کند، بدون هیچ نوشته‌ای؛ دکمه‌ی چشم نشان می‌دهد یا پنهان می‌کند", "The mask now only blurs the list, with no text; the eye button shows or hides it", "Le masque se contente de flouter la liste, sans texte ; l’œil l’affiche ou la masque", "Die Maske macht die Liste jetzt nur unscharf, ohne Text; das Auge zeigt oder verbirgt sie"],
		]],
		["5.1.0", [
			["👤", "عکس پروفایل حالا دکمه‌ی خودش را روی نوار دوم دارد و تنظیمات دوباره چرخ‌دنده شد", "Your profile picture has its own button on the second bar, and settings is a gear again", "Votre photo de profil a son propre bouton sur la deuxième barre, et les réglages redeviennent une roue dentée", "Dein Profilbild hat einen eigenen Knopf auf der zweiten Leiste, und die Einstellungen sind wieder ein Zahnrad", "set:profile"],
			["↔️", "هر دو نوار کناری جمع می‌شوند: جمع‌شده یکی لوگوی روبی و دیگری عکس پروفایلت را نشان می‌دهد", "Both side bars fold away: folded, one shows Rubi's logo and the other your profile picture", "Les deux barres latérales se replient : l’une montre le logo de Rubi, l’autre votre photo", "Beide Seitenleisten lassen sich einklappen: eingeklappt zeigt die eine Rubis Logo, die andere dein Profilbild"],
			["🙈", "حالت پنهان برای کارها، یادداشت‌ها و «بعداً بخوانم»، تا کسی که پشت سرت است نخواندشان", "A mask for tasks, notes and read-later, so nobody behind you reads them", "Un masque pour les tâches, les notes et « à lire plus tard », pour que personne ne les lise par-dessus votre épaule", "Eine Maske für Aufgaben, Notizen und Später lesen, damit niemand hinter dir mitliest"],
		]],
		["5.0.0", [
			["🏅", "۳۹ نشان تازه (روی هم ۷۹): برای کپسول زمان، فال، تنفس، آهنگ‌ساز، حیوان، ماراتن تمرکز، کاشف و کلکسیونر", "39 new badges (79 in all): for the time capsule, fortunes, breathing, the composer, your pet, focus marathons, explorer and collector", "39 nouveaux badges (79 au total) : capsule temporelle, voyance, respiration, compositeur, animal, marathon de concentration, explorateur et collectionneur", "39 neue Abzeichen (insgesamt 79): für Zeitkapsel, Orakel, Atmen, Komponist, Haustier, Fokus-Marathon, Entdecker und Sammler", "fun:badges"],
			["🌐", "سایت‌هایت را از صفحه‌ی اصلی کروم، اج یا فایرفاکس، از بوکمارک‌ها یا از یک فایل بوکمارک بیاور", "Bring your sites from Chrome's, Edge's or Firefox's new-tab page, your bookmarks or a bookmarks file", "Récupérez vos sites depuis la page Nouvel onglet de Chrome, Edge ou Firefox, vos favoris ou un fichier de favoris", "Hol deine Seiten von der Neuer-Tab-Seite von Chrome, Edge oder Firefox, aus Lesezeichen oder einer Lesezeichen-Datei", "set:data"],
			["🦊", "روبی حالا برای فایرفاکس هم هست", "Rubi now comes for Firefox too", "Rubi existe maintenant aussi pour Firefox", "Rubi gibt es jetzt auch für Firefox"],
			["📷", "تنظیمات کامل دوربین در تنظیمات › پس‌زمینه: پیش‌نمایش زنده، انتخاب دوربین، کیفیت ۱۰۸۰، محو کردن، روشنایی و بزرگ‌نمایی", "Full camera settings in Settings › Background: live preview, camera choice, 1080p, blur, brightness and zoom", "Réglages caméra complets dans Réglages › Fond : aperçu en direct, choix de caméra, 1080p, flou, luminosité et zoom", "Volle Kamera-Einstellungen unter Einstellungen › Hintergrund: Live-Vorschau, Kamerawahl, 1080p, Unschärfe, Helligkeit und Zoom", "set:background"],
			["🖥️", "روبی روی هر مانیتوری درست دیده می‌شود: روی صفحه‌های 2K، 4K و عریض خودش بزرگ می‌شود و «اندازه‌ی صفحه» را هم می‌توانی خودت انتخاب کنی", "Rubi fits every monitor: it grows by itself on 2K, 4K and ultrawide screens, and you can pick a page size yourself", "Rubi s’adapte à tous les écrans : il s’agrandit seul sur les écrans 2K, 4K et ultra-larges, et vous pouvez choisir la taille", "Rubi passt auf jeden Monitor: Auf 2K-, 4K- und Ultrawide-Bildschirmen wächst es mit, und du kannst die Seitengröße selbst wählen", "set:theme"],
			["💾", "پشتیبان امن‌تر: بازگردانی روی کامپیوتر تازه دیگر هیچ نشان یا آماری را پاک نمی‌کند", "Safer backups: restoring on a new computer never wipes a badge or a count again", "Sauvegardes plus sûres : une restauration sur un nouvel ordinateur n’efface plus aucun badge ni compteur", "Sicherere Backups: Eine Wiederherstellung auf einem neuen Computer löscht keine Abzeichen oder Zähler mehr", "set:data"],
			["🎁", "همین پنجره: بعد از هر به‌روزرسانی می‌بینی چه چیزهایی تازه است", "This window: after every update you see what's new", "Cette fenêtre : après chaque mise à jour, vous voyez les nouveautés", "Dieses Fenster: Nach jedem Update siehst du, was neu ist"],
		]],
		["4.7.0", [
			["🌦️", "آب‌وهوای زنده پشت صفحه: باران، برف، طوفان، مه و شب پرستاره با ماه واقعی", "Live weather behind the page: rain, snow, storm, fog and a starry night with the real moon", "Météo vivante derrière la page : pluie, neige, orage, brouillard et nuit étoilée avec la vraie lune", "Live-Wetter hinter der Seite: Regen, Schnee, Gewitter, Nebel und Sternennacht mit dem echten Mond", "fun:wxscene"],
			["🎼", "آهنگ‌ساز کوچک: سنتور، پیانو و نی با کیبورد در دستگاه‌های ایرانی", "Little composer: santour, piano and ney from the keyboard in the Persian dastgahs", "Petit compositeur : santour, piano et ney au clavier dans les dastgahs persans", "Kleiner Komponist: Santur, Klavier und Ney mit der Tastatur in den persischen Dastgahs", "fun:composer"],
		]],
		["4.6.0", [
			["💌", "کپسول زمان: نامه به خودِ آینده که تا روزش مهر و موم می‌ماند", "Time capsule: letters to your future self, sealed until their day", "Capsule temporelle : des lettres à votre futur vous, scellées jusqu’à leur jour", "Zeitkapsel: Briefe an dein zukünftiges Ich, versiegelt bis zu ihrem Tag", "fun:capsule"],
			["🔮", "فال تاروت، فال قهوه از عکس فنجان و توپ جادویی", "Tarot, a coffee-cup reading from a photo, and a magic ball", "Tarot, lecture du marc de café en photo et boule magique", "Tarot, Kaffeesatzlesen per Foto und eine Zauberkugel", "fun:fortune"],
			["🧘", "تمرین تنفس با دایره‌ی متحرک و صدای ملایم", "A breathing exercise with a moving circle and a soft sound", "Un exercice de respiration avec un cercle animé et un son doux", "Eine Atemübung mit wanderndem Kreis und sanftem Klang", "fun:breathe"],
		]],
		["4.5.0", [
			["🔭", "آسمان شب، برج و طالع روزانه، تغییر صدا و پس‌زمینه‌ی زنده با دوربین", "Night sky, daily horoscope, a voice changer and a live camera background", "Ciel nocturne, horoscope du jour, changeur de voix et fond caméra en direct", "Nachthimmel, Tageshoroskop, Stimmverzerrer und Live-Kamera-Hintergrund", "fun:sky"],
		]],
		["4.4.0", [
			["🎮", "بازی‌های استراحت ۲۰۴۸ و مار", "Break games 2048 and Snake", "Jeux de pause 2048 et Snake", "Pausenspiele 2048 und Snake", "fun:games"],
		]],
		["4.3.0", [
			["🎈", "صفحه‌ی سرگرمی: امروز در تاریخ، جشن‌ها، ضرب‌المثل روز و نشان‌ها", "The Fun page: today in history, celebrations, saying of the day and badges", "La page Loisirs : ce jour dans l’histoire, fêtes, proverbe du jour et badges", "Die Spaß-Seite: Heute in der Geschichte, Feste, Spruch des Tages und Abzeichen", "fun:history"],
		]],
	];
	const L = { fa: 1, en: 2, fr: 3, de: 4 };
	const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
	const VER = globalThis.chrome?.runtime?.getManifest ? chrome.runtime.getManifest().version : "";

	function go(action, dlg) {
		if (!action) return;
		dlg.close();
		const [kind, id] = action.split(":");
		if (kind === "set") return H.settingsSection(id);
		document.querySelector('.rail-btn[data-go="fun"]')?.click();
		setTimeout(() => { const c = document.getElementById("fun-" + id); if (c) { c.scrollIntoView({ block: "center", behavior: "smooth" }); c.classList.add("flash"); setTimeout(() => c.classList.remove("flash"), 1600); } }, 300);
	}
	/** Show the notes after `from` up to `to` (or all of them). */
	function show(from, to = VER, all = false) {
		const li = L[I18n.lang] || 2;
		const list = NOTES.filter(([v]) => (all || !from || cmp(v, from) > 0) && cmp(v, to) <= 0).slice(0, all ? 99 : 3);
		if (!list.length) return false;
		let dlg = $("whatsNewDialog");
		if (!dlg) { dlg = el("dialog", { id: "whatsNewDialog", class: "dialog wn-dlg" }); document.body.append(dlg); }
		dlg.replaceChildren(el("div", { class: "dialog-body" },
			el("div", { class: "wn-head" }, el("div", { class: "wn-gift", "aria-hidden": "true" }, "🎁"),
				el("div", { class: "grow" }, el("h3", {}, all ? t("wnAllTitle") : t("wnTitle", { v: vnum(to) })), el("small", { class: "muted" }, t("wnSub")))),
			el("div", { class: "wn-list" }, ...list.map(([v, items]) => el("section", {},
				el("h4", {}, t("updVersion", { v: vnum(v) })),
				el("ul", {}, ...items.map((it) => el("li", {}, el("span", { class: "wn-ic" }, it[0]), el("span", { class: "grow" }, it[li]),
					it[5] ? el("button", { type: "button", class: "btn btn-ghost small", onclick: () => go(it[5], dlg) }, t("wnTry")) : ""))))))),
			el("div", { class: "dialog-actions" },
				all ? el("span") : el("button", { type: "button", class: "link-btn", onclick: () => show(null, VER, true) }, t("wnAll")),
				el("span", { class: "grow" }),
				el("button", { type: "button", class: "btn", autofocus: true, onclick: () => dlg.close() }, t("wnOk"))));
		if (!dlg.open) dlg.showModal();
		if (!all) setTimeout(() => { const r = dlg.querySelector(".wn-gift")?.getBoundingClientRect(); if (r && window.Fx) Fx.confetti({ x: r.left + r.width / 2, y: r.top + r.height / 2, count: 60, power: 380, colors: "party" }); }, 250);
		return true;
	}
	// Settings › About: a button next to "Check for a new version"
	const chk = $("updCheck");
	if (chk) chk.after(el("button", { type: "button", class: "btn btn-ghost small", "data-i18n": "updWhatsNew", onclick: () => { $("settingsDialog").close(); show(null, VER, true); } }, t("updWhatsNew")));
	window.WhatsNew = { show, NOTES, cmp };
})();
