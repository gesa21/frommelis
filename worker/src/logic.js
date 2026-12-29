// Pure business logic. No imports and no side effects. Config is always passed
// in, so the tests can inject it.

const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- Prices ----------

export function pricePence(plan, adults, children, plans) {
  const key = String(plan);
  if (!plans || !Object.hasOwn(plans, key)) throw new Error("invalid plan");
  const adultPence = plans[key].adult_pence;
  const childPence = plans[key].child_pence;
  const perDinnerPence = adults * adultPence + children * childPence;
  return { adultPence, childPence, perDinnerPence, weeklyPence: perDinnerPence * Number(plan) };
}

// ---------- Rice ----------

// How many adult and child portions of rice go with a list of items. Each
// household gets 1 bag, so this is how much that bag must hold.
export function riceCount(items, dishes) {
  const count = { adult: 0, child: 0 };
  for (const item of items) {
    if (dishes.get(item.dish_id)?.rice === true) count[item.size] += item.quantity;
  }
  return count;
}

// ---------- Postcodes ----------

const POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?) ?(\d[A-Z]{2})$/;

export function normalisePostcode(raw) {
  return typeof raw === "string" ? raw.trim().toUpperCase().replace(/\s+/g, " ") : "";
}

export function outwardOf(postcode) {
  const match = POSTCODE.exec(normalisePostcode(postcode));
  return match ? match[1] : "";
}

// Exact match on the outward part, so TW1 never matches TW10, TW11 or TW19.
export function postcodeAllowed(raw, list) {
  const outward = outwardOf(raw);
  return outward !== "" && list.includes(outward);
}

// ---------- London time ----------

const londonFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

// How far London clocks are ahead of UTC at a given instant, in milliseconds.
function londonOffsetMs(utcMs) {
  const p = {};
  for (const part of londonFormat.formatToParts(new Date(utcMs))) p[part.type] = Number(part.value);
  const wallMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wallMs - Math.floor(utcMs / 1000) * 1000;
}

export function londonWallToUtc(dateStr, timeStr) {
  const wallMs = Date.parse(`${dateStr}T${timeStr}:00Z`);
  if (Number.isNaN(wallMs)) throw new Error("invalid date or time");
  // First pass treats the wall time as UTC. The second pass corrects the
  // offset when the first guess landed on the wrong side of a clock change.
  const firstPass = wallMs - londonOffsetMs(wallMs);
  return new Date(wallMs - londonOffsetMs(firstPass));
}

// ---------- Delivery dates ----------

