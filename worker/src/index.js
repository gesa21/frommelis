import config from "../../config.json";
import menu from "../../menu.json";
import {
  chargeAtFor,
  chooseDeliveryDate,
  cleanOrderKey,
  cutoffFor,
  isDateString,
  nextDeliveryDate,
  pricePence,
  riceCount,
  validateInterest,
  validateOrder,
} from "./logic.js";

// Only addresses we own. If the site moves to its own domain, add that here.
const ALLOWED_ORIGINS = [
  "https://gesa21.github.io",
  "http://localhost:8791",
  "http://127.0.0.1:8791",
];
const MAX_BODY_BYTES = 10 * 1024;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_KEEP_MS = 24 * 60 * 60 * 1000;
const RATE_LIMITS = { "/api/interest": 8, "/api/order": 5 };

const DISHES = new Map(menu.dishes.map((dish) => [dish.id, dish]));
// Dishes switched off in menu.json cannot be ordered.
const ORDERABLE_IDS = menu.dishes.filter((dish) => dish.available !== false).map((dish) => dish.id);

// ---------- Responses ----------

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function withCors(request, response) {
  const origin = request.headers.get("Origin");
  response.headers.append("Vary", "Origin");
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", "content-type, authorization");
    response.headers.set("Access-Control-Max-Age", "86400");
  }
  return response;
}

// ---------- Requests ----------

// Returns { data } or { response } when the body is too large or is not JSON.
// The size is counted while reading, because Content-Length can be missing.
async function readJson(request) {
  const chunks = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return { response: json({ error: "too_large" }, 413) };
      }
      chunks.push(value);
    }
  }
  try {
    return { data: JSON.parse(await new Blob(chunks).text()) };
  } catch {
    return { response: json({ error: "bad_json" }, 400) };
  }
}

async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

async function overRateLimit(request, env, endpoint) {
  const digest = await sha256(request.headers.get("CF-Connecting-IP") || "unknown");
  const ipHash = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
  const now = Date.now();
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM rate_events WHERE ip_hash = ? AND endpoint = ? AND created_at > ?"
  )
    .bind(ipHash, endpoint, new Date(now - RATE_WINDOW_MS).toISOString())
    .first("n");
  if (recent >= RATE_LIMITS[endpoint]) return true;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO rate_events (ip_hash, endpoint, created_at) VALUES (?, ?, ?)").bind(
      ipHash,
      endpoint,
      new Date(now).toISOString()
    ),
    env.DB.prepare("DELETE FROM rate_events WHERE created_at < ?").bind(
      new Date(now - RATE_KEEP_MS).toISOString()
    ),
  ]);
  return false;
}

// Both sides are hashed first, so the loop always compares 32 bytes and the
// time taken gives away neither the content nor the length of the secret.
async function isAdmin(request, env) {
  if (!env.ADMIN_SECRET) return false;
  const [given, wanted] = await Promise.all([
    sha256(request.headers.get("Authorization") || ""),
    sha256(`Bearer ${env.ADMIN_SECRET}`),
  ]);
  let difference = 0;
  for (let i = 0; i < wanted.length; i++) difference |= given[i] ^ wanted[i];
  return difference === 0;
}

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ---------- Shared reads ----------

async function readSettings(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
  const settings = Object.fromEntries(results.map((row) => [row.key, row.value]));
  return {
    orderingOpen: settings.ordering_open === "true",
    holdCharges: settings.hold_charges === "true",
  };
}

// ---------- Public endpoints ----------

async function getStatus(env) {
  const settings = await readSettings(env);
  const date = nextDeliveryDate(new Date(), config);
  return json({
    ordering_open: settings.orderingOpen,
    first_delivery_date: config.first_delivery_date,
    next_delivery_date: date,
    cutoff_iso: cutoffFor(date, config).toISOString(),
    charge_iso: chargeAtFor(date, config).toISOString(),
  });
}

