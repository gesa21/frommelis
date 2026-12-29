import { test } from "node:test";
import assert from "node:assert/strict";
import config from "../../config.json" with { type: "json" };
import menu from "../../menu.json" with { type: "json" };
import {
  chargeAtFor,
  chooseDeliveryDate,
  cleanOrderKey,
  cutoffFor,
  isDateString,
  londonWallToUtc,
  nextDeliveryDate,
  normalisePostcode,
  outwardOf,
  postcodeAllowed,
  pricePence,
  riceCount,
  validateInterest,
  validateOrder,
} from "../src/logic.js";

const dishIds = menu.dishes.map((dish) => dish.id);

// Invented details only. 2 adults and 2 children on the 3 dinner plan.
function validPayload(changes = {}) {
  return {
    order_key: "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b",
    plan: 3,
    adults: 2,
    children: 2,
    items: [
      { dish_id: "beef-lasagne", size: "adult", quantity: 4 },
      { dish_id: "tuscan-chickpeas", size: "adult", quantity: 2 },
      { dish_id: "beef-lasagne", size: "child", quantity: 6 },
    ],
    name: "  Test Family  ",
    email: "test@example.com",
    phone: "+44 7000 000000",
    address: "1 Example Road, Twickenham",
    postcode: "tw1  1aa",
    delivery_notes: " Leave with a neighbour ",
    ...changes,
  };
}

function rejectedFields(changes) {
  const result = validateOrder(validPayload(changes), config, dishIds);
  assert.equal(result.ok, false);
  assert.equal(result.clean, null);
  return result.errors.map((error) => error.field);
}

// ---------- Prices ----------

for (const [plan, adults, children, weekly] of [
  [3, 2, 2, 6600],
  [5, 2, 2, 10000],
  [7, 2, 2, 13300],
  [3, 1, 0, 2100],
  [5, 2, 0, 6500],
  [7, 0, 2, 4900],
  [3, 0, 1, 1200],
]) {
  test(`price: plan ${plan}, ${adults} adults, ${children} children is ${weekly}p a week`, () => {
    assert.equal(pricePence(plan, adults, children, config.plans).weeklyPence, weekly);
  });
}

test("price: per dinner for a family of 2 and 2", () => {
  assert.equal(pricePence(3, 2, 2, config.plans).perDinnerPence, 2200);
  assert.equal(pricePence(5, 2, 2, config.plans).perDinnerPence, 2000);
  assert.equal(pricePence(7, 2, 2, config.plans).perDinnerPence, 1900);
});

test("price: invalid plans throw", () => {
  assert.throws(() => pricePence(4, 2, 2, config.plans));
  assert.throws(() => pricePence("toString", 2, 2, config.plans));
});

// ---------- Rice ----------

const dishMap = new Map(menu.dishes.map((dish) => [dish.id, dish]));

test("rice: only dishes that come with rice count, by size", () => {
  const items = [
    { dish_id: "chicken-cacciatore", size: "adult", quantity: 4 },
    { dish_id: "tuscan-chickpeas", size: "child", quantity: 3 },
    { dish_id: "meatballs-tomato", size: "child", quantity: 1 },
    { dish_id: "beef-lasagne", size: "adult", quantity: 2 },
    { dish_id: "beef-ragu", size: "child", quantity: 2 },
  ];
  assert.deepEqual(riceCount(items, dishMap), { adult: 4, child: 4 });
});

test("rice: none without rice dishes, or for a dish no longer on the menu", () => {
  for (const dish_id of ["beef-ragu", "an-old-dish"]) {
    assert.deepEqual(riceCount([{ dish_id, size: "adult", quantity: 6 }], dishMap), { adult: 0, child: 0 });
  }
});

// ---------- Postcodes ----------

for (const postcode of ["TW1 1AA", "tw11 9zz", "TW2 7AB", " tw1   1aa ", "TW11AA", "tw119zz"]) {
  test(`postcode allowed: "${postcode}"`, () => {
    assert.equal(postcodeAllowed(postcode, config.area_postcodes), true);
  });
}

for (const postcode of ["TW10 6AA", "TW12 2AA", "TW19 7AA", "SW1A 1AA", "garbage", "TW1", "", null, 42]) {
  test(`postcode rejected: ${JSON.stringify(postcode)}`, () => {
    assert.equal(postcodeAllowed(postcode, config.area_postcodes), false);
  });
}

test("postcode: normalise and outward part", () => {
  assert.equal(normalisePostcode("  tw11   9zz "), "TW11 9ZZ");
  assert.equal(outwardOf("sw1a 1aa"), "SW1A");
  assert.equal(outwardOf("nonsense"), "");
});

