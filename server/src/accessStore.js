import { randomUUID } from "node:crypto";

function effectivePlan(subscription, now = Date.now()) {
  if (typeof subscription?.expiresAt?.toMillis === "function" && subscription.expiresAt.toMillis() > now) {
    return subscription;
  }
  const queuedPlan = subscription?.queuedPlan;
  if (typeof queuedPlan?.startsAt?.toMillis === "function"
    && queuedPlan.startsAt.toMillis() <= now
    && typeof queuedPlan.expiresAt?.toMillis === "function"
    && queuedPlan.expiresAt.toMillis() > now) {
    return queuedPlan;
  }
  return null;
}

function hasRizzRoomAccess(subscription, now) {
  const plan = effectivePlan(subscription, now);
  return !!plan && (
    plan.plan === "plus"
    || plan.plan === "pro"
    || plan.plan === "starter" && plan.starterAccess === "rizz-room"
  );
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
      const plan = effectivePlan(subscription);
      const entitled = hasRizzRoomAccess(subscription);
      const isActive = !!plan;
      return {
        allowed: entitled || (!isActive && !freeUseSnapshot.exists),
        reason: !entitled && isActive
          ? "plan-excludes-rizz-room"
          : !entitled && freeUseSnapshot.exists ? "free-use-exhausted" : "",
        plan: plan?.plan ?? null,
        expiresAt: plan?.expiresAt.toDate().toISOString() ?? null,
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
        if (effectivePlan(subscription)) {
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
