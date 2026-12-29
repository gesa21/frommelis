/* Meli's interest page. Plain JavaScript, no build step, no libraries.
   Dishes come from menu.json. Prices and api_base come from config.json. */

/* CONFIG. Orgesa: replace the 5 values marked HERE with your Google Form details.
   The steps are in README.md. Until they are filled in, or api_base is set in config.json,
   every visitor gets the WhatsApp button. */
var CONFIG = {
  FORM_ID: "FORM_ID_HERE",
  ENTRY_NAME: "ENTRY_ID_HERE",
  ENTRY_EMAIL: "ENTRY_ID_HERE",
  ENTRY_PHONE: "ENTRY_ID_HERE",
  ENTRY_AREA: "ENTRY_ID_HERE",
  WHATSAPP: "447414962803"
};

(function () {
  "use strict";

  window.melisReady = true;

  var STORE_KEY = "melis_leads";
  var FIELDS = ["name", "email", "phone", "area"];
  var root = document.documentElement;
  var reduceMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;

  function byId(id) { return document.getElementById(id); }
  function clean(v) { return String(v == null ? "" : v).replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "").trim(); }

  /* Site data. Settings and dishes live in 2 JSON files, so nothing here repeats a price or a dish. */

  var config = null;

  function getJson(path) {
    try {
      return fetch(path, { cache: "no-store" }).then(function (res) {
        if (res.ok === false) { throw new Error(path + " " + res.status); }
        return res.json();
      });
    } catch (e) {
      return Promise.reject(e);
    }
  }

  var configLoad = getJson("config.json").then(function (data) {
    config = data;
    return data;
  });

  /* Google Form settings. Accepts the bare code, or a whole pasted link. */

  function formId() {
    var raw = clean(CONFIG.FORM_ID);
    var m = raw.match(/\/d\/e\/([A-Za-z0-9_-]+)/);
    if (m) { raw = m[1]; }
    if (raw.indexOf("HERE") > -1) { return ""; }
    return /^[A-Za-z0-9_-]{25,}$/.test(raw) ? raw : "";
  }

  function entryId(v) {
    var m = clean(v).match(/(\d{5,})/);
    return m ? m[1] : "";
  }

  function entryIds() {
    return [CONFIG.ENTRY_NAME, CONFIG.ENTRY_EMAIL, CONFIG.ENTRY_PHONE, CONFIG.ENTRY_AREA].map(entryId);
  }

  function formReady() {
    if (formId() === "") { return false; }
    var ids = entryIds();
    var filled = ids.filter(function (id) { return id.length > 0; });
    var unique = ids.filter(function (id, i) { return ids.indexOf(id) === i; });
    return filled.length === 4 && unique.length === 4;
  }

  /* Every submission is mirrored on the device, so nothing typed is lost. */

  function loadLeads() {
    try {
      var list = JSON.parse(localStorage.getItem(STORE_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveLeads(list) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(list));
    } catch (e) {
      /* Storage can be blocked in some private browsing modes. The form still works. */
    }
  }

  function addLead(data) {
    var lead = {
      id: String(Date.now()),
      saved: new Date().toISOString(),
      name: data.name,
      email: data.email,
      phone: data.phone,
      area: data.area,
      status: "Saving"
    };
    var list = loadLeads();
    list.push(lead);
    saveLeads(list);
    return lead;
  }

  function setStatus(id, status) {
    var list = loadLeads();
    list.forEach(function (lead) {
      if (lead.id === id) { lead.status = status; }
    });
    saveLeads(list);
  }

  /* WhatsApp */

  function waUrl(text) {
    return "https://wa.me/" + CONFIG.WHATSAPP + "?text=" + encodeURIComponent(text);
  }

  function waText(data) {
    return "Hello Meli’s. Please add me to the interest list.\n\n" +
      "Name: " + data.name + "\n" +
      "Email: " + data.email + "\n" +
      "Phone: " + data.phone + "\n" +
      "Area: " + data.area;
  }

  /* Validation */

  var RULES = {
    name: function (v) {
      if (v.length === 0) { return "Please enter your name."; }
      if (v.length < 2) { return "Please enter your full name."; }
      return "";
    },
    email: function (v) {
      if (v.length === 0) { return "Please enter your email."; }
      if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) === false) { return "Please check your email address."; }
      return "";
    },
    phone: function (v) {
      if (v.length === 0) { return "Please enter your phone number."; }
      var digits = v.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15) { return "Please check your phone number."; }
      return "";
    },
    area: function (v) {
      if (v.length === 0) { return "Please tell us your area."; }
      return "";
    }
  };

  var form = byId("interest-form");
  var submitBtn = byId("submit");
  var success = byId("success");
  var fallback = byId("fallback");
  var waLink = byId("wa-link");
  var firstNameEl = byId("first-name");
  var inputs = {};
  var errors = {};
  var touched = {};
  var busy = false;
  var done = false;

  function showError(f, msg) {
    var wrap = inputs[f].parentNode;
    if (msg) {
      wrap.classList.add("has-error");
      inputs[f].setAttribute("aria-invalid", "true");
      errors[f].textContent = msg;
    } else {
      wrap.classList.remove("has-error");
      inputs[f].removeAttribute("aria-invalid");
      errors[f].textContent = "";
    }
  }

  function check(f) {
    var msg = RULES[f](clean(inputs[f].value));
    showError(f, msg);
    return msg === "";
  }

  FIELDS.forEach(function (f, i) {
    inputs[f] = byId("f-" + f);
    errors[f] = byId("e-" + f);
    touched[f] = false;

    inputs[f].addEventListener("blur", function () {
      if (clean(inputs[f].value).length > 0) { touched[f] = true; }
      if (touched[f]) { check(f); }
    });

    inputs[f].addEventListener("input", function () {
      if (inputs[f].parentNode.classList.contains("has-error") && RULES[f](clean(inputs[f].value)) === "") {
        showError(f, "");
      }
    });

    inputs[f].addEventListener("keydown", function (e) {
      if (e.key === "Enter" && i < FIELDS.length - 1) {
        e.preventDefault();
        inputs[FIELDS[i + 1]].focus();
      }
    });
  });

  function readForm() {
    return {
      name: clean(inputs.name.value),
      email: clean(inputs.email.value),
      phone: clean(inputs.phone.value),
      area: clean(inputs.area.value)
    };
  }

  /* Send to Google Forms. Resolves true if the request went out, false if it failed or is not set up. */

  function send(data) {
    try {
      if (formReady() === false) { return Promise.resolve(false); }
      if (navigator.onLine === false) { return Promise.resolve(false); }
      var ids = entryIds();
      var body = new URLSearchParams();
      body.append("entry." + ids[0], data.name);
      body.append("entry." + ids[1], data.email);
      body.append("entry." + ids[2], data.phone);
      body.append("entry." + ids[3], data.area);
      var url = "https://docs.google.com/forms/d/e/" + formId() + "/formResponse";
      var post = fetch(url, { method: "POST", mode: "no-cors", body: body }).then(
        function () { return true; },
        function () { return false; }
      );
      var timeout = new Promise(function (resolve) {
        setTimeout(function () { resolve(false); }, 9000);
      });
      return Promise.race([post, timeout]);
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  /* Send to Meli's own API when config.json has an api_base. Only a 201 counts as saved. */

  function sendToApi(base, data) {
    try {
      if (navigator.onLine === false) { return Promise.resolve(false); }
      var stop = "AbortController" in window ? new AbortController() : null;
      var options = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: data.name, email: data.email, phone: data.phone, area: data.area })
      };
      if (stop) { options.signal = stop.signal; }
      var post = fetch(base + "/api/interest", options).then(
        function (res) { return res.status === 201; },
        function () { return false; }
      );
      var timeout = new Promise(function (resolve) {
        setTimeout(function () {
          resolve(false);
          if (stop) { stop.abort(); }
        }, 6000);
      });
      return Promise.race([post, timeout]);
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  /* The API address, or an empty string if it is not set, not loaded or slow to load. */

  function apiBase() {
    var ready = configLoad.then(
      function (data) { return data && typeof data.api_base === "string" ? clean(data.api_base) : ""; },
      function () { return ""; }
    );
    var timeout = new Promise(function (resolve) {
      setTimeout(function () { resolve(""); }, 3000);
    });
    return Promise.race([ready, timeout]);
  }

  /* API first, then Google Form. Resolves to the status saved with the lead, or "" if neither took it. */

  function deliver(data) {
    return apiBase().then(function (base) {
      return base === "" ? false : sendToApi(base, data);
    }).then(function (saved) {
      if (saved) { return "Saved to Meli's"; }
      return send(data).then(function (sent) { return sent ? "Sent to Google Form" : ""; });
    });
  }

  function firstName(full) {
    var word = (clean(full).split(/\s+/)[0] || "").replace(/[.,;:]+$/, "");
    return word.charAt(0).toUpperCase() + word.slice(1);
  }

  /* Jump, rather than glide, so the thank-you panel is always in view even if smooth scrolling stalls. */
  function bringIntoView(el) {
    var rect = el.getBoundingClientRect();
    if (rect.top >= 0 && rect.top <= window.innerHeight * 0.5) { return; }
    var y = Math.max(0, (window.pageYOffset || 0) + rect.top - Math.max(16, (window.innerHeight - rect.height) / 2));
    try {
      window.scrollTo({ top: y, behavior: "instant" });
    } catch (e) {
      window.scrollTo(0, y);
    }
  }

  function showSuccess(data, sent) {
    firstNameEl.textContent = firstName(data.name);
    fallback.hidden = sent;
    if (sent === false) { waLink.href = waUrl(waText(data)); }
    done = true;
    updateDock();

    if (document.activeElement && document.activeElement.blur) { document.activeElement.blur(); }

    function swap() {
      form.hidden = true;
      form.classList.remove("is-leaving");
      success.hidden = false;
      success.classList.remove("is-showing");
      void success.offsetWidth;
      success.classList.add("is-showing");
      busy = false;
      submitBtn.classList.remove("is-busy");
      submitBtn.removeAttribute("aria-busy");
      try { success.focus({ preventScroll: true }); } catch (e) { success.focus(); }
      bringIntoView(success);
    }

    if (reduceMotion) {
      swap();
    } else {
      form.classList.add("is-leaving");
      setTimeout(swap, 280);
    }
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) { return; }

    var firstBad = "";
    FIELDS.forEach(function (f) {
      touched[f] = true;
      if (check(f) === false && firstBad === "") { firstBad = f; }
    });
    if (firstBad) {
      inputs[firstBad].focus();
      return;
    }

    var data = readForm();
    busy = true;
    submitBtn.classList.add("is-busy");
    submitBtn.setAttribute("aria-busy", "true");

    var lead = addLead(data);
    deliver(data).then(function (status) {
      setStatus(lead.id, status || "Not sent to Google Form, WhatsApp button shown");
      showSuccess(data, status !== "");
    });
  });

  byId("again").addEventListener("click", function () {
    form.reset();
    FIELDS.forEach(function (f) {
      touched[f] = false;
      showError(f, "");
    });
    success.hidden = true;
    success.classList.remove("is-showing");
    fallback.hidden = true;
    form.hidden = false;
    done = false;
    updateDock();
    inputs.name.focus();
  });

  /* How it works: reveal the steps and draw the line when they scroll into view. */

  var steps = byId("steps");
  if ("IntersectionObserver" in window) {
    var stepWatch = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          steps.classList.add("is-in");
          stepWatch.disconnect();
        }
      });
    }, { threshold: 0.25 });
    stepWatch.observe(steps);
  } else {
    steps.classList.add("is-in");
  }

  /* New sections fade in as they arrive. The hiding is CSS, and only when motion is allowed. */

  function watchReveals() {
    var items = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
    if (("IntersectionObserver" in window) === false) {
      items.forEach(function (el) { el.classList.add("is-in"); });
      return;
    }
    var watch = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          watch.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1 });
    items.forEach(function (el) { watch.observe(el); });
  }

  /* Menu */

  var GROUPS = [
    { type: "vegetarian", title: "Vegetarian" },
    { type: "meat", title: "Meat" }
  ];

  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) { el.className = className; }
    if (text) { el.textContent = text; }
    return el;
  }

  function dishCard(dish) {
    var li = make("li", "dish reveal");
    var media = make("div", "dish-media");
    media.appendChild(document.importNode(byId("dish-art").content, true));
    li.appendChild(media);

    /* The drawing stays unless the photo really loads. The probe only runs once
       photos_live is true in menu.json, so an empty photo folder costs no requests. */
    if (dish.image && photosLive) {
      var probe = new Image();
      probe.onload = function () {
        probe.className = "dish-photo";
        probe.alt = "";
        media.textContent = "";
        media.appendChild(probe);
      };
      probe.src = dish.image;
    }

    var body = make("div", "dish-body");
    body.appendChild(make("h4", "dish-name", dish.name));
    if (dish.description && dish.description.confirmed === true && clean(dish.description.value) !== "") {
      body.appendChild(make("p", "dish-line", clean(dish.description.value)));
    }
    if (dish.rice === true) { body.appendChild(make("p", "dish-line", "Comes with a bag of cooked rice.")); }
    if (clean(dish.note) !== "") { body.appendChild(make("p", "dish-line", clean(dish.note))); }
    li.appendChild(body);
    return li;
  }

  var photosLive = false;

  function renderMenu(dishes) {
    var holder = byId("menu-groups");
    holder.textContent = "";
    GROUPS.forEach(function (group) {
      var list = dishes.filter(function (dish) { return dish.type === group.type && dish.available !== false; });
      if (list.length === 0) { return; }
      holder.appendChild(make("h3", "menu-group", group.title));
      var ul = make("ul", "dishes");
      ul.setAttribute("role", "list");
      list.forEach(function (dish) { ul.appendChild(dishCard(dish)); });
      holder.appendChild(ul);
    });
    if (holder.children.length === 0) { throw new Error("menu.json has no dishes to show"); }
  }

  /* Prices. All sums are in whole pence. */

  function priceFor(plan, adults, children) {
    var rates = config.plans[plan];
    return adults * rates.adult_pence + children * rates.child_pence;
  }

  function pounds(pence) {
    var rest = pence % 100;
    var whole = (pence - rest) / 100;
    return "£" + whole + (rest === 0 ? "" : "." + (rest < 10 ? "0" : "") + rest);
  }

  function planKeys() {
    return Object.keys(config.plans).sort(function (a, b) { return Number(a) - Number(b); });
  }

  function renderPriceTable() {
    var rows = byId("price-rows");
    rows.textContent = "";
    planKeys().forEach(function (plan) {
      var tr = make("tr");
      var th = make("th", "", plan + " dinners");
      th.setAttribute("scope", "row");
      tr.appendChild(th);
      tr.appendChild(make("td", "", pounds(priceFor(plan, 1, 0))));
      tr.appendChild(make("td", "", pounds(priceFor(plan, 0, 1))));
      rows.appendChild(tr);
    });
  }

  function startCalculator() {
    var plans = planKeys();
    var plan = plans.indexOf("3") > -1 ? "3" : plans[0];
    var people = { adults: 2, children: 2 };
    var most = { adults: config.max_adults, children: config.max_children };
    var kinds = ["adults", "children"];

    /* At least 1 person stays in the household, so the last one cannot be taken away. */
    function allowed(kind, change) {
      var next = people[kind] + change;
      return next >= 0 && next <= most[kind] && people.adults + people.children + change >= 1;
    }

    function setText(id, text) {
      var el = byId(id);
      if (el.textContent !== text) { el.textContent = text; }
    }

    function update() {
      kinds.forEach(function (kind) {
        setText(kind + "-value", String(people[kind]));
        byId(kind + "-less").setAttribute("aria-disabled", String(allowed(kind, -1) === false));
        byId(kind + "-more").setAttribute("aria-disabled", String(allowed(kind, 1) === false));
      });
      setText("calc-figure", pounds(priceFor(plan, people.adults, people.children)));
      setText("calc-portions", "Adult portions " + pounds(priceFor(plan, 1, 0)) + " each. Child portions " + pounds(priceFor(plan, 0, 1)) + " each.");
    }

    function step(kind, change) {
      return function () {
        if (allowed(kind, change) === false) { return; }
        people[kind] += change;
        update();
      };
    }

    var holder = byId("calc-plans");
    holder.textContent = "";
    plans.forEach(function (key) {
      var label = make("label", "seg-item");
      var input = make("input");
      input.type = "radio";
      input.name = "plan";
      input.value = key;
      input.checked = key === plan;
      input.addEventListener("change", function () {
        plan = key;
        update();
      });
      label.appendChild(input);
      label.appendChild(make("span", "", key));
      holder.appendChild(label);
    });

    kinds.forEach(function (kind) {
      byId(kind + "-less").addEventListener("click", step(kind, -1));
      byId(kind + "-more").addEventListener("click", step(kind, 1));
    });
    update();
  }

  /* Both sections start hidden in the HTML and only show once both files have loaded and rendered. */

  Promise.all([configLoad, getJson("menu.json")]).then(function (files) {
    photosLive = files[1].photos_live === true;
    renderMenu(files[1].dishes);
    renderPriceTable();
    startCalculator();
    byId("menu").hidden = false;
    byId("prices").hidden = false;
    watchReveals();

    /* The page has just grown. If the visitor came for a section, or tapped the button early, take them back to it. */
    var target = /^#(menu|prices|register)$/.test(window.location.hash) ? byId(window.location.hash.slice(1)) : null;
    if (target && (document.activeElement === null || document.activeElement.tagName !== "INPUT")) {
      try { target.scrollIntoView({ behavior: "instant" }); } catch (e) { target.scrollIntoView(); }
    }
  }).catch(function () {
    byId("menu").hidden = true;
    byId("prices").hidden = true;
  });

  /* Sticky button on phones: shows once the hero button has scrolled away, hides at the form. */

  var dock = byId("dock");
  var heroGone = false;
  var registerInView = false;

  function updateDock() {
    var on = heroGone && registerInView === false && done === false && root.classList.contains("view-leads") === false;
    dock.classList.toggle("is-on", on);
  }

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        heroGone = entry.isIntersecting === false && entry.boundingClientRect.top < 0;
      });
      updateDock();
    }).observe(byId("hero-cta"));

    new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        registerInView = entry.isIntersecting;
      });
      updateDock();
    }, { rootMargin: "0px 0px -12% 0px" }).observe(byId("register"));
  }

  /* Hidden route at #leads lists everything saved on this device. */

  var leadsView = byId("leads");

  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) { return ""; }
    return d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  function leadText(lead) {
    return [
      lead.name,
      lead.email,
      lead.phone,
      lead.area,
      "Saved " + when(lead.saved) + ". " + (lead.status || "")
    ].join("\n");
  }

  function renderLeads() {
    var list = loadLeads().slice().reverse();
    var ol = byId("leads-list");
    var count = list.length;

    byId("leads-count").textContent = count === 0 ? "Nothing saved on this phone yet." :
      (count === 1 ? "1 registration saved on this phone." : count + " registrations saved on this phone.");

    ol.textContent = "";
    list.forEach(function (lead) {
      var li = document.createElement("li");
      var name = document.createElement("strong");
      name.textContent = lead.name || "";
      li.appendChild(name);
      [lead.email, lead.phone, lead.area].forEach(function (value) {
        var line = document.createElement("span");
        line.style.display = "block";
        line.textContent = value || "";
        li.appendChild(line);
      });
      var meta = document.createElement("span");
      meta.className = "leads-meta";
      meta.textContent = "Saved " + when(lead.saved) + ". " + (lead.status || "");
      li.appendChild(meta);
      ol.appendChild(li);
    });

    var text = list.map(leadText).join("\n\n");
    byId("leads-raw").value = text;
    byId("leads-wa").href = waUrl("Meli’s interest list, saved on my phone.\n\n" + text);
    leadsView.classList.toggle("is-empty", count === 0);
  }

  byId("leads-copy").addEventListener("click", function () {
    var btn = this;
    var raw = byId("leads-raw");
    function copied() {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = "Copy all"; }, 2000);
    }
    function manual() {
      var ok = false;
      raw.focus();
      raw.select();
      try { ok = document.execCommand("copy"); } catch (e) { /* the text stays selected for a manual copy */ }
      if (ok) {
        copied();
      } else {
        btn.textContent = "Text selected below";
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(raw.value).then(copied, manual);
    } else {
      manual();
    }
  });

  function route() {
    var isLeads = window.location.hash === "#leads";
    root.classList.toggle("view-leads", isLeads);
    leadsView.hidden = isLeads === false;
    if (isLeads) {
      renderLeads();
      window.scrollTo(0, 0);
    }
    updateDock();
  }

  window.addEventListener("hashchange", route);
  route();
})();
