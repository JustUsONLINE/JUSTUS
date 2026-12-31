import { randomUUID } from "node:crypto";

function activePlans(subscription, now = Date.now()) {
  const plans = [];
  if (typeof subscription?.expiresAt?.toMillis === "function" && subscription.expiresAt.toMillis() > now) {
    plans.push(subscription);
  }
  for (const candidate of [subscription?.additionalStarterPlan, subscription?.queuedPlan]) {
    if (typeof candidate?.startsAt?.toMillis === "function"
      && candidate.startsAt.toMillis() <= now
      && typeof candidate.expiresAt?.toMillis === "function"
      && candidate.expiresAt.toMillis() > now) {
      plans.push(candidate);
    }
  }
  return plans;
}

function hasRizzRoomAccess(subscription, now) {
  return activePlans(subscription, now).some((plan) => (
    plan.plan === "plus"
    || plan.plan === "pro"
    || plan.plan === "starter" && plan.starterAccess === "rizz-room"
  ));
}

export function createFirestoreAccessStore(db, FieldValue) {
  const subscriptionRef = (uid) => db.collection("subscriptions").doc(uid);
  const freeUseRef = (uid) => db.collection("featureUsage").doc(uid).collection("products").doc("rizz-room");

  return {
    async get(uid) {
      const [subscriptionSnapshot, freeUseSnapshot] = await Promise.all([
        subscriptionRef(uid).get(),
        freeUseRef(uid).get(),
      ]);
      const subscription = subscriptionSnapshot.data();
      const plans = activePlans(subscription);
      const rizzRoomPlan = plans.find((candidate) => candidate.plan === "plus"
        || candidate.plan === "pro"
        || candidate.plan === "starter" && candidate.starterAccess === "rizz-room");
      const entitled = hasRizzRoomAccess(subscription);
      const isActive = plans.length > 0;
      return {
        allowed: entitled || (!isActive && !freeUseSnapshot.exists),
        reason: !entitled && isActive
          ? "plan-excludes-rizz-room"
          : !entitled && freeUseSnapshot.exists ? "free-use-exhausted" : "",
        plan: rizzRoomPlan?.plan ?? plans[0]?.plan ?? null,
        expiresAt: rizzRoomPlan?.expiresAt.toDate().toISOString() ?? plans[0]?.expiresAt.toDate().toISOString() ?? null,
        freeUseAvailable: !isActive && !freeUseSnapshot.exists,
      };
    },
    async reserve(uid) {
      return db.runTransaction(async (transaction) => {
        const entitlementRef = subscriptionRef(uid);
        const useRef = freeUseRef(uid);
        const [subscriptionSnapshot, useSnapshot] = await Promise.all([
          transaction.get(entitlementRef),
          transaction.get(useRef),
        ]);
        const subscription = subscriptionSnapshot.data();
        if (hasRizzRoomAccess(subscription)) {
          return { allowed: true, paid: true, reservationId: null };
        }
        if (activePlans(subscription).length) {
          return { allowed: false, reason: "plan-excludes-rizz-room" };
        }
        if (useSnapshot.exists) {
          return { allowed: false, reason: "free-use-exhausted" };
        }
        const reservationId = randomUUID();
        transaction.create(useRef, {
          status: "reserved",
          reservationId,
          reservedAt: FieldValue.serverTimestamp(),
        });
        return { allowed: true, paid: false, reservationId };
      });
    },
    async commit(uid, reservation) {
      if (reservation.paid) return;
      await db.runTransaction(async (transaction) => {
        const ref = freeUseRef(uid);
        const snapshot = await transaction.get(ref);
        const data = snapshot.data();
        if (data?.status !== "reserved" || data.reservationId !== reservation.reservationId) {
          throw new Error("The Rizz Room free-use reservation is no longer valid.");
        }
        transaction.update(ref, {
          status: "used",
          usedAt: FieldValue.serverTimestamp(),
          reservationId: FieldValue.delete(),
        });
      });
    },
    async refund(uid, reservation) {
      if (!reservation || reservation.paid) return;
      await db.runTransaction(async (transaction) => {
        const ref = freeUseRef(uid);
        const snapshot = await transaction.get(ref);
        const data = snapshot.data();
        if (data?.status === "reserved" && data.reservationId === reservation.reservationId) {
          transaction.delete(ref);
        }
      });
    },
  };
}