// Calendar arithmetic on YYYY-MM-DD, done in UTC so clock changes cannot move it.
export function addDays(dateStr, days) {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function isDateString(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  // The round trip rejects dates such as 2027-02-30.
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

// Delivery is on a Sunday. The Thursday before it is 3 days earlier.
export function cutoffFor(deliveryDate, cfg) {
  return londonWallToUtc(addDays(deliveryDate, -3), cfg.cutoff_time);
}

export function chargeAtFor(deliveryDate, cfg) {
  return londonWallToUtc(addDays(deliveryDate, -3), cfg.charge_time);
}

export function nextDeliveryDate(now, cfg) {
  const floor = cfg.first_delivery_date;
  const weekday = new Date(`${floor}T00:00:00Z`).getUTCDay();
  let sunday = addDays(floor, (7 - weekday) % 7);
  while (cutoffFor(sunday, cfg).getTime() <= now.getTime()) sunday = addDays(sunday, 7);
  return sunday;
}

// A new order starts on the next delivery Sunday. The page sends the Sunday it
// showed, so an order is refused if that date is no longer the next one.
// Returns the date to use, or an empty string when the request is not allowed.
export function chooseDeliveryDate(requested, now, cfg) {
  const next = nextDeliveryDate(now, cfg);
  return requested === undefined || requested === null || requested === next ? next : "";
}

// ---------- Validation ----------

// The version and variant digits are checked too, so an all-zero placeholder is
// refused. Two customers sharing a key would see each other's order.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Returns the key in lower case, or an empty string when it is not a UUID.
export function cleanOrderKey(value) {
  const key = typeof value === "string" ? value.trim().toLowerCase() : "";
  return UUID.test(key) ? key : "";
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function between(value, min, max) {
  return value.length >= min && value.length <= max;
}

// Name, email and phone rules shared by the interest form and the order form.
function checkContact(payload, fail) {
  const name = text(payload.name);
  const email = text(payload.email);
  const phone = text(payload.phone);
  if (!between(name, 2, 80)) fail("name", "Please enter your name.");
  if (email.length > 120 || !EMAIL.test(email)) fail("email", "Please enter a valid email address.");
  if (phone.length > 40 || !between(phone.replace(/\D/g, ""), 10, 15)) {
    fail("phone", "Please enter a valid phone number.");
  }
  return { name, email, phone };
}

function asObject(payload) {
  return payload !== null && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
}

export function validateInterest(raw) {
  const payload = asObject(raw);
  const errors = [];
  const fail = (field, message) => errors.push({ field, message });
  const clean = checkContact(payload, fail);
  clean.area = text(payload.area);
  if (!between(clean.area, 2, 80)) fail("area", "Please tell us your area.");
  return { ok: errors.length === 0, errors, clean: errors.length === 0 ? clean : null };
}

export function validateOrder(raw, cfg, menuDishIds) {
  const payload = asObject(raw);
  const errors = [];
  const fail = (field, message) => errors.push({ field, message });

  const { plan, adults, children } = payload;
  const planOk = [3, 5, 7].includes(plan);
  if (!planOk) fail("plan", "Please choose 3, 5 or 7 dinners.");

  const countOk = (n) => Number.isInteger(n) && n >= 0 && n <= 6;
  const adultsOk = countOk(adults);
  const childrenOk = countOk(children);
  if (!adultsOk) fail("adults", "Please choose between 0 and 6 adults.");
  if (!childrenOk) fail("children", "Please choose between 0 and 6 children.");
  const peopleOk = adultsOk && childrenOk && adults + children >= 1;
  if (adultsOk && childrenOk && !peopleOk) fail("adults", "Please choose at least one person.");

  // Lines for the same dish and size are merged into one.
  const merged = new Map();
  const totals = { adult: 0, child: 0 };
  let itemsOk = Array.isArray(payload.items) && payload.items.length > 0;
  if (itemsOk) {
    for (const entry of payload.items) {
      const { dish_id, size, quantity } = asObject(entry);
      if (
        !menuDishIds.includes(dish_id) ||
        (size !== "adult" && size !== "child") ||
        !Number.isSafeInteger(quantity) ||
        quantity < 1
      ) {
        itemsOk = false;
        break;
      }
      totals[size] += quantity;
      const key = `${dish_id}|${size}`;
      const line = merged.get(key);
      if (line) line.quantity += quantity;
      else merged.set(key, { dish_id, size, quantity });
    }
  }
  if (!itemsOk) {
    fail("items", "Please choose your dishes from the menu.");
  } else if (planOk && peopleOk) {
    if (totals.adult !== adults * plan) {
      fail("items", `Please choose exactly ${adults * plan} adult portions.`);
    }
    if (totals.child !== children * plan) {
      fail("items", `Please choose exactly ${children * plan} child portions.`);
    }
  }

  const contact = checkContact(payload, fail);

  const address = text(payload.address);
  if (!between(address, 5, 240)) fail("address", "Please enter your delivery address.");

  const outward = outwardOf(payload.postcode);
  if (!postcodeAllowed(payload.postcode, cfg.area_postcodes)) {
    fail("postcode", "Sorry, we do not deliver to that postcode yet.");
  }

  const deliveryNotes = text(payload.delivery_notes);
  const notesGiven = payload.delivery_notes !== undefined && payload.delivery_notes !== null;
  if (deliveryNotes.length > 500 || (notesGiven && typeof payload.delivery_notes !== "string")) {
    fail("delivery_notes", "Please keep delivery notes under 500 characters.");
  }

  const orderKey = cleanOrderKey(payload.order_key);
  if (!orderKey) fail("order_key", "Please refresh the page and try again.");

  // Optional. Only the shape is checked here, chooseDeliveryDate decides whether
  // the date is on offer.
  const deliveryDate = payload.delivery_date ?? null;
  if (deliveryDate !== null && !isDateString(deliveryDate)) {
    fail("delivery_date", "Please choose a delivery date we offer.");
  }

  if (errors.length > 0) return { ok: false, errors, clean: null };

  const compact = normalisePostcode(payload.postcode).replace(" ", "");
  return {
    ok: true,
    errors,
    clean: {
      order_key: orderKey,
      plan,
      adults,
      children,
      items: [...merged.values()],
      ...contact,
      address,
      postcode: `${outward} ${compact.slice(outward.length)}`,
      outward,
      delivery_notes: deliveryNotes,
      delivery_date: deliveryDate,
    },
  };
}
