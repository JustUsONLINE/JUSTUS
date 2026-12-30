import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Heart, LoaderCircle, MessageCircle, Quote, RefreshCw, Send } from "lucide-react";
import { Link } from "react-router-dom";
import { generatePickupFollowUp, generatePickupLines, getPickupUsage, PickupLineApiError, type PickupAccess, type PickupLineStyle, type PickupUsage } from "./pickupLineApi";
import "./PickupLines.css";

const styles: { id: PickupLineStyle; name: string }[] = [
  { id: "romantic", name: "Romantic" },
  { id: "funny", name: "Funny" },
  { id: "smooth", name: "Smooth" },
  { id: "flirty", name: "Dirty & Flirty" },
  { id: "ghanaian-pidgin", name: "Ghanaian Pidgin" },
];

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
type PickupSession = {
  style: PickupLineStyle;
  context: string;
  sentLine: string;
  recipientReply: string;
  lines: string[];
  followUpLine: string;
  expiresAt: number;
};

function isPickupStyle(value: unknown): value is PickupLineStyle {
  return styles.some((item) => item.id === value);
}

function readPickupSession(userId: string): PickupSession | null {
  const stored = localStorage.getItem(`justus:rizz-room-session:${userId}`);
  if (!stored) return null;
  const value = JSON.parse(stored) as Partial<PickupSession>;
  if (typeof value.expiresAt !== "number" || value.expiresAt <= Date.now()) {
    localStorage.removeItem(`justus:rizz-room-session:${userId}`);
    return null;
  }
  return {
    style: isPickupStyle(value.style) ? value.style : "romantic",
    context: typeof value.context === "string" ? value.context.slice(0, 120) : "",
    sentLine: typeof value.sentLine === "string" ? value.sentLine.slice(0, 300) : "",
    recipientReply: typeof value.recipientReply === "string" ? value.recipientReply.slice(0, 500) : "",
    lines: Array.isArray(value.lines)
      ? value.lines.filter((line): line is string => typeof line === "string").slice(0, 5)
      : [],
    followUpLine: typeof value.followUpLine === "string" ? value.followUpLine.slice(0, 300) : "",
    expiresAt: value.expiresAt,
  };
}