async function postInterest(request, env) {
  if (await overRateLimit(request, env, "/api/interest")) return json({ error: "slow_down" }, 429);
  const { data, response } = await readJson(request);
  if (response) return response;
  const { ok, errors, clean } = validateInterest(data);
  if (!ok) return json({ error: "invalid", errors }, 400);
  await env.DB.prepare("INSERT INTO leads (created_at, name, email, phone, area) VALUES (?, ?, ?, ?, ?)")
    .bind(new Date().toISOString(), clean.name, clean.email, clean.phone, clean.area)
    .run();
  return json({ ok: true }, 201);
}

// The reply for an order that is already saved under this key, or null.
async function savedOrder(env, orderKey) {
  if (!orderKey) return null;
  const row = await env.DB.prepare(
    `SELECT h.manage_token, o.delivery_date, o.total_pence
      FROM orders o JOIN households h ON h.id = o.household_id WHERE o.order_key = ?`
  )
    .bind(orderKey)
    .first();
  return row && json({ ok: true, ...row, repeat: true });
}

async function postOrder(request, env) {
  const { orderingOpen } = await readSettings(env);
  const { data, response } = await readJson(request);
  // A retry is answered first. The order is already saved, even if ordering has
  // closed, the cut-off has passed or the customer has tried many times. The
  // rate limit still covers everything else.
  const saved = await savedOrder(env, cleanOrderKey(data?.order_key));
  if (saved) return saved;
  if (!orderingOpen) return json({ error: "closed" }, 403);
  if (await overRateLimit(request, env, "/api/order")) return json({ error: "slow_down" }, 429);
  if (response) return response;
  const now = new Date();
  const deliveryDate = chooseDeliveryDate(data?.delivery_date, now, config);
  if (!deliveryDate) return json({ error: "bad_date" }, 400);
  const { ok, errors, clean } = validateOrder(data, config, ORDERABLE_IDS);
  if (!ok) return json({ error: "invalid", errors }, 400);

  const createdAt = now.toISOString();
  const { weeklyPence } = pricePence(clean.plan, clean.adults, clean.children, config.plans);

  const householdId = crypto.randomUUID();
  const orderId = crypto.randomUUID();
  const manageToken = newToken();
  const statements = [
    env.DB.prepare(
      `INSERT INTO households
        (id, created_at, name, email, phone, address, postcode, outward, delivery_notes, manage_token)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      householdId,
      createdAt,
      clean.name,
      clean.email,
      clean.phone,
      clean.address,
      clean.postcode,
      clean.outward,
      clean.delivery_notes,
      manageToken
    ),
    env.DB.prepare(
      `INSERT INTO orders
        (id, order_key, created_at, household_id, delivery_date, plan, adults, children, total_pence)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      orderId,
      clean.order_key,
      createdAt,
      householdId,
      deliveryDate,
      clean.plan,
      clean.adults,
      clean.children,
      weeklyPence
    ),
    ...clean.items.map((item) =>
      env.DB.prepare("INSERT INTO order_items (order_id, dish_id, size, quantity) VALUES (?, ?, ?, ?)").bind(
        orderId,
        item.dish_id,
        item.size,
        item.quantity
      )
    ),
  ];
  try {
    // All or nothing, so a failed order never leaves half a record behind.
    await env.DB.batch(statements);
  } catch (error) {
    // Two tries with the same key can arrive together. The database keeps one.
    const justSaved = await savedOrder(env, clean.order_key);
    if (justSaved) return justSaved;
    throw error;
  }
  return json(
    { ok: true, manage_token: manageToken, delivery_date: deliveryDate, total_pence: weeklyPence },
    201
  );
}

