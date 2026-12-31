function normalizeGhanaNumber(phoneNumber) {
  const digits = phoneNumber.replace(/\D/g, "");
  if (/^233\d{9}$/.test(digits)) return digits;
  if (/^0\d{9}$/.test(digits)) return `233${digits.slice(1)}`;
  return null;
}

function formatExperience(value) {
  if (value === "apology") return "Apology";
  if (value === "birthday") return "Birthday";
  if (value === "closure") return "Breakup";
  if (value === "page") return "Personal page";
  return "Proposal";
}

function relationshipRole(proposal) {
  const context = `${proposal.relationshipType || ""} ${proposal.proposalQuestion || ""} ${proposal.yesButtonText || ""}`.toLowerCase();
  if (/\bwife\b/.test(context)) return { role: "wife", pronoun: "She" };
  if (/\bhusband\b/.test(context)) return { role: "husband", pronoun: "He" };
  if (/\bgirlfriend\b/.test(context)) return { role: "girlfriend", pronoun: "She" };
  if (/\bboyfriend\b/.test(context)) return { role: "boyfriend", pronoun: "He" };
  return { role: "partner", pronoun: "They" };
}

export function createSmsService({
  db,
  apiKey,
  senderId,
  fetchImpl = fetch,
  logger = console,
  now = Date.now,
}) {
  async function sendSms(phoneNumber, message) {
    if (!apiKey?.trim() || !senderId?.trim()) {
      const error = new Error("mNotify is not configured on the API server.");
      error.code = "MNOTIFY_NOT_CONFIGURED";
      throw error;
    }
    let response;
    try {
      response = await fetchImpl(`https://api.mnotify.com/api/sms/quick?key=${encodeURIComponent(apiKey.trim())}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipient: [phoneNumber],
          sender: senderId.trim(),
          message,
          is_schedule: false,
          schedule_date: "",
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error("Could not reach the mNotify SMS service.");
    }
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error("mNotify returned an unreadable SMS response.");
    }
    if (!response.ok || payload?.status !== "success") {
      throw new Error(`mNotify did not accept the SMS request (HTTP ${response.status}).`);
    }
  }

  async function sendOnce(eventId, type, uid, message) {
    const profileSnapshot = await db.collection("users").doc(uid).get();
    const profile = profileSnapshot.data();
    const storedNumber = typeof profile?.phoneNumber === "string" ? profile.phoneNumber.trim() : "";
    if (!storedNumber) return { sent: false, reason: "missing-phone" };
    const phoneNumber = normalizeGhanaNumber(storedNumber);
    if (!phoneNumber) return { sent: false, reason: "unsupported-phone" };

    const notificationRef = db.collection("smsNotifications").doc(eventId);
    const claimed = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(notificationRef);
      if (snapshot.exists && snapshot.data()?.status === "sent") return false;
      if (snapshot.exists && now() - Number(snapshot.data()?.startedAt || 0) < 2 * 60 * 1000) return false;
      transaction.set(notificationRef, {
        uid,
        type,
        status: "sending",
        startedAt: now(),
      });
      return true;
    });
    if (!claimed) return { sent: false, reason: "already-sent-or-in-progress" };

    try {
      await sendSms(phoneNumber, message);
      await notificationRef.update({
        status: "sent",
        sentAt: now(),
      });
      return { sent: true };
    } catch (error) {
      await notificationRef.delete();
      logger.error("mNotify SMS delivery failed.", {
        eventId,
        type,
        error: error instanceof Error ? error.message : "Unknown SMS delivery error.",
      });
      throw error;
    }
  }

  async function ownerAndProposal(proposalId) {
    const proposalSnapshot = await db.collection("proposals").doc(proposalId).get();
    const proposal = proposalSnapshot.data();
    if (!proposal || typeof proposal.ownerId !== "string") {
      const error = new Error("The experience owner could not be found.");
      error.code = "EXPERIENCE_NOT_FOUND";
      throw error;
    }
    const nameSnapshot = await db.collection("users").doc(proposal.ownerId).get();
    const displayName = nameSnapshot.data()?.displayName;
    return {
      proposal,
      ownerId: proposal.ownerId,
      ownerName: typeof displayName === "string" && displayName.trim() ? displayName.trim() : "there",
    };
  }

  async function validatePublicEvent({ slug, visitorId, eventType }) {
    if (typeof slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+){0,7}$/.test(slug)
      || typeof visitorId !== "string" || !/^[a-f0-9]{40}$/.test(visitorId)) {
      const error = new Error("The experience event details are invalid.");
      error.code = "INVALID_EVENT";
      throw error;
    }
    const publicSnapshot = await db.collection("publicProposals").doc(slug).get();
    const publicProposal = publicSnapshot.data();
    if (!publicProposal || publicProposal.status !== "published" || typeof publicProposal.id !== "string") {
      const error = new Error("This experience is no longer available.");
      error.code = "EXPERIENCE_NOT_FOUND";
      throw error;
    }
    const proposalId = publicProposal.id;
    const expectedId = `${proposalId}_${visitorId}`;
    if (eventType === "visit") {
      const visitorSnapshot = await db.collection("proposalVisitors").doc(expectedId).get();
      const visitor = visitorSnapshot.data();
      if (!visitor || visitor.proposalId !== proposalId || visitor.slug !== slug) {
        const error = new Error("The visit could not be confirmed.");
        error.code = "EVENT_NOT_CONFIRMED";
        throw error;
      }
    } else {
      const responseSnapshot = await db.collection("proposalResponses").doc(expectedId).get();
      const recordedResponse = responseSnapshot.data();
      if (!recordedResponse || recordedResponse.proposalId !== proposalId
        || recordedResponse.slug !== slug || recordedResponse.visitorId !== visitorId
        || recordedResponse.responseType !== "yes") {
        const error = new Error("The proposal response could not be confirmed.");
        error.code = "EVENT_NOT_CONFIRMED";
        throw error;
      }
    }
    return { proposalId, publicProposal };
  }

  return {
    async sendWelcome(uid) {
      const profile = await db.collection("users").doc(uid).get();
      const name = profile.data()?.displayName;
      return sendOnce(
        `welcome_${uid}`,
        "welcome",
        uid,
        `Welcome to JustUs, ${typeof name === "string" && name.trim() ? name.trim() : "there"}! Your account is ready.`,
      );
    },

    async sendPayment(uid, reference, planId) {
      const [intentSnapshot, subscriptionSnapshot] = await Promise.all([
        db.collection("billingTransactions").doc(reference).get(),
        db.collection("subscriptions").doc(uid).get(),
      ]);
      const intent = intentSnapshot.data();
      if (!intent || intent.uid !== uid || intent.status !== "paid" || intent.planId !== planId) {
        const error = new Error("The successful payment could not be confirmed.");
        error.code = "PAYMENT_NOT_CONFIRMED";
        throw error;
      }
      const subscription = subscriptionSnapshot.data();
      const matchingPlan = [
        subscription,
        subscription?.additionalStarterPlan,
        subscription?.queuedPlan,
      ].find((candidate) => candidate?.paymentReference === reference);
      if (!matchingPlan) throw new Error("The paid plan details are not available.");

      const planNames = {
        "starter-experiences": "Starter · The Experiences",
        "starter-rizz-room": "Starter · The Rizz Room",
        plus: "Plus",
        pro: "Pro",
      };
      const planName = planNames[planId];
      const startedAt = matchingPlan.startedAt || matchingPlan.startsAt;
      if (!planName || typeof startedAt?.toDate !== "function"
        || typeof matchingPlan.expiresAt?.toDate !== "function") {
        throw new Error("The paid plan dates are incomplete.");
      }
      const formatDate = (date) => new Intl.DateTimeFormat("en-GH", {
        dateStyle: "medium",
        timeZone: "Africa/Accra",
      }).format(date);
      const message = `Payment successful! Plan: ${planName}. Subscribed: ${formatDate(startedAt.toDate())}. Access Due: ${formatDate(matchingPlan.expiresAt.toDate())}.`;
      return sendOnce(`payment_${reference}`, "payment", uid, message);
    },

    async sendVisit({ slug, visitorId }) {
      const { proposalId, publicProposal } = await validatePublicEvent({ slug, visitorId, eventType: "visit" });
      const { proposal, ownerId, ownerName } = await ownerAndProposal(proposalId);
      const recipientName = typeof proposal.recipientName === "string" && proposal.recipientName.trim()
        ? proposal.recipientName.trim()
        : "Someone";
      const type = proposal.experienceType === "closure"
        ? "Breakup"
        : formatExperience(proposal.experienceType);
      return sendOnce(
        `visit_${proposalId}_${publicProposal.publishedAt || slug}`,
        "visit",
        ownerId,
        `Hi ${ownerName}, ${recipientName} just opened and visited your ${type}. We will keep you updated.`,
      );
    },

    async sendYesResponse({ slug, visitorId }) {
      const { proposalId, publicProposal } = await validatePublicEvent({ slug, visitorId, eventType: "response" });
      if ((publicProposal.experienceType || "romance") !== "romance") {
        return { sent: false, reason: "not-a-proposal" };
      }
      const { proposal, ownerId, ownerName } = await ownerAndProposal(proposalId);
      const recipientName = typeof proposal.recipientName === "string" && proposal.recipientName.trim()
        ? proposal.recipientName.trim()
        : "Your recipient";
      const { role, pronoun } = relationshipRole(proposal);
      return sendOnce(
        `yes_${proposalId}_${publicProposal.publishedAt || slug}`,
        "yes-response",
        ownerId,
        `YESSSSS! ${pronoun} said Yesss to your Proposal! ${recipientName} is currently and officially your ${role}. Congrats, ${ownerName}!!!`,
      );
    },
  };
}
