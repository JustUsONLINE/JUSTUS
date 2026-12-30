export function createFirestoreUsageStore(db, FieldValue) {
  const usageRef = (uid) => db.collection("aiUsage").doc(uid);
  const utcDateKey = () => new Date().toISOString().slice(0, 10);
  const resetAt = () => {
    const tomorrow = new Date();
    tomorrow.setUTCHours(24, 0, 0, 0);
    return tomorrow.toISOString();
  };

  return {
    async get(uid, limit) {
      const snapshot = await usageRef(uid).get();
      const data = snapshot.data();
      const used = data?.date === utcDateKey() ? Number(data.followUpCount) || 0 : 0;
      return { used, limit, remaining: Math.max(0, limit - used), resetAt: resetAt() };
    },
    async reserve(uid, limit) {
      return db.runTransaction(async (transaction) => {
        const ref = usageRef(uid);
        const snapshot = await transaction.get(ref);
        const data = snapshot.data();
        const date = utcDateKey();
        const used = data?.date === date ? Number(data.followUpCount) || 0 : 0;
        if (used >= limit) return { allowed: false, usage: { used, limit, remaining: 0, resetAt: resetAt() } };
        const nextUsed = used + 1;
        transaction.set(ref, { ...(data?.date === date ? data : {}), date, followUpCount: nextUsed, updatedAt: FieldValue.serverTimestamp() });
        return { allowed: true, usage: { used: nextUsed, limit, remaining: limit - nextUsed, resetAt: resetAt() } };
      });
    },
    async refund(uid) {
      await db.runTransaction(async (transaction) => {
        const ref = usageRef(uid);
        const snapshot = await transaction.get(ref);
        const data = snapshot.data();
        if (data?.date !== utcDateKey() || !Number.isInteger(data.followUpCount) || data.followUpCount <= 0) return;
        transaction.set(ref, {
          ...data,
          date: data.date,
          followUpCount: data.followUpCount - 1,
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
    },
  };
}