async function getOrder(env, token) {
  const row = await env.DB.prepare(
    `SELECT h.name, h.postcode, o.id, o.delivery_date, o.plan, o.adults, o.children, o.total_pence, o.status
      FROM households h JOIN orders o ON o.household_id = h.id
      WHERE h.manage_token = ? ORDER BY o.delivery_date DESC LIMIT 1`
  )
    .bind(token)
    .first();
  if (!row) return json({ error: "not_found" }, 404);
  const { results } = await env.DB.prepare(
    "SELECT dish_id, size, quantity FROM order_items WHERE order_id = ? ORDER BY id"
  )
    .bind(row.id)
    .all();
  return json({
    name: row.name,
    postcode: row.postcode,
    delivery_date: row.delivery_date,
    total_pence: row.total_pence,
    cutoff_iso: cutoffFor(row.delivery_date, config).toISOString(),
    order: {
      plan: row.plan,
      adults: row.adults,
      children: row.children,
      status: row.status,
      items: results.map(describeItem),
      rice_bags: hasRice(riceCount(results, DISHES)) ? 1 : 0,
    },
  });
}

// ---------- Admin endpoints ----------

// Rice is 1 bag for each household, however many rice dishes they choose.
const hasRice = ({ adult, child }) => adult + child > 0;

function describeItem({ dish_id, size, quantity }) {
  return { dish_id, dish_name: DISHES.get(dish_id)?.name ?? dish_id, size, quantity };
}

// Confirmed orders for one date, with household details, payment and items.
async function ordersFor(env, date) {
  const [orders, items] = await env.DB.batch([
    env.DB.prepare(
      `SELECT o.id AS order_id, o.created_at, o.plan, o.adults, o.children, o.total_pence,
          h.name, h.email, h.phone, h.address, h.postcode, h.delivery_notes,
          COALESCE(p.status, 'not charged yet') AS payment_status
        FROM orders o JOIN households h ON h.id = o.household_id
        LEFT JOIN payments p ON p.household_id = o.household_id AND p.delivery_date = o.delivery_date
        WHERE o.delivery_date = ? AND o.status = 'confirmed'
        ORDER BY h.postcode, h.name`
    ).bind(date),
    env.DB.prepare(
      `SELECT i.order_id, i.dish_id, i.size, i.quantity
        FROM order_items i JOIN orders o ON o.id = i.order_id
        WHERE o.delivery_date = ? AND o.status = 'confirmed' ORDER BY i.id`
    ).bind(date),
  ]);
  const byOrder = new Map(orders.results.map((order) => [order.order_id, { ...order, items: [] }]));
  for (const item of items.results) byOrder.get(item.order_id)?.items.push(describeItem(item));
  return [...byOrder.values()].map((order) => ({ ...order, rice_portions: riceCount(order.items, DISHES) }));
}

async function adminSummary(env, date) {
  const [orders, settings, leadsCount] = await Promise.all([
    ordersFor(env, date),
    readSettings(env),
    env.DB.prepare("SELECT COUNT(*) AS n FROM leads").first("n"),
  ]);
  const totals = new Map(
    menu.dishes.map((dish) => [
      dish.id,
      { dish_id: dish.id, dish_name: dish.name, adult: 0, child: 0 },
    ])
  );
  const items = orders.flatMap((order) => order.items);
  let totalPortions = 0;
  for (const item of items) {
    // A dish later taken off the menu must still be cooked for this date.
    if (!totals.has(item.dish_id)) {
      totals.set(item.dish_id, { dish_id: item.dish_id, dish_name: item.dish_name, adult: 0, child: 0 });
    }
    totals.get(item.dish_id)[item.size] += item.quantity;
    totalPortions += item.quantity;
  }
  return json({
    delivery_date: date,
    cutoff_iso: cutoffFor(date, config).toISOString(),
    ordering_open: settings.orderingOpen,
    hold_charges: settings.holdCharges,
    orders,
    dish_totals: [...totals.values()],
    rice_bags: orders.filter((order) => hasRice(order.rice_portions)).length,
    rice_portions: riceCount(items, DISHES),
    total_portions: totalPortions,
    leads_count: leadsCount,
  });
}

async function readLeads(env) {
  const { results } = await env.DB.prepare(
    "SELECT id, created_at, name, email, phone, area, source FROM leads ORDER BY id DESC"
  ).all();
  return results;
}

