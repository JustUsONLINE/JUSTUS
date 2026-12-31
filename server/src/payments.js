import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const plans = {
  "starter-experiences": { plan: "starter", access: "experiences", amount: 3000, duration: "month" },
  "starter-rizz-room": { plan: "starter", access: "rizz-room", amount: 3000, duration: "month" },
  plus: { plan: "plus", access: "all", amount: 5000, duration: "month" },
  pro: { plan: "pro", access: "all", amount: 50000, duration: "year" },
};
const referencePattern = /^jus_[0-9a-f]{32}$/i;

function addPlanDuration(base, duration) {
  const result = new Date(base);
  if (duration === "month") {
    const day = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + 1);
    const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
    result.setUTCDate(Math.min(day, lastDay));
  } else {
    const month = result.getUTCMonth();
    const day = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCFullYear(result.getUTCFullYear() + 1);
    result.setUTCMonth(month);
    const lastDay = new Date(Date.UTC(result.getUTCFullYear(), month + 1, 0)).getUTCDate();
    result.setUTCDate(Math.min(day, lastDay));
  }
  return result;
}

function activeExpiry(subscription, now) {
  const expiries = [];
  if (typeof subscription?.expiresAt?.toMillis === "function"
    && subscription.expiresAt.toMillis() > now) {
    expiries.push(subscription.expiresAt.toMillis());
  }
  if (typeof subscription?.additionalStarterPlan?.expiresAt?.toMillis === "function"
    && subscription.additionalStarterPlan.expiresAt.toMillis() > now) {
    expiries.push(subscription.additionalStarterPlan.expiresAt.toMillis());
  }
  return Math.max(0, ...expiries);
}

function activePlans(subscription, now) {
  const current = [];
  if (typeof subscription?.expiresAt?.toMillis === "function"
    && subscription.expiresAt.toMillis() > now) current.push(subscription);
  const additional = subscription?.additionalStarterPlan;
  if (typeof additional?.startsAt?.toMillis === "function"
    && additional.startsAt.toMillis() <= now
    && typeof additional.expiresAt?.toMillis === "function"
    && additional.expiresAt.toMillis() > now) current.push(additional);
  return current;
}

