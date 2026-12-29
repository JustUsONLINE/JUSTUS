import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Heart, LoaderCircle, Sparkles, WandSparkles } from "lucide-react";
import { generatePickupLines, getPickupUsage, PickupLineApiError, type PickupLineStyle, type PickupUsage } from "./pickupLineApi";
import "./PickupLines.css";

const styles: { id: PickupLineStyle; name: string; example: string }[] = [
  { id: "romantic", name: "Romantic", example: "Warm & sincere" },
  { id: "funny", name: "Funny", example: "Light & playful" },
  { id: "smooth", name: "Smooth", example: "Confident & charming" },
  { id: "cheesy", name: "Cheesy", example: "Cute & unapologetic" },
  { id: "ghanaian-pidgin", name: "Ghanaian Pidgin", example: "Local flavour" },
];

export default function PickupLines() {
  const [style, setStyle] = useState<PickupLineStyle>("romantic");
  const [context, setContext] = useState("");
  const [lines, setLines] = useState<string[]>([]);
  const [usage, setUsage] = useState<PickupUsage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedLine, setCopiedLine] = useState<number | "all" | null>(null);

  useEffect(() => {
    let active = true;
    getPickupUsage().then(({ usage: currentUsage }) => {
      if (active) setUsage(currentUsage);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not check your daily generations.");
    });
    return () => { active = false; };
  }, []);

  const generate = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (loading || usage?.remaining === 0) return;
    setLoading(true);
    setError("");
    setCopiedLine(null);
    try {
      const result = await generatePickupLines(style, context.trim());
      setLines(result.lines);
      setUsage(result.usage);
    } catch (reason) {
      if (reason instanceof PickupLineApiError && reason.usage) setUsage(reason.usage);
      setError(reason instanceof Error ? reason.message : "Could not generate pickup lines. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const copyLine = async (line: string, index: number | "all") => {
    try {
      await navigator.clipboard.writeText(line);
      setCopiedLine(index);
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
        <span className="pickup-heading-icon"><WandSparkles size={20} /></span>
        <p className="pickup-eyebrow">A LITTLE HELP WITH THE FIRST WORDS</p>
        <h1>Pick up lines</h1>
        <p className="pickup-subtitle">A little charm, made personal. Pick a vibe and we’ll dream up five fresh lines for you.</p>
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
              onClick={() => setStyle(item.id)}
            ><span>{item.name}</span><small>{item.example}</small></button>)}
          </div>
        </fieldset>
        <label className="pickup-context-label" htmlFor="pickup-context">A little context <span>Optional</span></label>
        <textarea
          id="pickup-context"
          className="pickup-context"
          value={context}
          onChange={(event) => setContext(event.target.value.slice(0, 120))}
          maxLength={120}
          placeholder="A shared interest, an occasion, or something they love…"
          rows={2}
        />
        <div className="pickup-form-footer">
          <p>{context.length}/120 · No names needed</p>
          <button className="pickup-generate" type="submit" disabled={loading || usage?.remaining === 0}>
            {loading ? <><LoaderCircle size={17} className="pickup-spin" /> Finding the words…</> : <><Sparkles size={17} /> {lines.length ? "Generate five more" : "Generate five lines"}</>}
          </button>
        </div>
      </form>

      <section className="pickup-results" aria-live="polite" aria-busy={loading}>
        <div className="pickup-results-heading">
          <div><p className="pickup-eyebrow">MADE FOR YOUR MOMENT</p><h2>Your lines</h2></div>
          {usage && <span className="pickup-usage">{usage.remaining} of {usage.limit} left today</span>}
        </div>
        {error && <p className="pickup-error" role="alert">{error}</p>}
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
            {copiedLine === "all" ? "Copied all five" : "Copy all five"}
          </button>
        </> : <div className="pickup-empty">
          <span><Heart size={22} /></span>
          <p>Your five lines will appear here.</p>
          <small>Choose a style, add a hint if you like, and let’s get the conversation started.</small>
        </div>}
      </section>

      <footer className="pickup-footer">
        <span><Heart size={14} /> Keep it kind. The best lines leave room for a real conversation.</span>
        <span>{usage ? `Resets ${new Date(usage.resetAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" })}` : "Five generations per day · resets at midnight UTC"}</span>
      </footer>
    </div>
  </main>;
}
