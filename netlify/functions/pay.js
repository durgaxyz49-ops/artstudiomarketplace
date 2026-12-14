const crypto = require("crypto");

const CATALOG = {
  "art-studio-template":   { cents: 2900, dl: "DL_ART_STUDIO_TEMPLATE" },
  "fitness-template":      { cents: 2900, dl: "DL_FITNESS_TEMPLATE" },
  "jewellery-template":    { cents: 2900, dl: "DL_JEWELLERY_TEMPLATE" },
  "pricing-table-builder": { cents: 1900, dl: "DL_PRICING_TABLE_BUILDER" },
  "quick-whatsapp-chat":   { cents: 1500, dl: "DL_QUICK_WHATSAPP_CHAT" },
};
const json = (code, obj) => ({ statusCode: code, headers: { "Content-Type": "application/json" }, body: JSON.stringify(obj) });

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "POST only" });
  const key = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key || !secret) return json(500, { error: "Payment keys are not set on the server." });
  const auth = "Basic " + Buffer.from(`${key}:${secret}`).toString("base64");
  let body = {}; try { body = JSON.parse(event.body || "{}"); } catch (e) {}
  const item = CATALOG[body.id];
  if (!item) return json(400, { error: "Unknown product." });
  const action = (event.queryStringParameters || {}).action;

  if (action === "order") {
    const r = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: auth },
      body: JSON.stringify({
        amount: item.cents, currency: "USD",
        payment_capture: 1,
        notes: { product: body.id, name: body.name, email: body.email },
      }),
    });
    const o = await r.json();
    if (!r.ok) return json(502, { error: (o.error && o.error.description) || "Razorpay order failed." });
    return json(200, { key, order_id: o.id, amount: o.amount, currency: o.currency });
  }

  if (action === "verify") {
    const expected = crypto.createHmac("sha256", secret)
      .update(`${body.razorpay_order_id}|${body.razorpay_payment_id}`).digest("hex");
    const sig = body.razorpay_signature || "";
    const ok = sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
    if (!ok) return json(400, { error: "Payment signature did not match." });
    const o = await (await fetch(`https://api.razorpay.com/v1/orders/${body.razorpay_order_id}`, { headers: { Authorization: auth } })).json();
    if (!o.notes || o.notes.product !== body.id || o.amount !== item.cents) return json(400, { error: "Order mismatch." });
    const url = process.env[item.dl];
    if (!url) return json(500, { error: "Download link not set for this product." });
    return json(200, { download_url: url });
  }
  return json(400, { error: "Unknown action." });
};