export default function PickupLines({ userId }: { userId: string }) {
  const [style, setStyle] = useState<PickupLineStyle>("romantic");
  const [context, setContext] = useState("");
  const [sentLine, setSentLine] = useState("");
  const [recipientReply, setRecipientReply] = useState("");
  const [lines, setLines] = useState<string[]>([]);
  const [followUpLine, setFollowUpLine] = useState("");
  const [usage, setUsage] = useState<PickupUsage | null>(null);
  const [access, setAccess] = useState<PickupAccess | null>(null);
  const [subscriptionRequired, setSubscriptionRequired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedLine, setCopiedLine] = useState<number | "all" | "follow-up" | null>(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);
  const [sessionRestored, setSessionRestored] = useState(false);

  const touchSession = () => setSessionExpiresAt(Date.now() + SESSION_TTL_MS);

  useEffect(() => {
    try {
      const savedSession = readPickupSession(userId);
      if (savedSession) {
        setStyle(savedSession.style);
        setContext(savedSession.context);
        setSentLine(savedSession.sentLine);
        setRecipientReply(savedSession.recipientReply);
        setLines(savedSession.lines);
        setFollowUpLine(savedSession.followUpLine);
        setSessionExpiresAt(savedSession.expiresAt);
      }
    } catch {
      setError("This browser couldn’t restore your saved Rizz Room activity.");
    } finally {
      setSessionRestored(true);
    }
  }, [userId]);

  useEffect(() => {
    if (!sessionRestored || sessionExpiresAt === null) return;
    try {
      const session: PickupSession = {
        style,
        context,
        sentLine,
        recipientReply,
        lines,
        followUpLine,
        expiresAt: sessionExpiresAt,
      };
      localStorage.setItem(`justus:rizz-room-session:${userId}`, JSON.stringify(session));
    } catch {
      setError("Your Rizz Room activity couldn’t be saved in this browser.");
    }
  }, [context, followUpLine, lines, recipientReply, sessionExpiresAt, sessionRestored, sentLine, style, userId]);

  useEffect(() => {
    if (sessionExpiresAt === null) return;
    const remaining = sessionExpiresAt - Date.now();
    if (remaining <= 0) {
      setStyle("romantic");
      setContext("");
      setSentLine("");
      setRecipientReply("");
      setLines([]);
      setFollowUpLine("");
      setSessionExpiresAt(null);
      setCopiedLine(null);
      setError("");
      try {
        localStorage.removeItem(`justus:rizz-room-session:${userId}`);
      } catch {
        setError("Expired Rizz Room activity couldn’t be cleared from this browser.");
      }
      return;
    }
    const timeout = window.setTimeout(() => setSessionExpiresAt(Date.now()), remaining);
    return () => window.clearTimeout(timeout);
  }, [sessionExpiresAt, userId]);

  useEffect(() => {
    let active = true;
    getPickupUsage().then(({ usage: currentUsage, access: currentAccess }) => {
      if (active) {
        setUsage(currentUsage);
        setAccess(currentAccess);
      }
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not check your daily generations.");
    });
    return () => { active = false; };
  }, []);

  const generate = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (loading || followUpLoading || usage?.remaining === 0) return;
    setLoading(true);
    touchSession();
    setError("");
    setSubscriptionRequired(false);
    setCopiedLine(null);
    try {
      const result = await generatePickupLines(style, context.trim());
      setLines(result.lines);
      setSentLine("");
      setRecipientReply("");
      setFollowUpLine("");
      touchSession();
      setUsage(result.usage);
      if (access?.freeUseAvailable) setAccess({ ...access, allowed: false, freeUseAvailable: false, reason: "free-use-exhausted" });
    } catch (reason) {
      if (reason instanceof PickupLineApiError && reason.usage) setUsage(reason.usage);
      if (reason instanceof PickupLineApiError && reason.status === 403) setSubscriptionRequired(true);
      setError(reason instanceof Error ? reason.message : "Could not generate pickup lines. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const generateFollowUp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || followUpLoading || usage?.remaining === 0 || !recipientReply.trim()) return;
    setFollowUpLoading(true);
    touchSession();
    setError("");
    setSubscriptionRequired(false);
    setCopiedLine(null);
    setFollowUpLine("");
    try {
      const result = await generatePickupFollowUp(style, recipientReply.trim(), sentLine.trim());
      setFollowUpLine(result.line);
      touchSession();
      setUsage(result.usage);
      if (access?.freeUseAvailable) setAccess({ ...access, allowed: false, freeUseAvailable: false, reason: "free-use-exhausted" });
    } catch (reason) {
      if (reason instanceof PickupLineApiError && reason.usage) setUsage(reason.usage);
      if (reason instanceof PickupLineApiError && reason.status === 403) setSubscriptionRequired(true);
      setError(reason instanceof Error ? reason.message : "Could not generate a follow-up. Please try again.");
    } finally {
      setFollowUpLoading(false);
    }
  };

  const copyLine = async (line: string, index: number | "all" | "follow-up") => {
    try {
      await navigator.clipboard.writeText(line);
      setCopiedLine(index);
      touchSession();
      window.setTimeout(() => setCopiedLine((current) => current === index ? null : current), 1800);
    } catch {
      setError("Clipboard access was blocked. Select and copy the line instead.");
    }
  };

  return <main className="pickup-page">
    <div className="pickup-orb pickup-orb-one" aria-hidden="true" />
    <div className="pickup-orb pickup-orb-two" aria-hidden="true" />
    <div className="pickup-content">
      <header className="pickup-heading">
        <h1>THE RIZZ ROOM</h1>
        <p className="pickup-subtitle">A little charm, made personal. Pick a style for three original lines from our curated library.</p>
      </header>

      <form className="pickup-controls" onSubmit={(event) => void generate(event)}>
        <fieldset className="pickup-style-field">
          <legend>Choose your style</legend>
          <div className="pickup-style-grid">
            {styles.map((item) => <button
              key={item.id}
              type="button"
              className={`pickup-style-option${style === item.id ? " selected" : ""}`}
              aria-pressed={style === item.id}
              onClick={() => { setStyle(item.id); touchSession(); }}
            ><span>{item.name}</span></button>)}
          </div>
        </fieldset>
        <label className="pickup-context-label" htmlFor="pickup-context">A little context <span>Optional</span></label>
        <textarea
          id="pickup-context"
          className="pickup-context"
          value={context}
          onChange={(event) => { setContext(event.target.value.slice(0, 120)); touchSession(); }}
          maxLength={120}
          placeholder="A shared interest, an occasion, or something they love…"
          rows={2}
        />
        <div className="pickup-form-footer">
          <p>{context.length}/120 · No names needed</p>
          <button className="pickup-generate" type="submit" disabled={loading || followUpLoading || usage?.remaining === 0 || access?.allowed === false}>
            {loading ? <><LoaderCircle size={17} className="pickup-spin" /> Finding the words…</> : lines.length ? <><RefreshCw size={16} /> Generate three more</> : <><Quote size={17} /> Generate three lines</>}
          </button>
        </div>
      </form>

      <section className="pickup-results" aria-live="polite" aria-busy={loading}>
        <div className="pickup-results-heading">
          <div><h2>Your lines</h2></div>
          {usage && <span className="pickup-usage">{usage.remaining} of {usage.limit} left today</span>}
        </div>
        {error && <p className="pickup-error" role="alert">{error}{subscriptionRequired && <> <Link to="/plans">View plans</Link></>}</p>}
        {access?.allowed === false && <p className="pickup-error" role="status">{access.reason === "plan-excludes-rizz-room"
          ? "Your current Starter plan does not include The Rizz Room."
          : "Your free Rizz Room generation has been used."} <Link to="/plans">Choose a plan</Link> to keep going.</p>}
        {lines.length > 0 ? <>
          <ol className="pickup-line-list">{lines.map((line, index) => <li key={`${index}-${line}`}>
            <span className="pickup-line-number">0{index + 1}</span>
            <p>{line}</p>
            <button type="button" aria-label={`Copy line ${index + 1}`} onClick={() => void copyLine(line, index)}>
              {copiedLine === index ? <Check size={17} /> : <Copy size={17} />}
            </button>
          </li>)}</ol>
          <button type="button" className="pickup-copy-all" onClick={() => void copyLine(lines.map((line, index) => `${index + 1}. ${line}`).join("\n"), "all")}>
            {copiedLine === "all" ? <Check size={16} /> : <Copy size={16} />}
            {copiedLine === "all" ? "Copied all three" : "Copy all three"}
          </button>
        </> : <div className="pickup-empty">
          <span><Heart size={22} /></span>
          <p>Your three lines will appear here.</p>
          <small>Choose a style, add a hint if you like, and let’s get the conversation started.</small>
        </div>}
      </section>

      <section className="pickup-followup" aria-labelledby="pickup-followup-title">
        <div className="pickup-followup-heading">
          <span><MessageCircle size={18} /></span>
          <div>
            <h2 id="pickup-followup-title">Keep the conversation going</h2>
            <p>Share what they said, and get a thoughtful next message that fits the moment.</p>
          </div>
        </div>
        <form onSubmit={(event) => void generateFollowUp(event)}>
          <label className="pickup-context-label" htmlFor="pickup-sent-line">What did you send? <span>Optional</span></label>
          <textarea
            id="pickup-sent-line"
            className="pickup-context"
            value={sentLine}
            onChange={(event) => { setSentLine(event.target.value.slice(0, 300)); touchSession(); }}
            maxLength={300}
            placeholder="Paste the line you sent so the follow-up can connect naturally…"
            rows={2}
          />
          <label className="pickup-context-label" htmlFor="pickup-recipient-reply">What did they reply? <span>Required</span></label>
          <textarea
            id="pickup-recipient-reply"
            className="pickup-context"
            value={recipientReply}
            onChange={(event) => { setRecipientReply(event.target.value.slice(0, 500)); touchSession(); }}
            maxLength={500}
            placeholder="Paste their reply here…"
            rows={3}
            required
          />
          <div className="pickup-followup-footer">
            <p>Your page activity stays in this browser for 24 hours. Replies are sent to Gemini when enabled; JustUs does not store pasted messages.</p>
            <button className="pickup-generate" type="submit" disabled={loading || followUpLoading || usage?.remaining === 0 || access?.allowed === false || !recipientReply.trim()}>
              {followUpLoading ? <><LoaderCircle size={17} className="pickup-spin" /> Finding your next line…</> : <><Send size={17} /> Generate a reply</>}
            </button>
          </div>
        </form>
        {followUpLine && <div className="pickup-followup-answer" aria-live="polite">
          <p>{followUpLine}</p>
          <button type="button" aria-label="Copy follow-up message" onClick={() => void copyLine(followUpLine, "follow-up")}>
            {copiedLine === "follow-up" ? <Check size={17} /> : <Copy size={17} />}
            {copiedLine === "follow-up" ? "Copied" : "Copy"}
          </button>
        </div>}
      </section>

      <footer className="pickup-footer">
        <span>{usage ? `Resets ${new Date(usage.resetAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" })}` : "Up to 10 generations per day · resets at midnight UTC"}</span>
      </footer>
    </div>
  </main>;
}