export function createPaystackBillingService({
  db,
  timestamp,
  secret,
  allowedOrigins,
  fetchImpl = fetch,
  now = Date.now,
  notifyPaidPayment,
  logger = console,
}) {
  function getSecret() {
    const value = typeof secret === "function" ? secret() : secret;
    if (typeof value !== "string" || !value.trim()) {
      const error = new Error("Paystack is not configured on the server yet.");
      error.code = "PAYSTACK_NOT_CONFIGURED";
      throw error;
    }
    return value.trim();
  }

  async function paystackRequest(path, body) {
    const response = await fetchImpl(`https://api.paystack.co${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${getSecret()}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(15_000),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error("Paystack returned an invalid response.");
    }
    if (!response.ok || !payload || typeof payload !== "object"
      || payload.status !== true || !payload.data || typeof payload.data !== "object") {
      const error = new Error("Paystack could not complete the request. Please retry shortly.");
      error.code = "PAYSTACK_UPSTREAM_ERROR";
      throw error;
    }
    return payload.data;
  }

  async function verifyTransaction(reference) {
    return paystackRequest(`/transaction/verify/${encodeURIComponent(reference)}`);
  }

  async function notifySuccessfulPayment(intent, reference) {
    if (!notifyPaidPayment) return;
    try {
      await notifyPaidPayment({ uid: intent.uid, reference, planId: intent.planId });
    } catch (error) {
      logger.error("Payment succeeded, but its SMS notification could not be sent.", {
        reference,
        error: error instanceof Error ? error.message : "Unknown SMS delivery error.",
      });
    }
  }

  async function grantVerifiedPayment(reference, expectedUid = null) {
    const intentRef = db.collection("billingTransactions").doc(reference);
    const intentSnapshot = await intentRef.get();
    if (!intentSnapshot.exists) {
      const error = new Error("Payment reference was not created for this account.");
      error.code = "PAYMENT_NOT_FOUND";
      throw error;
    }
    const intent = intentSnapshot.data();
    if (expectedUid && intent.uid !== expectedUid) {
      const error = new Error("This payment reference belongs to another account.");
      error.code = "PAYMENT_FORBIDDEN";
      throw error;
    }
    const subscriptionRef = db.collection("subscriptions").doc(intent.uid);
    if (intent.status === "paid") {
      const subscription = await subscriptionRef.get();
      await notifySuccessfulPayment(intent, reference);
      return { status: "paid", subscription: subscription.data() || null };
    }
    const plan = plans[intent.planId];
    if (intent.status !== "pending" || !plan || !referencePattern.test(reference)) {
      const error = new Error("This payment can no longer be verified.");
      error.code = "PAYMENT_NOT_PENDING";
      throw error;
    }

    const gateway = await verifyTransaction(reference);
    if (gateway.status !== "success" || gateway.reference !== reference
      || gateway.amount !== plan.amount || gateway.currency !== "GHS"
      || gateway.metadata?.firebaseUid !== intent.uid || gateway.metadata?.planId !== intent.planId
      || intent.amount !== plan.amount || intent.currency !== "GHS") {
      const error = new Error("Paystack has not confirmed the full payment for this plan.");
      error.code = "PAYMENT_NOT_CONFIRMED";
      throw error;
    }

    const result = await db.runTransaction(async (transaction) => {
      const currentIntentSnapshot = await transaction.get(intentRef);
      const currentIntent = currentIntentSnapshot.data();
      if (currentIntent?.status === "paid") {
        const currentSubscription = await transaction.get(subscriptionRef);
        return { status: "paid", subscription: currentSubscription.data() || null };
      }
      if (!currentIntent || currentIntent.status !== "pending" || currentIntent.uid !== intent.uid) {
        const error = new Error("This payment has already been processed.");
        error.code = "PAYMENT_NOT_PENDING";
        throw error;
      }
      const existingSubscriptionSnapshot = await transaction.get(subscriptionRef);
      const existingSubscription = existingSubscriptionSnapshot.data();
      const lockRef = db.collection("billingCheckoutLocks").doc(intent.uid);
      const lockSnapshot = await transaction.get(lockRef);
      const currentTime = now();
      const currentPlans = activePlans(existingSubscription, currentTime);
      const expiresAtMillis = activeExpiry(existingSubscription, currentTime);
      const queuedExpiry = typeof existingSubscription?.queuedPlan?.expiresAt?.toMillis === "function"
        ? existingSubscription.queuedPlan.expiresAt.toMillis()
        : 0;
      if (queuedExpiry > currentTime) {
        const error = new Error("A plan is already scheduled for this account.");
        error.code = "PLAN_ALREADY_QUEUED";
        throw error;
      }

      const nextPlan = {
        plan: plan.plan,
        starterAccess: plan.plan === "starter" ? plan.access : "all",
        paymentReference: reference,
      };
      const parallelStarter = plan.plan === "starter"
        && !currentPlans.some((currentPlan) => currentPlan.plan === "plus" || currentPlan.plan === "pro")
        && currentPlans.some((currentPlan) => currentPlan.plan === "starter")
        && !currentPlans.some((currentPlan) => currentPlan.plan === "starter" && currentPlan.starterAccess === plan.access)
        && !(queuedExpiry > currentTime);

      if (parallelStarter) {
        const startsAt = timestamp.fromMillis(currentTime);
        const expiresAt = timestamp.fromDate(addPlanDuration(new Date(currentTime), plan.duration));
        const additionalStarterPlan = {
          ...nextPlan,
          startedAt: startsAt,
          startsAt,
          expiresAt,
          status: "active",
        };
        if (typeof existingSubscription?.expiresAt?.toMillis === "function"
          && existingSubscription.expiresAt.toMillis() > currentTime) {
          transaction.update(subscriptionRef, {
            additionalStarterPlan,
            updatedAt: timestamp.fromMillis(currentTime),
          });
        } else {
          transaction.set(subscriptionRef, {
            uid: intent.uid,
            ...nextPlan,
            startedAt: startsAt,
            expiresAt,
            status: "active",
            ...(existingSubscription?.additionalStarterPlan
              ? { additionalStarterPlan: existingSubscription.additionalStarterPlan }
              : {}),
            updatedAt: timestamp.fromMillis(currentTime),
          });
        }
        transaction.update(intentRef, {
          status: "paid",
          gatewayTransactionId: typeof gateway.id === "number" ? gateway.id : null,
          verifiedAt: timestamp.fromMillis(currentTime),
        });
        if (lockSnapshot.data()?.reference === reference) transaction.delete(lockRef);
        return {
          status: "paid",
          subscription: { ...existingSubscription, additionalStarterPlan },
        };
      }

      if (expiresAtMillis > currentTime) {
        nextPlan.startsAt = timestamp.fromMillis(expiresAtMillis);
        nextPlan.expiresAt = timestamp.fromDate(addPlanDuration(new Date(expiresAtMillis), plan.duration));
        transaction.update(subscriptionRef, {
          queuedPlan: nextPlan,
          updatedAt: timestamp.fromMillis(currentTime),
        });
      } else {
        nextPlan.startedAt = timestamp.fromMillis(currentTime);
        nextPlan.expiresAt = timestamp.fromDate(addPlanDuration(new Date(currentTime), plan.duration));
        nextPlan.status = "active";
        transaction.set(subscriptionRef, {
          uid: intent.uid,
          ...nextPlan,
          updatedAt: timestamp.fromMillis(currentTime),
        });
      }
      transaction.update(intentRef, {
        status: "paid",
        gatewayTransactionId: typeof gateway.id === "number" ? gateway.id : null,
        verifiedAt: timestamp.fromMillis(currentTime),
      });
      if (lockSnapshot.data()?.reference === reference) transaction.delete(lockRef);
      return { status: "paid", subscription: { ...existingSubscription, ...nextPlan } };
    });
    await notifySuccessfulPayment(intent, reference);
    return result;
  }

  return {
    async startCheckout({ uid, email, planId, origin }) {
      if (!allowedOrigins.has(origin)) {
        const error = new Error("This website is not allowed to start checkout.");
        error.code = "ORIGIN_NOT_ALLOWED";
        throw error;
      }
      if (typeof email !== "string" || !email.includes("@")) {
        const error = new Error("Add a valid email address to your account before subscribing.");
        error.code = "INVALID_EMAIL";
        throw error;
      }
      const plan = plans[planId];
      if (!plan) {
        const error = new Error("Choose one of the available plans.");
        error.code = "INVALID_PLAN";
        throw error;
      }
      getSecret();
      const reference = `jus_${randomUUID().replace(/-/g, "")}`;
      const intentRef = db.collection("billingTransactions").doc(reference);
      const rateRef = db.collection("billingCheckoutLimits").doc(uid);
      const lockRef = db.collection("billingCheckoutLocks").doc(uid);
      const subscriptionRef = db.collection("subscriptions").doc(uid);
      const currentTime = now();
      await db.runTransaction(async (transaction) => {
        const [rateSnapshot, lockSnapshot, subscriptionSnapshot] = await Promise.all([
          transaction.get(rateRef),
          transaction.get(lockRef),
          transaction.get(subscriptionRef),
        ]);
        const lock = lockSnapshot.data();
        if (typeof lock?.expiresAt === "number" && lock.expiresAt > currentTime) {
          const error = new Error("A checkout is already in progress. Finish it or wait for it to expire.");
          error.code = "CHECKOUT_IN_PROGRESS";
          throw error;
        }
        const subscription = subscriptionSnapshot.data();
        if (typeof subscription?.queuedPlan?.expiresAt?.toMillis === "function"
          && subscription.queuedPlan.expiresAt.toMillis() > currentTime) {
          const error = new Error("A plan is already scheduled for this account.");
          error.code = "PLAN_ALREADY_QUEUED";
          throw error;
        }
        const rate = rateSnapshot.data();
        const windowStart = typeof rate?.windowStart === "number" ? rate.windowStart : currentTime;
        const count = windowStart > currentTime - 60 * 60 * 1000 ? Number(rate?.count) || 0 : 0;
        if (count >= 5) {
          const error = new Error("Too many checkout attempts. Wait a little and try again.");
          error.code = "CHECKOUT_RATE_LIMIT";
          throw error;
        }
        transaction.set(rateRef, {
          windowStart: count ? windowStart : currentTime,
          count: count + 1,
          updatedAt: timestamp.fromMillis(currentTime),
        });
        transaction.set(lockRef, { reference, expiresAt: currentTime + 30 * 60 * 1000 });
        transaction.create(intentRef, {
          uid,
          planId,
          amount: plan.amount,
          currency: "GHS",
          status: "pending",
          createdAt: timestamp.fromMillis(currentTime),
        });
      });

      let gateway;
      try {
        gateway = await paystackRequest("/transaction/initialize", {
          email,
          amount: plan.amount,
          currency: "GHS",
          reference,
          callback_url: `${origin}/payment/return`,
          metadata: { firebaseUid: uid, planId },
        });
        const checkoutUrl = gateway.authorization_url;
        let validCheckoutUrl = false;
        try {
          const parsedCheckoutUrl = new URL(checkoutUrl);
          validCheckoutUrl = parsedCheckoutUrl.protocol === "https:"
            && parsedCheckoutUrl.hostname === "checkout.paystack.com"
            && !parsedCheckoutUrl.username
            && !parsedCheckoutUrl.password;
        } catch {
          validCheckoutUrl = false;
        }
        if (!validCheckoutUrl) {
          throw new Error("Paystack returned an invalid checkout URL.");
        }
        await intentRef.update({ authorizationUrl: checkoutUrl, updatedAt: timestamp.now() });
        return { authorizationUrl: checkoutUrl, reference };
      } catch (error) {
        await intentRef.update({ status: "initialization_failed", updatedAt: timestamp.now() });
        await db.runTransaction(async (transaction) => {
          const lock = await transaction.get(lockRef);
          if (lock.data()?.reference === reference) transaction.delete(lockRef);
        });
        throw error;
      }
    },

    async verifyCheckout({ reference, uid }) {
      if (typeof reference !== "string" || !referencePattern.test(reference)) {
        const error = new Error("The Paystack reference is invalid.");
        error.code = "INVALID_REFERENCE";
        throw error;
      }
      return grantVerifiedPayment(reference, uid);
    },

    async handleWebhook(rawBody, signature) {
      const key = getSecret();
      if (!Buffer.isBuffer(rawBody) || !/^[a-f0-9]{128}$/i.test(signature || "")) return { status: 401 };
      const expected = createHmac("sha512", key).update(rawBody).digest();
      const supplied = Buffer.from(signature, "hex");
      if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return { status: 401 };
      let event;
      try {
        event = JSON.parse(rawBody.toString("utf8"));
      } catch {
        return { status: 400 };
      }
      if (event?.event !== "charge.success" || typeof event.data?.reference !== "string") {
        return { status: 200, message: "Event ignored." };
      }
      await grantVerifiedPayment(event.data.reference);
      return { status: 200, message: "Payment verified." };
    },
  };
}
