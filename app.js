/* Smile Line Dental — booking engine (client side, no backend) */
(function () {
  "use strict";

  var SERVICES = [
    { id: "exam",    name: "كشف وتشخيص شامل",      desc: "فحص كامل + خطة علاج مكتوبة",       price: 150,   from: false, dur: 20, icon: "i-scan",    doctor: "د. كريم منصور" },
    { id: "clean",   name: "تنظيف الجير وتلميع",     desc: "إزالة الجير والتصبغات + تلميع",     price: 800,   from: false, dur: 45, icon: "i-sparkle", doctor: "د. نهى سليم" },
    { id: "filling", name: "حشو تجميلي (كومبوزيت)",  desc: "حشو بلون السنة في نفس الجلسة",      price: 600,   from: true,  dur: 45, icon: "i-tooth",   doctor: "د. مريم عبد الرحمن" },
    { id: "root",    name: "علاج عصب (لبّ)",         desc: "علاج جذور بدون ألم على جلستين",     price: 1500,  from: true,  dur: 60, icon: "i-nerve",   doctor: "د. مريم عبد الرحمن" },
    { id: "ortho",   name: "استشارة تقويم أسنان",    desc: "تقييم وتصوير وخطة تقويم واضحة",     price: 200,   from: false, dur: 30, icon: "i-align",   doctor: "د. نهى سليم" },
    { id: "implant", name: "زراعة أسنان",            desc: "زرعة سويسرية بضمان 10 سنين",        price: 12000, from: true,  dur: 90, icon: "i-implant", doctor: "د. كريم منصور" }
  ];

  var HOURS = [[10 * 60, 14 * 60], [17 * 60, 21 * 60]]; // minutes from midnight
  var SLOT_STEP = 30;
  var CLOSED_DAY = 5; // Friday
  var DAYS_AHEAD = 14;
  var STORE_KEY = "smileline.bookings.v1";
  var DOW = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  var MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

  var state = { step: 1, serviceId: null, dateKey: null, time: null };

  /* ---------- helpers ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function dateKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseKey(k) { var p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fmtNum(n) { return n.toLocaleString("en-US"); }
  function fmtTime(mins) {
    var h = Math.floor(mins / 60), m = mins % 60;
    var suffix = h < 12 ? "ص" : "م";
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ":" + pad(m) + " " + suffix;
  }
  function serviceById(id) {
    for (var i = 0; i < SERVICES.length; i++) if (SERVICES[i].id === id) return SERVICES[i];
    return null;
  }
  function priceLabel(s) { return (s.from ? "من " : "") + fmtNum(s.price) + " ج.م"; }

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ((h >>> 0) % 1000) / 1000;
  }

  /* ---------- storage ---------- */
  function loadBookings() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveBookings(arr) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(arr)); } catch (e) {}
  }

  /* ---------- availability ---------- */
  function slotTimes() {
    var out = [];
    HOURS.forEach(function (w) {
      for (var t = w[0]; t + 30 <= w[1]; t += SLOT_STEP) out.push(t);
    });
    return out;
  }

  function isSeededTaken(key, mins) {
    var h = hash(key + "#" + mins);
    var hour = Math.floor(mins / 60);
    var threshold = hour < 14 ? 0.34 : 0.26; // mornings look busier
    return h < threshold;
  }

  function isTaken(key, mins) {
    if (isSeededTaken(key, mins)) return true;
    var list = loadBookings();
    for (var i = 0; i < list.length; i++) {
      if (list[i].dateKey === key && Number(list[i].mins) === mins) return true;
    }
    return false;
  }

  function isPastSlot(d, mins) {
    var today = new Date();
    if (dateKey(d) !== dateKey(today)) return false;
    var slot = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(mins / 60), mins % 60, 0, 0);
    return slot.getTime() < Date.now() + 60 * 60 * 1000; // 1h lead time
  }

  function availableTimes(d) {
    if (d.getDay() === CLOSED_DAY) return [];
    var key = dateKey(d);
    return slotTimes().filter(function (m) {
      return !isPastSlot(d, m) && !isTaken(key, m);
    });
  }

  function upcomingDays() {
    var out = [];
    var base = new Date();
    base.setHours(0, 0, 0, 0);
    for (var i = 0; i < DAYS_AHEAD; i++) {
      var d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      out.push(d);
    }
    return out;
  }

  function dayLabelShort(d) {
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var diff = Math.round((d - today) / 86400000);
    if (diff === 0) return "النهاردة";
    if (diff === 1) return "بكرة";
    return DOW[d.getDay()];
  }

  function fullDayLabel(d) {
    return DOW[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()];
  }

  /* ---------- hero next slot ---------- */
  function renderNextSlot() {
    var el = $("#nextSlot");
    if (!el) return;
    var days = upcomingDays();
    for (var i = 0; i < days.length; i++) {
      var times = availableTimes(days[i]);
      if (times.length) {
        el.textContent = dayLabelShort(days[i]) + " " + fmtTime(times[0]);
        return;
      }
    }
    el.textContent = "كلمنا لحجز ميعاد";
  }

  /* ---------- open state ---------- */
  function renderOpenState() {
    var el = $("#openState");
    if (!el) return;
    var now = new Date();
    var mins = now.getHours() * 60 + now.getMinutes();
    var open = now.getDay() !== CLOSED_DAY && HOURS.some(function (w) { return mins >= w[0] && mins < w[1]; });
    if (open) {
      el.className = "status-pill";
      el.innerHTML = '<span class="dot-live"></span> مفتوح الآن';
    } else {
      el.className = "status-pill off";
      el.textContent = now.getDay() === CLOSED_DAY ? "مغلق النهاردة (الجمعة)" : "مغلق الآن · يفتح 10:00 ص";
    }
  }

  /* ---------- service cards (marketing) ---------- */
  function renderServiceCards() {
    var host = $("#serviceCards");
    if (!host) return;
    host.innerHTML = SERVICES.map(function (s) {
      return '' +
        '<article class="service reveal">' +
          '<div class="service-top">' +
            '<span class="service-icon"><svg><use href="#' + s.icon + '"/></svg></span>' +
            '<h3>' + s.name + '</h3>' +
          '</div>' +
          '<p>' + s.desc + ' · مدة الجلسة ' + s.dur + ' دقيقة</p>' +
          '<div class="service-foot">' +
            '<span class="price">' + priceLabel(s) + '<small>شامل الكشف</small></span>' +
            '<button class="service-book" type="button" data-service="' + s.id + '">احجز</button>' +
          '</div>' +
        '</article>';
    }).join("");
    $$("[data-service]", host).forEach(function (btn) {
      btn.addEventListener("click", function () {
        pickService(btn.getAttribute("data-service"));
        goToStep(2);
        document.getElementById("book").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    observeReveals();
  }

  /* ---------- step 1: service picker ---------- */
  function renderServicePicker() {
    var host = $("#servicePicker");
    if (!host) return;
    host.innerHTML = SERVICES.map(function (s) {
      return '' +
        '<button class="pick' + (state.serviceId === s.id ? " sel" : "") + '" type="button" data-id="' + s.id + '">' +
          '<span class="pick-ic"><svg><use href="#' + s.icon + '"/></svg></span>' +
          '<span class="pick-main"><b>' + s.name + '</b><small>' + s.desc + ' · ' + s.dur + ' دقيقة</small></span>' +
          '<span class="pick-price">' + priceLabel(s) + '</span>' +
          '<span class="pick-check"><svg><use href="#i-check"/></svg></span>' +
        '</button>';
    }).join("");
    $$("[data-id]", host).forEach(function (btn) {
      btn.addEventListener("click", function () { pickService(btn.getAttribute("data-id")); });
    });
  }

  function pickService(id) {
    state.serviceId = id;
    $$("#servicePicker .pick").forEach(function (el) {
      el.classList.toggle("sel", el.getAttribute("data-id") === id);
    });
    $("#toStep2").disabled = false;
    renderSummary();
  }

  /* ---------- step 2: days ---------- */
  function renderDays() {
    var host = $("#days");
    if (!host) return;
    var days = upcomingDays();
    host.innerHTML = days.map(function (d) {
      var key = dateKey(d);
      var closed = d.getDay() === CLOSED_DAY;
      var free = closed ? 0 : availableTimes(d).length;
      var sel = state.dateKey === key;
      var tag = closed ? "مغلق" : (free === 0 ? "مكتمل" : "");
      return '' +
        '<button class="day' + (sel ? " sel" : "") + (closed || free === 0 ? " off" : "") + '" type="button" data-key="' + key + '"' + (closed || free === 0 ? " disabled" : "") + '>' +
          '<span class="dow">' + dayLabelShort(d) + '</span>' +
          '<span class="dnum">' + d.getDate() + '</span>' +
          '<span class="mon">' + MONTHS[d.getMonth()] + '</span>' +
          (tag ? '<span class="tag">' + tag + '</span>' : "") +
        '</button>';
    }).join("");
    $$("[data-key]", host).forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.dateKey = btn.getAttribute("data-key");
        state.time = null;
        renderDays();
        renderSlots();
        $("#toStep3").disabled = false;
        renderSummary();
      });
    });
    var selEl = host.querySelector(".day.sel");
    if (selEl && selEl.scrollIntoView) selEl.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }

  /* ---------- step 3: slots ---------- */
  function renderSlots() {
    var host = $("#slotsArea");
    if (!host) return;
    if (!state.dateKey) { host.innerHTML = '<p class="slots-empty">اختار اليوم الأول.</p>'; return; }
    var d = parseKey(state.dateKey);
    $("#dayLabel").textContent = fullDayLabel(d);
    var all = slotTimes();
    var morning = all.filter(function (m) { return m < 14 * 60 && !isPastSlot(d, m); });
    var evening = all.filter(function (m) { return m >= 17 * 60 && !isPastSlot(d, m); });

    function group(title, list) {
      if (!list.length) return "";
      var cells = list.map(function (m) {
        var taken = isTaken(state.dateKey, m) || isPastSlot(d, m);
        var sel = state.time === m;
        return '<button class="slot' + (taken ? " taken" : "") + (sel ? " sel" : "") + '" type="button" data-time="' + m + '"' + (taken ? " disabled" : "") + '>' + fmtTime(m) + '</button>';
      }).join("");
      return '<p class="period">' + title + '</p><div class="slots">' + cells + '</div>';
    }

    var free = availableTimes(d).length;
    if (!free) {
      host.innerHTML = '<p class="slots-empty">كل مواعيد اليوم دا محجوزة. جرّب يوم تاني من فوق.</p>';
      return;
    }
    host.innerHTML = group("الفترة الصباحية", morning) + group("الفترة المسائية", evening);
    $$("[data-time]", host).forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.time = Number(btn.getAttribute("data-time"));
        $$("#slotsArea .slot").forEach(function (el) { el.classList.toggle("sel", Number(el.getAttribute("data-time")) === state.time); });
        $("#toStep4").disabled = false;
        renderSummary();
      });
    });
  }

  /* ---------- step 4: summary ---------- */
  function renderSummary() {
    var host = $("#summaryBox");
    if (!host) return;
    var s = serviceById(state.serviceId);
    var d = state.dateKey ? parseKey(state.dateKey) : null;
    host.innerHTML =
      '<div class="summary-row"><span>الخدمة</span><b>' + (s ? s.name : "—") + '</b></div>' +
      '<div class="summary-row"><span>الطبيب</span><b>' + (s ? s.doctor : "—") + '</b></div>' +
      '<div class="summary-row"><span>اليوم</span><b>' + (d ? fullDayLabel(d) : "—") + '</b></div>' +
      '<div class="summary-row"><span>الميعاد</span><b>' + (state.time != null ? fmtTime(state.time) : "—") + '</b></div>' +
      '<div class="summary-row total"><span>التكلفة التقديرية</span><b>' + (s ? priceLabel(s) : "—") + '</b></div>';
  }

  /* ---------- steps navigation ---------- */
  function goToStep(n) {
    state.step = n;
    $$("#steps .step").forEach(function (el) {
      var k = Number(el.getAttribute("data-step"));
      el.classList.toggle("active", k === n);
      el.classList.toggle("done", k < n);
    });
    $$(".pane").forEach(function (p, i) { p.classList.toggle("on", i === n - 1); });
    $("#bookingBody").classList.remove("hide");
    $("#doneView").classList.remove("on");
    $("#steps").style.display = "";
    if (n === 2) renderDays();
    if (n === 3) renderSlots();
    if (n === 4) renderSummary();
  }

  function showDone() {
    $$(".pane").forEach(function (p) { p.classList.remove("on"); });
    $("#steps").style.display = "none";
    $("#doneView").classList.add("on");
  }

  /* ---------- validation + submit ---------- */
  function validName(v) { return v.trim().replace(/\s+/g, " ").length >= 3; }
  function validPhone(v) { return /^01[0125]\d{8}$/.test(v.replace(/\s|-/g, "")); }

  function setError(input, errEl, on) {
    input.classList.toggle("err", on);
    errEl.classList.toggle("on", on);
    input.setAttribute("aria-invalid", on ? "true" : "false");
  }

  function submitBooking(e) {
    e.preventDefault();
    var nameEl = $("#pName"), phoneEl = $("#pPhone"), noteEl = $("#pNote");
    var nameOk = validName(nameEl.value);
    var phoneOk = validPhone(phoneEl.value);
    setError(nameEl, $("#nameErr"), !nameOk);
    setError(phoneEl, $("#phoneErr"), !phoneOk);
    if (!nameOk) { nameEl.focus(); return; }
    if (!phoneOk) { phoneEl.focus(); return; }

    if (isTaken(state.dateKey, state.time)) {
      alert("الميعاد دا اتحجز في نفس اللحظة. اختار ميعاد تاني.");
      state.time = null;
      goToStep(3);
      return;
    }

    var s = serviceById(state.serviceId);
    var id = "SL-" + String(Math.floor(100000 + Math.random() * 899999));
    var booking = {
      id: id,
      serviceId: state.serviceId,
      dateKey: state.dateKey,
      mins: state.time,
      name: nameEl.value.trim().replace(/\s+/g, " "),
      phone: phoneEl.value.replace(/\s|-/g, ""),
      note: noteEl.value.trim(),
      doctor: s.doctor,
      createdAt: new Date().toISOString()
    };
    var list = loadBookings();
    list.push(booking);
    saveBookings(list);

    renderTicket(booking);
    renderMyBookings();
    renderNextSlot();
    showDone();
    document.getElementById("book").scrollIntoView({ behavior: "smooth", block: "start" });
    $("#doneView").setAttribute("tabindex", "-1");
    $("#doneView").focus({ preventScroll: true });
  }

  function renderTicket(b) {
    var s = serviceById(b.serviceId);
    var d = parseKey(b.dateKey);
    $("#bkNo").textContent = b.id;
    $("#ticketRows").innerHTML =
      '<div class="ticket-row"><span>الخدمة</span><b>' + s.name + '</b></div>' +
      '<div class="ticket-row"><span>الطبيب</span><b>' + b.doctor + '</b></div>' +
      '<div class="ticket-row"><span>اليوم</span><b>' + fullDayLabel(d) + '</b></div>' +
      '<div class="ticket-row"><span>الميعاد</span><b>' + fmtTime(b.mins) + '</b></div>' +
      '<div class="ticket-row"><span>الاسم</span><b>' + b.name + '</b></div>' +
      '<div class="ticket-row"><span>الموبايل</span><b dir="ltr">' + b.phone + '</b></div>' +
      '<div class="ticket-row"><span>التكلفة التقديرية</span><b>' + priceLabel(s) + '</b></div>';
  }

  function renderMyBookings() {
    var host = $("#myBookings");
    if (!host) return;
    var todayKey = dateKey(new Date());
    var list = loadBookings().filter(function (b) { return b.dateKey >= todayKey; })
      .sort(function (a, b) { return (a.dateKey + a.mins) < (b.dateKey + b.mins) ? -1 : 1; });
    if (!list.length) { host.innerHTML = ""; return; }
    host.innerHTML = '<h4>حجوزاتك القادمة</h4>' + list.map(function (b) {
      var s = serviceById(b.serviceId) || { name: "خدمة" };
      var d = parseKey(b.dateKey);
      return '<div class="bk-item">' +
        '<span><span class="t">' + s.name + '</span><br><span class="s">' + fullDayLabel(d) + ' · ' + fmtTime(b.mins) + ' · ' + b.id + '</span></span>' +
        '<button class="bk-cancel" type="button" data-cancel="' + b.id + '">إلغاء</button>' +
      '</div>';
    }).join("");
    $$("[data-cancel]", host).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-cancel");
        saveBookings(loadBookings().filter(function (b) { return b.id !== id; }));
        renderMyBookings();
        renderDays();
        renderSlots();
        renderNextSlot();
      });
    });
  }

  /* ---------- reveals + mobile bar ---------- */
  var io = null;
  function observeReveals() {
    if (!("IntersectionObserver" in window)) {
      $$(".reveal").forEach(function (el) { el.classList.add("in"); });
      return;
    }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });
    }
    $$(".reveal").forEach(function (el) { if (!el.classList.contains("in")) io.observe(el); });
  }

  function initMobileBar() {
    var bar = $("#mobileBar");
    if (!bar) return;
    var bookSec = document.getElementById("book");
    function onScroll() {
      var y = window.scrollY || window.pageYOffset;
      var rect = bookSec.getBoundingClientRect();
      var inBooking = rect.top < window.innerHeight * 0.85 && rect.bottom > 120;
      bar.classList.toggle("show", y > 520 && !inBooking);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ---------- boot ---------- */
  document.addEventListener("DOMContentLoaded", function () {
    renderServiceCards();
    renderServicePicker();
    renderDays();
    renderSlots();
    renderSummary();
    renderNextSlot();
    renderOpenState();
    renderMyBookings();
    observeReveals();
    initMobileBar();

    $("#toStep2").addEventListener("click", function () { if (state.serviceId) goToStep(2); });
    $("#toStep3").addEventListener("click", function () { if (state.dateKey) goToStep(3); });
    $("#toStep4").addEventListener("click", function () { if (state.time != null) goToStep(4); });
    $$("[data-back]").forEach(function (btn) {
      btn.addEventListener("click", function () { goToStep(Number(btn.getAttribute("data-back"))); });
    });
    $("#bookForm").addEventListener("submit", submitBooking);
    $("#againBtn").addEventListener("click", function () {
      state = { step: 1, serviceId: null, dateKey: null, time: null };
      renderServicePicker();
      renderDays();
      renderSlots();
      renderSummary();
      $("#toStep2").disabled = true;
      $("#toStep3").disabled = true;
      $("#toStep4").disabled = true;
      $("#pName").value = ""; $("#pPhone").value = ""; $("#pNote").value = "";
      setError($("#pName"), $("#nameErr"), false);
      setError($("#pPhone"), $("#phoneErr"), false);
      goToStep(1);
      document.getElementById("book").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("#pPhone").addEventListener("input", function (e) {
      e.target.value = e.target.value.replace(/[^\d]/g, "").slice(0, 11);
    });
    $("#year").textContent = new Date().getFullYear();
  });
})();
