// GENERATED from MnM-Laundromat-Application/src/lib/helpCenter.ts. Do not edit here:
// change the app file, then run there: node scripts/export-help-articles.mjs <this file>
// src/lib/helpCenter.ts
var ALL = ["customer", "driver", "laundromat", "guest"];
var HELP_ARTICLES = [
  // ------------------------------------------------------------------ customers
  {
    id: "where-is-my-order",
    audiences: ["customer"],
    title: "Where is my order?",
    answer: "Open the order to see where it is right now. Once a driver has it, you can follow them live on the map. Every step, from pickup to the laundromat to delivery, shows on the order screen as it happens.",
    keywords: ["where is my order", "where is my laundry", "track", "tracking", "status", "late", "delay", "taking long", "not arrived", "eta", "when will", "how long until", "driver location", "still waiting", "where is my driver", "driver is not here", "not here yet", "driver on the way"],
    actions: ["track_order", "orders"],
    topic: true,
    live: "active_order"
  },
  {
    id: "cancel-order",
    audiences: ["customer"],
    title: "Cancel an order",
    answer: "Until a driver accepts your order you can cancel it yourself from the order screen, and what you paid goes back to your M&M wallet straight away. Once a driver is on the way, send us a message and we will sort it out with the driver and the laundromat.",
    keywords: ["cancel", "cancellation", "change my mind", "dont want", "stop order", "ordered by mistake"],
    actions: ["orders"],
    topic: true
  },
  {
    id: "refund",
    audiences: ["customer"],
    title: "Refunds",
    answer: "If an order is cancelled before it is collected, the money goes back to your M&M wallet straight away and you can use it on your next order. For anything else, such as damage or missing items, report the problem from the order screen with a photo. A person reviews every report and refunds approved claims to your wallet.",
    keywords: ["refund", "money back", "reimburse", "charged", "overcharged", "pay back", "compensation", "claim"],
    actions: ["report_issue", "wallet"],
    topic: true
  },
  {
    id: "damaged-or-missing",
    audiences: ["customer"],
    title: "Something is damaged or missing",
    answer: "Sorry about that. Open the order and choose Report a problem, then add photos and say which items are affected. Your driver photographed the bags at pickup, so we can check what was collected. If you added the protection plan at checkout, approved claims are paid up to the amount shown on your receipt.",
    keywords: ["damaged", "damage", "ruined", "torn", "stain", "stained", "shrunk", "faded", "missing", "lost", "not all", "item missing", "wrong clothes", "wrong items", "order is wrong", "someone elses", "bleach", "colour ran"],
    actions: ["report_issue"],
    topic: true
  },
  {
    id: "payment-failed",
    audiences: ["customer"],
    title: "My payment did not go through",
    answer: "Payments go through Ozow, straight from your bank. If you closed the bank page early, the order waits as Awaiting payment for up to an hour so you can finish paying, then it is cancelled with no charge. If money left your account but the order still shows Awaiting payment, it usually updates within a few minutes. If it does not, send us a message with the time you paid and we will match it.",
    keywords: ["payment failed", "payment", "pay", "ozow", "eft", "bank", "awaiting payment", "declined", "card", "paid twice", "double charged", "charged twice", "did not go through", "transaction"],
    actions: ["orders", "wallet"],
    topic: true
  },
  {
    id: "wallet-topup",
    audiences: ["customer"],
    title: "M&M wallet and top-ups",
    answer: "Your wallet holds refunds and any money you top up. Top up with Ozow from the Wallet screen; the balance updates as soon as Ozow confirms the payment. At checkout you can pay from your wallet or with Ozow.",
    keywords: ["wallet", "top up", "topup", "balance", "credit", "load money", "add money"],
    actions: ["wallet"]
  },
  {
    id: "not-home",
    audiences: ["customer"],
    title: "I will not be home for pickup or delivery",
    answer: "Message your driver from the order screen and tell them where to collect or leave the bag. At delivery the driver needs your delivery PIN, so share it only with someone you trust to receive the laundry for you.",
    keywords: ["not home", "not be home", "away", "out", "missed pickup", "missed delivery", "reschedule", "change time", "later", "leave at gate", "neighbour", "security guard"],
    actions: ["orders"]
  },
  {
    id: "delivery-pin",
    audiences: ["customer", "driver"],
    title: "The delivery PIN",
    answer: "Every order has a 4-digit delivery PIN that only the customer can see, on the order screen. The driver asks for it at the door and enters it to finish the delivery. This proves the laundry reached the right person, so never share it before the driver arrives.",
    keywords: ["pin", "delivery pin", "code", "otp", "driver asking code", "wrong pin", "pin not working"],
    actions: ["track_order"]
  },
  {
    id: "prices",
    audiences: ["customer", "guest"],
    title: "Prices and fees",
    answer: "Each laundromat sets its own prices, and you see them on the laundromat's page before you order. Checkout shows the delivery fee and any extras, such as express service or the protection plan, before you pay. Prices include VAT.",
    keywords: ["price", "prices", "cost", "how much", "fee", "fees", "delivery fee", "expensive", "cheap", "quote", "per kg", "vat"],
    actions: ["new_order"],
    topic: true
  },
  {
    id: "turnaround",
    audiences: ["customer", "guest"],
    title: "How long does it take?",
    answer: "It depends on the laundromat and how busy it is. Each laundromat's page shows its typical turnaround once it has finished a few orders, and express service, where a laundromat offers it, is faster. You can follow every step live once you order.",
    keywords: ["how long", "turnaround", "same day", "next day", "express", "fast", "quick", "hours", "time to wash"]
  },
  {
    id: "prepare-bag",
    audiences: ["customer", "guest"],
    title: "How should I pack my laundry?",
    answer: "Use any bag you can close. Empty the pockets and add a note at checkout for anything that needs special care, such as delicates or items that must not be tumble dried. Your driver photographs the bags at pickup.",
    keywords: ["bag", "pack", "prepare", "pockets", "delicate", "separate", "whites", "colours", "special care", "instructions"]
  },
  {
    id: "protection-plan",
    audiences: ["customer", "guest"],
    title: "The protection plan",
    answer: "An optional add-on at checkout that covers your items against loss or damage. The price per order and the most it pays out are shown at checkout before you pay.",
    keywords: ["protection", "insurance", "cover", "insured", "protection plan", "guarantee"]
  },
  {
    id: "areas",
    audiences: ["customer", "guest"],
    title: "Where do you deliver?",
    answer: "Enter your address when you start an order and you will see every laundromat that collects from you. If none show, we do not cover your area yet. Tell us where you are and we will let you know when we do.",
    keywords: ["area", "areas", "deliver to", "available in", "cover", "coverage", "suburb", "location", "near me", "my area", "johannesburg", "pretoria", "cape town", "durban", "soweto"],
    actions: ["new_order"],
    topic: true
  },
  {
    id: "driver-behaviour",
    audiences: ["customer"],
    title: "A problem with my driver",
    answer: "Thank you for telling us. Send us a message with what happened and a person will look into it with the driver. If you ever feel unsafe, call the police on 10111 first.",
    keywords: ["rude", "driver rude", "driver late", "unprofessional", "complain", "complaint", "driver did not", "driver never came", "no show"],
    actions: ["orders"]
  },
  // ------------------------------------------------------------------ drivers
  {
    id: "driver-verification",
    audiences: ["driver", "laundromat"],
    title: "When will my account be approved?",
    answer: "After you upload every document, we run automatic checks and then a person at M&M reviews your account. You will get a notification as soon as it is approved, or if we need a clearer photo of a document. You can see the status of each document on the Verification screen.",
    keywords: ["approved", "approval", "verify", "verification", "verified", "documents", "kyc", "pending", "under review", "rejected", "id", "licence", "license", "selfie", "how long approval"],
    actions: ["verification"],
    topic: true
  },
  {
    id: "driver-no-jobs",
    audiences: ["driver"],
    title: "I am not getting any jobs",
    answer: "Make sure you are online and that location access is set to Always for the M&M app. Jobs appear for orders near your active area, so you get more of them near busy laundromats. Your account also needs to be approved before jobs show.",
    keywords: ["no jobs", "no orders", "not getting", "jobs", "requests", "online", "offline", "available jobs", "quiet", "active area"],
    topic: true
  },
  {
    id: "driver-payouts",
    audiences: ["driver", "laundromat"],
    title: "Getting paid",
    answer: "What you earn on each completed order goes into your M&M balance. Add your bank account on the Earnings screen, then withdraw any time your balance is R50 or more. Every withdrawal is checked by a person before it is paid to your bank.",
    keywords: ["paid", "payout", "payouts", "withdraw", "withdrawal", "earnings", "money", "bank account", "when do i get paid", "payment", "not paid"],
    actions: ["earnings"],
    topic: true
  },
  {
    id: "driver-pickup-problem",
    audiences: ["driver"],
    title: "The customer is not answering",
    answer: "Message or call the customer from the job screen and wait a few minutes. If you still cannot reach them, send us a message from the job and we will decide what happens next. Do not leave laundry anywhere the customer has not asked you to.",
    keywords: ["customer not answering", "not home", "no answer", "cant find", "wrong address", "gate", "customer not there", "waiting for customer"],
    topic: true
  },
  {
    id: "driver-pin-wrong",
    audiences: ["driver"],
    title: "The delivery PIN does not work",
    answer: "Ask the customer to read the PIN from their order screen again; it is 4 digits. If it still does not work, do not hand over the laundry. Send us a message from the job and we will check it with you.",
    keywords: ["pin wrong", "pin not working", "wrong pin", "invalid pin", "customer has no pin", "pin"]
  },
  {
    id: "driver-phone-change",
    audiences: ["driver"],
    title: "I got a new phone",
    answer: "For your safety, a driver account works on one phone at a time. Send us a message and we will reset it, then go online on the new phone to register it.",
    keywords: ["new phone", "changed phone", "different phone", "device", "phone lost", "phone stolen", "cannot go online"]
  },
  // ------------------------------------------------------------------ laundromats
  {
    id: "laundromat-prices",
    audiences: ["laundromat"],
    title: "Set or change my prices",
    answer: "Open Services to set the price of every service and item you offer. Customers see your prices straight away, and orders are always charged at the price shown when the customer ordered.",
    keywords: ["set prices", "change prices", "price list", "services", "my prices", "add service", "remove service", "menu"],
    actions: ["services"],
    topic: true
  },
  {
    id: "laundromat-hours",
    audiences: ["laundromat"],
    title: "Opening hours and pausing orders",
    answer: "Set your opening hours on the Hours screen. Customers can only order from you while you are open, so update them for public holidays or days you are closed.",
    keywords: ["hours", "opening hours", "closed", "holiday", "pause", "busy", "stop orders", "too many orders", "open"],
    actions: ["hours"],
    topic: true
  },
  {
    id: "laundromat-orders",
    audiences: ["laundromat"],
    title: "How orders reach me",
    answer: "New orders appear on your dashboard the moment a customer pays, with a notification on your phone. A driver brings the bags to you; mark the order as being cleaned, then ready, and a driver collects it for delivery.",
    keywords: ["new order", "orders", "how do orders work", "notification", "ready", "mark ready", "driver collect", "processing"],
    topic: true
  },
  // ------------------------------------------------------------------ everyone
  {
    id: "account-login",
    audiences: ALL,
    title: "I cannot sign in",
    answer: "Sign in with your phone number and the SMS code, or with your email and password. If the code does not arrive, wait a minute and tap Resend, and check that the number starts with your country code. Forgot your password? Use Forgot password on the sign-in screen.",
    keywords: ["login", "log in", "sign in", "signin", "password", "forgot password", "sms", "code not received", "otp", "locked out", "cannot access"],
    actions: ["security"]
  },
  {
    id: "delete-account",
    audiences: ALL,
    title: "Delete my account or data",
    answer: "Open Account and tap Delete account at the bottom. We keep only what the law requires, such as order and payment records for tax, and remove the rest. For a copy of your data, send us a message.",
    keywords: ["delete account", "remove account", "close account", "delete my data", "popia", "privacy", "my data", "unsubscribe"],
    actions: ["account", "privacy"]
  },
  {
    id: "become-partner",
    audiences: ["guest", "customer"],
    title: "Drive or list my laundromat with M&M",
    answer: "Download the M&M app and sign up as a driver or a laundromat. You upload your documents in the app, a person at M&M reviews them, and you can start as soon as you are approved. Laundromats set their own prices.",
    keywords: ["become a driver", "drive for", "join", "partner", "list my laundromat", "sign up laundromat", "work for", "jobs at", "apply", "register as driver"]
  }
];
var HUMAN_RE = /\b(human|person|agent|someone|somebody|real people|consultant|manager|talk to you|speak to)\b/i;
var URGENT_RE = /\b(unsafe|danger|dangerous|threat|threaten|threatened|assault|attack|attacked|harass|harassed|harassment|accident|robbed|robbery|hijack|weapon|gun|knife|emergency|police|hurt|injured|stolen)\b/i;
var STOP = new Set(
  "a an the i im i'm my me we our you your it its is are was were be been am do does did to of in on at for with and or but so if not no can could would should will how what when where why which who this that there here please hi hello hey thanks thank just get got have has had need want from about".split(" ")
);
function normalise(text) {
  return text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
function stem(word) {
  if (word.length <= 4) return word;
  for (const suffix of ["ings", "ing", "ied", "ies", "ed", "es", "s"]) {
    if (word.endsWith(suffix) && word.length - suffix.length >= 3) {
      const base = word.slice(0, -suffix.length);
      return suffix === "ied" || suffix === "ies" ? `${base}y` : base;
    }
  }
  return word;
}
function tokens(text) {
  return normalise(text).split(" ").filter((t) => t && !STOP.has(t)).map(stem);
}
function nearlyEqual(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
function searchHelp(query, audience, limit = 3) {
  const text = ` ${normalise(query)} `;
  const qTokens = tokens(query);
  if (qTokens.length === 0) return [];
  const out = [];
  for (const article of HELP_ARTICLES) {
    if (!article.audiences.includes(audience)) continue;
    let score = 0;
    const used = /* @__PURE__ */ new Set();
    for (const kw of article.keywords) {
      const k = normalise(kw);
      const kTokens = tokens(kw);
      if (kTokens.length === 0) continue;
      if (k.includes(" ") && text.includes(` ${k} `)) {
        score += 2 + kTokens.length;
        kTokens.forEach((t) => used.add(t));
        continue;
      }
      if (kTokens.length === 1) {
        const t = kTokens[0];
        if (used.has(t)) continue;
        if (qTokens.some((q) => nearlyEqual(q, t))) {
          score += 1.5;
          used.add(t);
        }
      } else if (kTokens.every((t) => qTokens.some((q) => nearlyEqual(q, t)))) {
        score += 1 + kTokens.length * 0.75;
        kTokens.forEach((t) => used.add(t));
      }
    }
    for (const t of tokens(article.title)) {
      if (!used.has(t) && qTokens.includes(t)) score += 0.75;
    }
    if (score > 0) out.push({ article, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
var CONFIDENT_SCORE = 3;
function classifyMessage(message, audience) {
  if (URGENT_RE.test(message)) return { kind: "urgent" };
  if (HUMAN_RE.test(message)) return { kind: "human" };
  if (normalise(message).split(" ").length > 40) return { kind: "none" };
  const matches = searchHelp(message, audience, 3);
  if (matches.length === 0) return { kind: "none" };
  const short = tokens(message).length <= 3;
  const clearWinner = matches.length === 1 || matches[0].score > matches[1].score;
  const confident = matches[0].score >= CONFIDENT_SCORE || short && clearWinner && matches[0].score >= 1.5;
  if (!confident) return { kind: "none" };
  return { kind: "answer", match: matches[0], others: matches.slice(1).filter((m) => m.score >= CONFIDENT_SCORE - 1) };
}
function helpTopics(audience) {
  return HELP_ARTICLES.filter((a) => a.topic && a.audiences.includes(audience));
}
function articlesFor(audience) {
  return HELP_ARTICLES.filter((a) => a.audiences.includes(audience));
}
function audienceFor(userType) {
  return userType === "driver" || userType === "laundromat" || userType === "customer" ? userType : "customer";
}
export {
  CONFIDENT_SCORE,
  HELP_ARTICLES,
  articlesFor,
  audienceFor,
  classifyMessage,
  helpTopics,
  normalise,
  searchHelp,
  stem
};
