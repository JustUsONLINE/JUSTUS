import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, Check, Crown, Heart, Layers3, LoaderCircle, Quote } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { User } from "firebase/auth";
import { fetchSubscription, startPaystackCheckout, verifyPaystackPayment, type BillingPlanId, type SubscriptionRecord } from "./services";
import "./Plans.css";

const plans: {
  id: BillingPlanId;
  name: string;
  price: string;
  duration: string;
  description: string;
  features: string[];
  icon: typeof Heart;
  featured?: boolean;
}[] = [
  {
    id: "starter-experiences",
    name: "Starter · The Experiences",
    price: "GH₵30",
    duration: "1 month",
    description: "Choose the Experiences side of Starter.",
    features: ["Romance, apology, birthday, breakup and personal pages", "Create and publish during your access period"],
    icon: Heart,
  },
  {
    id: "starter-rizz-room",
    name: "Starter · The Rizz Room",
    price: "GH₵30",
    duration: "1 month",
    description: "Choose the Rizz Room side of Starter.",
    features: ["Unlimited curated pickup-line generations · 3 lines per batch", "Up to 5 follow-up replies per day"],
    icon: Quote,
  },
  {
    id: "plus",
    name: "Plus",
    price: "GH₵50",
    duration: "1 month",
    description: "The complete JustUs experience.",
    features: ["Everything in The Experiences", "Everything in The Rizz Room", "Unlimited curated pickup-line generations · 3 lines per batch", "Up to 5 follow-up replies per day"],
    icon: Layers3,
    featured: true,
  },
  {
    id: "pro",
    name: "Pro",
    price: "GH₵500",
    duration: "1 year",
    description: "Full access for the year.",
    features: ["Everything in Plus", "Full platform access for 12 months", "Unlimited curated pickup-line generations · 3 lines per batch", "Up to 5 follow-up replies per day"],
    icon: Crown,
  },
];

type DisplayPlan = {
  plan: SubscriptionRecord["plan"];
  starterAccess: SubscriptionRecord["starterAccess"];
  expiresAt: SubscriptionRecord["expiresAt"];
};

function currentPlans(subscription: SubscriptionRecord | null): DisplayPlan[] {
  if (!subscription) return [];
  const now = Date.now();
  const plans: DisplayPlan[] = [];
  if (subscription.expiresAt.toMillis() > now) plans.push(subscription);
  const additionalStarterPlan = subscription.additionalStarterPlan;
  if (additionalStarterPlan
    && additionalStarterPlan.startsAt.toMillis() <= now
    && additionalStarterPlan.expiresAt.toMillis() > now) plans.push(additionalStarterPlan);
  if (plans.length) return plans;
  const queuedPlan = subscription.queuedPlan;
  return queuedPlan && queuedPlan.startsAt.toMillis() <= now && queuedPlan.expiresAt.toMillis() > now
    ? [queuedPlan]
    : [];
}

function activeSubscription(subscription: SubscriptionRecord | null) {
  return currentPlans(subscription).length > 0;
}

function planDescription(subscription: SubscriptionRecord) {
  const plans = currentPlans(subscription);
  if (!plans.length) plans.push(subscription);
  return plans.map((plan) => {
    if (plan.plan === "plus" || plan.plan === "pro") return plan.plan === "plus" ? "Plus · Everything" : "Pro · Everything";
    return plan.starterAccess === "experiences" ? "Starter · The Experiences" : "Starter · The Rizz Room";
  }).join(" + ");
}