// ---------- Validation ----------

test("order: a valid full payload is accepted and cleaned", () => {
  const { ok, errors, clean } = validateOrder(validPayload(), config, dishIds);
  assert.deepEqual(errors, []);
  assert.equal(ok, true);
  assert.equal(clean.name, "Test Family");
  assert.equal(clean.postcode, "TW1 1AA");
  assert.equal(clean.outward, "TW1");
  assert.equal(clean.delivery_notes, "Leave with a neighbour");
  assert.equal(clean.items.length, 3);
});

test("order: repeated lines for one dish and size are merged", () => {
  const items = [
    { dish_id: "moussaka", size: "adult", quantity: 1 },
    { dish_id: "moussaka", size: "adult", quantity: 2 },
  ];
  const { ok, clean } = validateOrder(validPayload({ adults: 1, children: 0, items }), config, dishIds);
  assert.equal(ok, true);
  assert.deepEqual(clean.items, [{ dish_id: "moussaka", size: "adult", quantity: 3 }]);
});

test("order: plan 4 is rejected", () => {
  assert.deepEqual(rejectedFields({ plan: 4 }), ["plan"]);
});

test("order: plan as text is rejected", () => {
  assert.deepEqual(rejectedFields({ plan: "3" }), ["plan"]);
});

test("order: adults 7 is rejected", () => {
  assert.deepEqual(rejectedFields({ adults: 7 }), ["adults"]);
});

test("order: 0 people is rejected", () => {
  assert.ok(rejectedFields({ adults: 0, children: 0 }).includes("adults"));
});

test("order: item counts that do not match are rejected", () => {
  const short = [
    { dish_id: "beef-lasagne", size: "adult", quantity: 5 },
    { dish_id: "beef-lasagne", size: "child", quantity: 6 },
  ];
  assert.deepEqual(rejectedFields({ items: short }), ["items"]);
});

test("order: child portions with no children are rejected", () => {
  assert.deepEqual(rejectedFields({ children: 0 }), ["items"]);
});

test("order: an unknown dish id is rejected", () => {
  const items = [
    { dish_id: "mystery-pie", size: "adult", quantity: 6 },
    { dish_id: "beef-lasagne", size: "child", quantity: 6 },
  ];
  assert.deepEqual(rejectedFields({ items }), ["items"]);
});

test("order: negative, fractional and missing quantities are rejected", () => {
  for (const quantity of [-1, 0, 1.5, "6", undefined]) {
    const items = [{ dish_id: "beef-lasagne", size: "adult", quantity }];
    assert.deepEqual(rejectedFields({ items }), ["items"]);
  }
  assert.deepEqual(rejectedFields({ items: [null] }), ["items"]);
  assert.deepEqual(rejectedFields({ items: "beef-lasagne" }), ["items"]);
});

test("order: bad contact and address fields are each reported", () => {
  assert.deepEqual(rejectedFields({ name: "A" }), ["name"]);
  assert.deepEqual(rejectedFields({ email: "not an email" }), ["email"]);
  assert.deepEqual(rejectedFields({ phone: "12345" }), ["phone"]);
  assert.deepEqual(rejectedFields({ address: "1 A" }), ["address"]);
  assert.deepEqual(rejectedFields({ postcode: "TW10 6AA" }), ["postcode"]);
  assert.deepEqual(rejectedFields({ delivery_notes: "x".repeat(501) }), ["delivery_notes"]);
});

test("order: a payload that is not an object is rejected without throwing", () => {
  for (const payload of [null, undefined, [], "text", 7]) {
    assert.equal(validateOrder(payload, config, dishIds).ok, false);
  }
});

test("interest: valid accepted, missing area rejected", () => {
  const lead = { name: "Test", email: "test@example.com", phone: "07000 000000", area: "Teddington" };
  assert.equal(validateInterest(lead).ok, true);
  assert.equal(validateInterest({ ...lead, area: "" }).ok, false);
  assert.equal(validateInterest(null).ok, false);
});

// ---------- Dates ----------

test("date: cut-off in winter is 18:00 UTC", () => {
  assert.equal(cutoffFor("2027-01-17", config).toISOString(), "2027-01-14T18:00:00.000Z");
});

test("date: charge time in winter is 20:00 UTC", () => {
  assert.equal(chargeAtFor("2027-01-17", config).toISOString(), "2027-01-14T20:00:00.000Z");
});

test("date: cut-off in British Summer Time is 17:00 UTC", () => {
  assert.equal(cutoffFor("2027-04-04", config).toISOString(), "2027-04-01T17:00:00.000Z");
});

