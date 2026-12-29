/* Meli's ordering flow. Plain JavaScript, no build step, no libraries.
   Every price here is for display only and is worked out from config.json.
   The server computes the real price from its own settings and ignores anything the browser claims. */

(function () {
  "use strict";

  var root = document.documentElement;
  var config = null;
  var dishes = [];
  var apiBase = "";
  var status = null;
  var preview = false;
  var busy = false;
  var done = false;
  var current = "week";

  /* One key for the whole flow. Sending it again returns the same order, never a second one. */
  function newKey() {
    if (window.crypto.randomUUID) { return window.crypto.randomUUID(); }
    var b = window.crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    var hex = Array.prototype.map.call(b, function (n) { return (n + 256).toString(16).slice(1); }).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  }

  var state = {
    orderKey: "",
    deliveryDate: "",
    unconfirmed: [],
    plan: "3",
    people: { adult: 2, child: 2 },
    picks: { adult: {}, child: {} }
  };

  function byId(id) { return document.getElementById(id); }
  function clean(v) { return String(v == null ? "" : v).replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "").trim(); }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text != null) { node.textContent = text; }
    return node;
  }

  /* Money and dates */

  function pounds(pence) {
    return "£" + (pence % 100 === 0 ? String(pence / 100) : (pence / 100).toFixed(2));
  }

  function longDate(iso) {
    var m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m === null) { return ""; }
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    var days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    var months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return days[d.getUTCDay()] + " " + d.getUTCDate() + " " + months[d.getUTCMonth()];
  }

  function addDays(iso, days) {
    return new Date(Date.parse(iso.slice(0, 10) + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
  }

  /* An instant from the server, as a London date and time. */
  function londonTime(iso) {
    var d = new Date(iso || "");
    if (isNaN(d.getTime())) { return null; }
    var p = {};
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
    }).formatToParts(d).forEach(function (part) { p[part.type] = part.value; });
    return { date: p.year + "-" + p.month + "-" + p.day, time: p.hour + ":" + p.minute };
  }

  function listWords(items) {
    if (items.length < 2) { return items.join(""); }
    return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
  }

  function rates() { return config.plans[state.plan]; }
  function dinnerPence() { return state.people.adult * rates().adult_pence + state.people.child * rates().child_pence; }
  function weekPence() { return dinnerPence() * Number(state.plan); }
  function target(size) { return state.people[size] * Number(state.plan); }

  function chosen(size) {
    return Object.keys(state.picks[size]).reduce(function (sum, id) { return sum + state.picks[size][id]; }, 0);
  }

  /* Steppers. Buttons use aria-disabled so keyboard focus is not lost at a limit. */

  function makeStepper(label, onChange) {
    var wrap = el("div", "o-stepper");
    var minus = el("button", "", "\u2212");
    var out = el("output", "", "0");
    var plus = el("button", "", "+");
    minus.type = plus.type = "button";
    minus.setAttribute("aria-label", "Remove 1, " + label);
    plus.setAttribute("aria-label", "Add 1, " + label);
    [[minus, -1], [plus, 1]].forEach(function (pair) {
      pair[0].addEventListener("click", function () {
        if (pair[0].getAttribute("aria-disabled") === "true") { return; }
        onChange(pair[1]);
      });
    });
    wrap.appendChild(minus);
    wrap.appendChild(out);
    wrap.appendChild(plus);
    return {
      node: wrap,
      set: function (value, canRemove, canAdd) {
        out.textContent = String(value);
        minus.setAttribute("aria-disabled", String(canRemove === false));
        plus.setAttribute("aria-disabled", String(canAdd === false));
      }
    };
  }

  /* Screen 1 */

  var peopleSteppers = {};

  function buildWeek() {
    Object.keys(config.plans).forEach(function (plan) {
      var label = el("label");
      var input = el("input");
      input.type = "radio";
      input.name = "plan";
      input.value = plan;
      input.checked = plan === state.plan;
      input.setAttribute("aria-label", plan + " dinners a week");
      input.addEventListener("change", function () {
        state.plan = plan;
        renderWeek();
      });
      label.appendChild(input);
      label.appendChild(el("span", "", plan));
      byId("plans").appendChild(label);
    });

    [["adult", "Adults"], ["child", "Children"]].forEach(function (pair) {
      var row = el("div", "row");
      row.appendChild(el("span", "row-name", pair[1]));
      peopleSteppers[pair[0]] = makeStepper(pair[1], function (step) {
        state.people[pair[0]] += step;
        renderWeek();
      });
      row.appendChild(peopleSteppers[pair[0]].node);
      byId("people").appendChild(row);
    });
  }

  function renderWeek() {
    var a = state.people.adult;
    var c = state.people.child;
    peopleSteppers.adult.set(a, a > 0 && a + c > 1, a < config.max_adults);
    peopleSteppers.child.set(c, c > 0 && a + c > 1, c < config.max_children);
    byId("price-dinner").textContent = pounds(dinnerPence()) + " a dinner";
    byId("price-portions").textContent = "Adult portions " + pounds(rates().adult_pence) + " each. Child portions " + pounds(rates().child_pence) + " each.";
    renderProgress();
  }

  /* Screens 2 and 3 */

  var dishSteppers = { adult: {}, child: {} };

  function buildDishes(size) {
    var box = byId("dishes-" + size);
    [["vegetarian", "Vegetarian"], ["meat", "Meat"]].forEach(function (group) {
      var inGroup = dishes.filter(function (dish) { return dish.type === group[0]; });
      if (inGroup.length === 0) { return; }
      box.appendChild(el("h2", "group", group[1]));
      var ul = el("ul", "dish-list");
      ul.setAttribute("role", "list");
      inGroup.forEach(function (dish) {
        var li = el("li", "row");
        var text = el("div", "row-name", dish.name);
        if (dish.rice) { text.appendChild(el("span", "row-note", "Comes with a bag of cooked rice.")); }
        if (dish.note) { text.appendChild(el("span", "row-note", dish.note)); }
        li.appendChild(text);
        dishSteppers[size][dish.id] = makeStepper(dish.name, function (step) {
          state.picks[size][dish.id] = (state.picks[size][dish.id] || 0) + step;
          renderDishes(size);
        });
        li.appendChild(dishSteppers[size][dish.id].node);
        ul.appendChild(li);
      });
      box.appendChild(ul);
    });
  }

  function renderDishes(size) {
    var have = chosen(size);
    var want = target(size);
    byId("lead-" + size).textContent = "Choose " + want + (want === 1 ? " portion" : " portions") + ". You can choose a dish more than once.";
    dishes.forEach(function (dish) {
      var n = state.picks[size][dish.id] || 0;
      dishSteppers[size][dish.id].set(n, n > 0, have < want);
    });
    byId("count-" + size).textContent = "Chosen " + have + " of " + want;
    byId("next-" + size).disabled = have !== want;
  }

  /* Screen 4. Same rules and wording as the interest form. */

  var FIELDS = ["name", "email", "phone", "address", "postcode"];

  /* Returns the outward code and a tidy form, or null if it is not a full postcode. */
  function readPostcode(raw) {
    var code = clean(raw).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (/^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}$/.test(code) === false) { return null; }
    var outward = code.slice(0, -3);
    return { outward: outward, tidy: outward + " " + code.slice(-3) };
  }

  var RULES = {
    name: function (v) {
      if (v.length === 0) { return "Please enter your name."; }
      return v.length < 2 ? "Please enter your full name." : "";
    },
    email: function (v) {
      if (v.length === 0) { return "Please enter your email."; }
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "Please check your email address.";
    },
    phone: function (v) {
      if (v.length === 0) { return "Please enter your mobile number."; }
      var digits = v.replace(/\D/g, "");
      return digits.length < 10 || digits.length > 15 ? "Please check your mobile number." : "";
    },
    address: function (v) {
      if (v.length === 0) { return "Please enter your address."; }
      return v.length < 5 ? "Please enter your full address." : "";
    },
    postcode: function (v) {
      if (v.length === 0) { return "Please enter your postcode."; }
      var code = readPostcode(v);
      if (code === null) { return "Please enter your full postcode."; }
      /* Exact match on the outward code, so TW1 never matches TW10. */
      return config.area_postcodes.indexOf(code.outward) === -1 ? "outside" : "";
    }
  };

  function fieldValue(f) { return clean(byId("f-" + f).value); }

  function showError(f, msg) {
    var input = byId("f-" + f);
    var err = byId("e-" + f);
    input.parentNode.classList.toggle("has-error", msg !== "");
    err.textContent = "";
    if (msg === "") {
      input.removeAttribute("aria-invalid");
      return;
    }
    input.setAttribute("aria-invalid", "true");
    if (msg === "outside") {
      var text = el("span", "", "We deliver to " + listWords(config.area_postcodes) + " at the moment. ");
      var link = el("a", "", "Leave your details on the interest list");
      link.href = "index.html#register";
      text.appendChild(link);
      text.appendChild(document.createTextNode(" and we will message you when we reach your street."));
      err.appendChild(text);
    } else {
      err.textContent = msg;
    }
  }

  function check(f) {
    var msg = RULES[f](fieldValue(f));
    showError(f, msg);
    return msg === "";
  }

  function whereValid() {
    return FIELDS.every(function (f) { return RULES[f](fieldValue(f)) === ""; });
  }

  FIELDS.forEach(function (f) {
    var input = byId("f-" + f);
    input.addEventListener("blur", function () {
      if (config && fieldValue(f).length > 0) { check(f); }
    });
    input.addEventListener("input", function () {
      if (input.parentNode.classList.contains("has-error") && RULES[f](fieldValue(f)) === "") { showError(f, ""); }
    });
  });

  byId("where-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var bad = FIELDS.filter(function (f) { return check(f) === false; });
    if (bad.length > 0) {
      byId("f-" + bad[0]).focus();
      return;
    }
    byId("f-postcode").value = readPostcode(fieldValue("postcode")).tidy;
    goNext();
  });

  /* Screen 5 */

  function orderItems() {
    var items = [];
    ["adult", "child"].forEach(function (size) {
      if (state.people[size] === 0) { return; }
      dishes.forEach(function (dish) {
        var n = state.picks[size][dish.id] || 0;
        if (n > 0) { items.push({ dish_id: dish.id, size: size, quantity: n }); }
      });
    });
    return items;
  }

  function dishName(id) {
    var found = dishes.filter(function (dish) { return dish.id === id; })[0];
    return found ? found.name : id;
  }

  function peopleWords() {
    var parts = [];
    var a = state.people.adult;
    var c = state.people.child;
    if (a > 0) { parts.push(a + (a === 1 ? " adult" : " adults")); }
    if (c > 0) { parts.push(c + (c === 1 ? " child" : " children")); }
    return parts.join(", ");
  }

  /* offered is a Sunday the server has suggested but the visitor has not booked yet. */
  function renderCheck(offered) {
    var moved = offered || state.deliveryDate;
    var dl = byId("summary");
    dl.textContent = "";
    function line(label, value, className, isCount) {
      var row = el("div", className);
      row.appendChild(el("dt", "", label));
      row.appendChild(el("dd", isCount ? "count" : "", value));
      dl.appendChild(row);
    }
    line("For", peopleWords());
    line("Plan", state.plan + " dinners a week");
    orderItems().forEach(function (item) {
      line(dishName(item.dish_id) + ", " + item.size, "\u00D7 " + item.quantity, "", true);
    });
    shownDate = moved || nextDelivery();
    var date = longDate(shownDate);
    if (date) { line("Delivery", date); }
    line("To", fieldValue("address") + ", " + fieldValue("postcode"));
    line("Price a dinner", pounds(dinnerPence()));
    line("Weekly total", pounds(weekPence()), "total");
    byId("terms-total").textContent = pounds(weekPence());
    /* A later Sunday moves the charge and the cut-off too, so the key terms name the dates. */
    var thursday = moved ? longDate(addDays(moved, -3)) : "Thursday";
    byId("terms-week").textContent = moved ? "Delivery on " + longDate(moved) : "This week";
    byId("terms-charge").textContent = thursday;
    byId("terms-cutoff").textContent = thursday;
    byId("result").textContent = "";
    offerDate = offered || "";
    byId("book").hidden = offerDate === "";
    byId("confirm").hidden = offerDate !== "";
  }

  var offerDate = "";
  var shownDate = "";

  function nextDelivery() {
    return (status && status.next_delivery_date) || config.first_delivery_date;
  }

  byId("agree").addEventListener("change", function () {
    if (this.checked) { byId("e-agree").textContent = ""; }
  });

  function showFailure(text, after) {
    var box = byId("result");
    box.textContent = text + " Please try again, or ";
    var link = el("a", "", "ask us on WhatsApp");
    link.href = "https://wa.me/" + config.whatsapp;
    link.target = "_blank";
    link.rel = "noopener";
    box.appendChild(link);
    box.appendChild(document.createTextNode("." + (after || "")));
  }

  var NOT_SAVED = "Something went wrong and nothing was saved.";
  /* With no clear answer the order may have been saved. The order key makes trying again safe. */
  var NOT_SURE = "Something went wrong and we could not confirm your order.";

  function setBusy(on) {
    busy = on;
    ["confirm", "book"].forEach(function (id) {
      byId(id).classList.toggle("is-busy", on);
      byId(id).setAttribute("aria-busy", String(on));
    });
    byId("back").disabled = on;
  }

  byId("confirm-form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (offerDate === "") { sendOrder(""); }
  });

  byId("book").addEventListener("click", function () { sendOrder(offerDate); });

  function sendOrder(bookDate) {
    if (busy || done) { return; }
    if (byId("agree").checked === false) {
      byId("e-agree").textContent = "Please tick the box to confirm.";
      byId("agree").focus();
      return;
    }
    byId("result").textContent = "";
    if (preview) {
      byId("result").textContent = "This is a preview. Nothing was sent and nothing was saved.";
      return;
    }
    if (apiBase === "") {
      showFailure(NOT_SAVED);
      return;
    }
    if (bookDate) { state.deliveryDate = bookDate; }

    /* No price is sent. The server works out the real price. */
    var order = {
      order_key: state.orderKey,
      plan: Number(state.plan),
      adults: state.people.adult,
      children: state.people.child,
      items: orderItems(),
      name: fieldValue("name"),
      email: fieldValue("email"),
      phone: fieldValue("phone"),
      address: fieldValue("address"),
      postcode: fieldValue("postcode"),
      delivery_notes: fieldValue("notes")
    };

    /* Always the Sunday on screen, so the server can never book a different one. */
    order.delivery_date = shownDate;
    var sent = JSON.stringify(order);

    function notSure() {
      state.unconfirmed.push(sent);
      renderCheck();
      showFailure(NOT_SURE, " Trying again will not create a second order.");
    }

    setBusy(true);
    fetch(apiBase + "/api/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: sent
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        setBusy(false);
        if (res.status >= 500 || (res.ok && !(body && body.manage_token))) {
          notSure();
        } else {
          handleReply(res.status, body || {}, sent);
        }
      });
    }).catch(function () {
      setBusy(false);
      notSure();
    });
  }

  function handleReply(code, body, sent) {
    if (code === 200 || code === 201) {
      /* A repeat returns the order saved first, which may be older than what is on screen. */
      showDone(body, body.repeat === true && state.unconfirmed.some(function (old) { return old !== sent; }));
    } else if (code === 403) {
      byId("result").textContent = "Ordering is closed right now. Nothing was saved.";
    } else if (code === 409) {
      state.deliveryDate = "";
      if (body.next_has_space === true && longDate(body.next_date)) {
        showOffer(body.next_date);
      } else {
        renderCheck();
        showFull();
      }
    } else if (code === 400 && body.error === "bad_date") {
      refreshDates();
    } else {
      renderCheck();
      showFailure(NOT_SAVED);
    }
  }

  /* The cut-off passed while the page was open. Fetch the new dates, then ask for a new confirmation. */
  function refreshDates() {
    var passed = "The cut-off for that Sunday has passed, so your order was not saved. ";
    setBusy(true);
    getJson(apiBase + "/api/status", 8000).then(function (reply) {
      if (!longDate(reply.next_delivery_date)) { throw new Error("no date"); }
      status = reply;
      state.deliveryDate = reply.next_delivery_date;
      setBusy(false);
      renderCheck();
      byId("result").textContent = passed + "The dates above are updated. Please check and confirm again.";
    }).catch(function () {
      setBusy(false);
      renderCheck();
      showFailure(passed + "We could not load the new dates.");
    });
  }

  function showOffer(date) {
    var charge = longDate(addDays(date, -3)) + " at " + config.charge_time;
    renderCheck(date);
    byId("book-label").textContent = "Book " + longDate(date);
    byId("result").textContent = "This Sunday is full. We can deliver on " + longDate(date) + " instead. Your card would be charged on " + charge + ".";
    byId("book").focus({ preventScroll: true });
  }

  function showFull() {
    var box = byId("result");
    box.textContent = "This Sunday is full, so nothing was saved. ";
    var link = el("a", "", "Leave your details on the interest list");
    link.href = "index.html#register";
    box.appendChild(link);
    box.appendChild(document.createTextNode(" and we will message you when space opens."));
  }

  /* The card step is added when ordering opens. Until then the server holds the order as unpaid. */
  function showDone(body, changed) {
    done = true;
    byId("done-delivery").textContent = "Delivery " + longDate(body.delivery_date || nextDelivery()) + ".";
    byId("done-changed").hidden = changed === false;
    var link = byId("manage-link");
    link.href = "manage.html?t=" + encodeURIComponent(body.manage_token);
    link.textContent = link.href;
    byId("flow").hidden = true;
    byId("done").hidden = false;
    window.scrollTo(0, 0);
    byId("h-done").focus({ preventScroll: true });
  }

  byId("copy").addEventListener("click", function () {
    var btn = this;
    var link = byId("manage-link");
    function copied() {
      btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = "Copy"; }, 2000);
    }
    function manual() {
      var range = document.createRange();
      range.selectNodeContents(link);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { /* the link stays selected for a manual copy */ }
      if (ok) { copied(); } else { btn.textContent = "Link selected above"; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link.textContent).then(copied, manual);
    } else {
      manual();
    }
  });

  /* Moving between screens. Adult or child dinners drop out when there is nobody to choose for. */

  function steps() {
    return ["week", "adult", "child", "where", "check"].filter(function (s) {
      return state.people[s] !== 0;
    });
  }

  function stepComplete(s) {
    if (s === "adult" || s === "child") { return chosen(s) === target(s); }
    if (s === "where") { return whereValid(); }
    return true;
  }

  function renderProgress() {
    var list = steps();
    var n = list.indexOf(current) + 1;
    byId("progress-text").textContent = "Step " + n + " of " + list.length;
    byId("progress-bar").style.width = (n / list.length * 100) + "%";
  }

  /* Never lands past an unfinished screen, for example after the browser's Forward button. */
  function show(wanted, moveFocus) {
    var list = steps();
    var to = Math.max(0, list.indexOf(wanted));
    for (var i = 0; i < to; i += 1) {
      if (stepComplete(list[i]) === false) { to = i; }
    }
    current = list[to];

    ["week", "adult", "child", "where", "check"].forEach(function (s) {
      byId("screen-" + s).hidden = s !== current;
    });
    byId("back").hidden = to === 0;
    if (current === "week") { renderWeek(); }
    if (current === "adult" || current === "child") { renderDishes(current); }
    if (current === "check") { renderCheck(); }
    renderProgress();
    if (moveFocus) {
      try { window.scrollTo({ top: 0, behavior: "instant" }); } catch (e) { window.scrollTo(0, 0); }
      byId("h-" + current).focus({ preventScroll: true });
    }
  }

  function move(by) {
    var list = steps();
    var next = list[list.indexOf(current) + by];
    if (next === undefined) { return; }
    show(next, true);
    history.pushState({ step: current }, "");
  }

  function goNext() {
    if (stepComplete(current)) { move(1); }
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-next]"), function (btn) {
    btn.addEventListener("click", goNext);
  });
  byId("back").addEventListener("click", function () { move(-1); });

  window.addEventListener("popstate", function (e) {
    if (byId("flow").hidden || busy || done) { return; }
    show(e.state && e.state.step ? e.state.step : "week", true);
  });

  /* Start */

  function getJson(url, ms) {
    var timer;
    var limit = new Promise(function (resolve, reject) {
      timer = setTimeout(function () { reject(new Error("timeout")); }, ms);
    });
    var load = fetch(url, { cache: "no-cache" }).then(function (res) {
      if (res.ok === false) { throw new Error("status " + res.status); }
      return res.json();
    });
    return Promise.race([load, limit]).then(
      function (data) { clearTimeout(timer); return data; },
      function (err) { clearTimeout(timer); throw err; }
    );
  }

  /* Keeps the closed panel up to date. Without the server, the wording already in the page stays. */
  function renderClosed() {
    var cutoff = status && londonTime(status.cutoff_iso);
    var date = status && longDate(status.next_delivery_date);
    if (!cutoff || !date) { return; }
    var which = status.next_delivery_date === config.first_delivery_date ? "first" : "next";
    byId("closed-text").textContent = "The " + which + " delivery is " + date + " " + status.next_delivery_date.slice(0, 4) +
      " and orders for it close on " + longDate(cutoff.date) + " at " + cutoff.time +
      ". Register your interest and you will hear the moment ordering opens.";
  }

  function start() {
    var open = status ? status.ordering_open === true : config.ordering_open === true;
    var asked = /[?&]preview=1(&|$)/.test(window.location.search);
    if (open === false && asked === false) {
      renderClosed();
      return;
    }

    preview = open === false;
    state.orderKey = newKey();
    byId("preview").hidden = preview === false;
    buildWeek();
    buildDishes("adult");
    buildDishes("child");
    byId("closed").hidden = true;
    byId("flow").hidden = false;
    history.replaceState({ step: "week" }, "");
    show("week", false);
  }

  Promise.all([getJson("config.json", 8000), getJson("menu.json", 8000)]).then(function (files) {
    config = files[0];
    dishes = files[1].dishes.filter(function (dish) { return dish.available !== false; });
    apiBase = clean(config.api_base).replace(/\/+$/, "");
    if (apiBase === "") { return null; }
    /* If the server cannot be reached, config.json decides. The server still refuses orders when closed. */
    return getJson(apiBase + "/api/status", 8000).catch(function () { return null; });
  }).then(function (reply) {
    status = reply;
    start();
  }).catch(function () {
    /* The closed panel is already in the page. */
  }).then(function () {
    root.classList.remove("js-wait");
  });
})();