export function PricingPage({ user }: { user: User | null }) {
  const navigate = useNavigate();
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [busyPlan, setBusyPlan] = useState<BillingPlanId | null>(null);
  const [error, setError] = useState("");
  const planAlreadyQueued = !!subscription?.queuedPlan && subscription.queuedPlan.expiresAt.toMillis() > Date.now();
  const canAddStarter = (planId: BillingPlanId) => {
    if (planId !== "starter-experiences" && planId !== "starter-rizz-room") return false;
    const active = currentPlans(subscription);
    const access = planId === "starter-experiences" ? "experiences" : "rizz-room";
    return active.length > 0
      && active.every((plan) => plan.plan === "starter")
      && !active.some((plan) => plan.starterAccess === access)
      && !planAlreadyQueued;
  };

  useEffect(() => {
    let active = true;
    if (!user) return () => { active = false; };
    fetchSubscription(user.uid)
      .then((value) => { if (active) setSubscription(value); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load your current plan."); });
    return () => { active = false; };
  }, [user?.uid]);

  const checkout = async (planId: BillingPlanId) => {
    if (!user) {
      navigate("/login", { state: { returnTo: "/plans" } });
      return;
    }
    setBusyPlan(planId);
    setError("");
    try {
      const result = await startPaystackCheckout(planId);
      window.location.assign(result.authorizationUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start secure checkout. Please try again.");
      setBusyPlan(null);
    }
  };

  return <main className="plans-page">
    <header className="plans-heading">
      <Link to={user ? "/dashboard" : "/"} className="plans-back">← {user ? "Back to your studio" : "JustUs home"}</Link>
      <h1>Choose your access.</h1>
      <p>You can hold both Starter plans at the same time. Plus and Pro each unlock both sides and cannot run alongside another plan; a plan bought during active access starts after all current plans expire. Every plan is a one-time payment with no automatic renewals.</p>
    </header>
    {subscription && <aside className={`plans-current${activeSubscription(subscription) ? "" : " expired"}`}>
      <CalendarDays size={19} />
      <span>{activeSubscription(subscription)
        ? <>Current plans: {currentPlans(subscription).map((plan, index) => <span key={`${plan.plan}-${plan.starterAccess}-${index}`}>{index ? " + " : ""}{plan.plan === "starter" ? `Starter · The ${plan.starterAccess === "experiences" ? "Experiences" : "Rizz Room"}` : `${plan.plan === "plus" ? "Plus" : "Pro"} · Everything`} · due {plan.expiresAt.toDate().toLocaleDateString()}</span>)}</>
        : `Your previous plan (${planDescription(subscription)}) expired ${subscription.expiresAt.toDate().toLocaleDateString()}`}</span>
      {activeSubscription(subscription) && <Link to="/settings">Account details</Link>}
    </aside>}
    {planAlreadyQueued && subscription?.queuedPlan && <aside className="plans-current">
      <CalendarDays size={19} />
      <span>Scheduled next: {subscription.queuedPlan.plan === "starter"
        ? `Starter · The ${subscription.queuedPlan.starterAccess === "experiences" ? "Experiences" : "Rizz Room"}`
        : `${subscription.queuedPlan.plan === "plus" ? "Plus" : "Pro"} · Everything`} · starts {subscription.queuedPlan.startsAt.toDate().toLocaleDateString()} · due {subscription.queuedPlan.expiresAt.toDate().toLocaleDateString()}</span>
      <Link to="/settings">Account details</Link>
    </aside>}
    {error && <p className="plans-error" role="alert">{error}</p>}
    <section className="plans-grid" aria-label="Subscription plans">
      {plans.map((plan) => {
        const Icon = plan.icon;
        return <article key={plan.id} className={`plan-card${plan.featured ? " featured" : ""}`}>
          {plan.featured && <span className="plan-badge">MOST POPULAR</span>}
          <span className="plan-icon"><Icon size={20} /></span>
          <h2>{plan.name}</h2>
          <p className="plan-description">{plan.description}</p>
          <p className="plan-price"><strong>{plan.price}</strong><span> / {plan.duration}</span></p>
          <ul>{plan.features.map((feature) => <li key={feature}><Check size={15} />{feature}</li>)}</ul>
          <button type="button" className="plan-choose" disabled={busyPlan !== null || planAlreadyQueued} onClick={() => void checkout(plan.id)}>
            {busyPlan === plan.id ? <><LoaderCircle size={16} className="plans-spin" /> Processing…</> : planAlreadyQueued ? <>Plan scheduled <CalendarDays size={16} /></> : <>{canAddStarter(plan.id) ? "Add Starter" : activeSubscription(subscription) ? "Queue" : "Choose"} {plan.name.split(" · ")[0]} <ArrowRight size={16} /></>}
          </button>
        </article>;
      })}
    </section>
    <p className="plans-payment-note">Secure checkout powered by Paystack · Ghana cedis · No automatic renewals</p>
    <p className="plans-free-note">{user ? "Your free access includes one use of each experience category and one Rizz Room generation." : "New accounts start with one free use of each experience category and one Rizz Room generation."} Existing published links remain viewable after a plan expires.</p>
  </main>;
}

export function PaymentReturnPage({ user }: { user: User | null }) {
  const [searchParams] = useSearchParams();
  const reference = searchParams.get("reference") || searchParams.get("trxref") || "";
  const [state, setState] = useState<"checking" | "paid" | "error">(reference ? "checking" : "error");
  const [message, setMessage] = useState(reference ? "Confirming your payment securely with Paystack…" : "No Paystack payment reference was found.");

  useEffect(() => {
    let active = true;
    if (!reference || !user) {
      if (!user && reference) {
        setState("error");
        setMessage("Sign in to the account you used at checkout to confirm your payment.");
      }
      return () => { active = false; };
    }
    verifyPaystackPayment(reference).then(() => {
      if (active) {
        setState("paid");
        setMessage("Payment confirmed. Your plan is now active.");
      }
    }).catch((reason: unknown) => {
      if (active) {
        setState("error");
        setMessage(reason instanceof Error ? reason.message : "We couldn’t confirm this payment yet. You can retry from your account.");
      }
    });
    return () => { active = false; };
  }, [reference, user?.uid]);

  return <main className="payment-return-page">
    <section className={`payment-return-card${state === "paid" ? " is-paid" : ""}`}>
      {state === "checking" ? <LoaderCircle size={28} className="plans-spin" /> : state === "paid" ? <Check size={28} /> : <CalendarDays size={28} />}
      <h1>{state === "paid" ? "You’re all set." : state === "checking" ? "Confirming your plan" : "Payment not confirmed"}</h1>
      <p role={state === "error" ? "alert" : "status"}>{message}</p>
      {state === "paid" ? <Link className="plan-choose" to="/settings">View your subscription <ArrowRight size={16} /></Link> : <Link className="plan-choose" to={user ? "/plans" : "/login"}> {user ? "View plans" : "Sign in"} <ArrowRight size={16} /></Link>}
      {state === "error" && reference && user && <button className="payment-retry" onClick={() => {
        setState("checking");
        setMessage("Confirming your payment securely with Paystack…");
        verifyPaystackPayment(reference).then(() => {
          setState("paid");
          setMessage("Payment confirmed. Your plan is now active.");
        }).catch((reason: unknown) => {
          setState("error");
          setMessage(reason instanceof Error ? reason.message : "We couldn’t confirm this payment yet.");
        });
      }}>Retry verification</button>}
    </section>
  </main>;
}