test("date: wall times either side of the 28 March 2027 clock change", () => {
  assert.equal(londonWallToUtc("2027-03-28", "00:30").toISOString(), "2027-03-28T00:30:00.000Z");
  assert.equal(londonWallToUtc("2027-03-28", "02:30").toISOString(), "2027-03-28T01:30:00.000Z");
});

for (const [label, now, expected] of [
  ["the day before the cut-off", "2027-01-13T12:00:00Z", "2027-01-17"],
  ["one minute before the cut-off", "2027-01-14T17:59:00Z", "2027-01-17"],
  ["exactly on the cut-off", "2027-01-14T18:00:00Z", "2027-01-24"],
  ["one minute after the cut-off", "2027-01-14T18:01:00Z", "2027-01-24"],
  ["before the first delivery", "2026-12-29T12:00:00Z", "2027-01-17"],
  ["across the clock change", "2027-03-26T19:00:00Z", "2027-04-04"],
  ["one minute before a summer cut-off", "2027-04-01T16:59:00Z", "2027-04-04"],
  ["one minute after a summer cut-off", "2027-04-01T17:01:00Z", "2027-04-11"],
  ["across a month end", "2027-01-28T19:00:00Z", "2027-02-07"],
  ["across a year end", "2027-12-30T19:00:00Z", "2028-01-09"],
]) {
  test(`date: next delivery ${label}`, () => {
    assert.equal(nextDeliveryDate(new Date(now), config), expected);
  });
}

test("date: only real calendar dates are accepted", () => {
  assert.equal(isDateString("2027-01-17"), true);
  assert.equal(isDateString("2027-02-30"), false);
  assert.equal(isDateString("17/01/2027"), false);
});

// ---------- The Sunday an order starts on ----------

// On this day the next delivery is 24 January.
const midJanuary = new Date("2027-01-19T12:00:00Z");

for (const [label, requested, expected] of [
  ["absent uses the next delivery", undefined, "2027-01-24"],
  ["null uses the next delivery", null, "2027-01-24"],
  ["the next delivery is accepted", "2027-01-24", "2027-01-24"],
  ["the Sunday after next is rejected", "2027-01-31", ""],
  ["a Tuesday is rejected", "2027-01-26", ""],
  ["a past Sunday is rejected", "2027-01-17", ""],
  ["empty text is rejected", "", ""],
  ["a number is rejected", 20270124, ""],
  ["a list is rejected", ["2027-01-24"], ""],
]) {
  test(`delivery date: ${label}`, () => {
    assert.equal(chooseDeliveryDate(requested, midJanuary, config), expected);
  });
}

test("delivery date: a Sunday is refused once its cut-off has passed", () => {
  const after = new Date("2027-01-21T18:00:00Z");
  assert.equal(chooseDeliveryDate("2027-01-24", after, config), "");
  assert.equal(chooseDeliveryDate("2027-01-31", after, config), "2027-01-31");
});

test("order: delivery_date is optional and its shape is checked", () => {
  assert.equal(validateOrder(validPayload(), config, dishIds).clean.delivery_date, null);
  const dated = validateOrder(validPayload({ delivery_date: "2027-01-24" }), config, dishIds);
  assert.equal(dated.clean.delivery_date, "2027-01-24");
  for (const delivery_date of ["24/01/2027", "2027-02-30", "", 20270124, {}]) {
    assert.deepEqual(rejectedFields({ delivery_date }), ["delivery_date"]);
  }
});

// ---------- Order key ----------

test("order key: a UUID is accepted and stored in lower case", () => {
  const order_key = "3F2B8C1E-5D4A-4E6F-9A7B-0C1D2E3F4A5B";
  const { ok, clean } = validateOrder(validPayload({ order_key }), config, dishIds);
  assert.equal(ok, true);
  assert.equal(clean.order_key, order_key.toLowerCase());
});

test("order key: keys made by crypto.randomUUID are accepted", () => {
  for (let i = 0; i < 100; i++) {
    const key = crypto.randomUUID();
    assert.equal(cleanOrderKey(key), key);
  }
});

for (const [label, order_key] of [
  ["missing", undefined],
  ["null", null],
  ["empty", ""],
  ["a number", 12345],
  ["ordinary text", "not-a-uuid"],
  ["too short", "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5"],
  ["too long", "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b0"],
  ["no dashes", "3f2b8c1e5d4a4e6f9a7b0c1d2e3f4a5b"],
  ["a letter outside a to f", "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5g"],
  ["all zeros", "00000000-0000-0000-0000-000000000000"],
  ["a list", ["3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b"]],
]) {
  test(`order key rejected: ${label}`, () => {
    assert.deepEqual(rejectedFields({ order_key }), ["order_key"]);
  });
}