const isFlag = (value) => value === "true" || value === "false";
const SETTING_RULES = new Map([
  ["ordering_open", isFlag],
  ["hold_charges", isFlag],
]);

async function postSettings(request, env) {
  const { data, response } = await readJson(request);
  if (response) return response;
  const rule = SETTING_RULES.get(data?.key);
  if (!rule) return json({ error: "unknown_setting" }, 400);
  if (!rule(data.value)) return json({ error: "invalid_value" }, 400);
  await env.DB.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  )
    .bind(data.key, data.value)
    .run();
  return json({ ok: true, key: data.key, value: data.value });
}

// Customers type these values, and a spreadsheet would run a cell that starts
// like a formula. A leading apostrophe keeps it as text. Plain international
// phone numbers such as +44 7000 000000 are left alone.
function csvCell(value) {
  let cell = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(cell) && !/^\+\d[\d ]*$/.test(cell)) cell = `'${cell}`;
  return `"${cell.replace(/"/g, '""')}"`;
}

function csv(filename, header, rows) {
  const body = [header, ...rows].map((row) => row.map(csvCell).join(",") + "\r\n").join("");
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}

async function exportOrders(env, date) {
  const orders = await ordersFor(env, date);
  return csv(
    `orders-${date}.csv`,
    [
      "delivery_date", "name", "phone", "email", "address", "postcode", "delivery_notes",
      "plan", "adults", "children", "items", "rice", "total_pounds", "payment_status", "order_id", "created_at",
    ],
    orders.map((order) => [
      date,
      order.name,
      order.phone,
      order.email,
      order.address,
      order.postcode,
      order.delivery_notes,
      order.plan,
      order.adults,
      order.children,
      order.items.map((item) => `${item.quantity} x ${item.dish_name} (${item.size})`).join("; "),
      hasRice(order.rice_portions)
        ? `1 bag for ${order.rice_portions.adult} adult and ${order.rice_portions.child} child portions`
        : "",
      (order.total_pence / 100).toFixed(2),
      order.payment_status,
      order.order_id,
      order.created_at,
    ])
  );
}

async function exportLeads(env) {
  const header = ["id", "created_at", "name", "email", "phone", "area", "source"];
  const leads = await readLeads(env);
  return csv("leads.csv", header, leads.map((lead) => header.map((column) => lead[column])));
}

async function handleAdmin(request, env, url, route) {
  if (!(await isAdmin(request, env))) return json({ error: "unauthorised" }, 401);
  if (route === "POST /api/admin/settings") return postSettings(request, env);
  if (route === "GET /api/admin/leads") return json({ leads: await readLeads(env) });
  if (route === "GET /api/admin/export/leads.csv") return exportLeads(env);

  const wantsSummary = route === "GET /api/admin/summary";
  if (wantsSummary || route === "GET /api/admin/export/orders.csv") {
    const date = url.searchParams.get("date") || nextDeliveryDate(new Date(), config);
    if (!isDateString(date)) return json({ error: "bad_date" }, 400);
    return wantsSummary ? adminSummary(env, date) : exportOrders(env, date);
  }
  return json({ error: "not_found" }, 404);
}

// ---------- Router ----------

async function handle(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  const url = new URL(request.url);
  const route = `${request.method} ${url.pathname}`;
  if (route === "GET /api/status") return getStatus(env);
  if (route === "POST /api/interest") return postInterest(request, env);
  if (route === "POST /api/order") return postOrder(request, env);
  const order = /^GET \/api\/order\/([A-Za-z0-9_-]{32})$/.exec(route);
  if (order) return getOrder(env, order[1]);
  if (url.pathname.startsWith("/api/admin/")) return handleAdmin(request, env, url, route);
  return json({ error: "not_found" }, 404);
}

export default {
  async fetch(request, env) {
    let response;
    try {
      response = await handle(request, env);
    } catch (error) {
      // Goes to the private Cloudflare log only, never to the caller.
      console.error("Unexpected error:", error?.message);
      response = json({ error: "server" }, 500);
    }
    return withCors(request, response);
  },
};
