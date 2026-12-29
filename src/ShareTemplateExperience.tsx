import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type RefObject } from "react";
import { Music2 } from "lucide-react";
import { createPortal } from "react-dom";
import { recordExperienceResponse, recordProposalReport, recordYes } from "./services";
import { LiveChatPanel } from "./LiveChat";
import type { ExperienceType, FloralDecoration, Proposal, ShareTemplateId } from "./types";
import loveVideo from "../Images/LOVE.mp4";
import ProposalLetterExperience from "./ProposalLetterExperience";
import "./ShareTemplateExperience.css";

type Props = { proposal: Proposal; preview: boolean; onFlowerDecorationsChange?: (decorations: FloralDecoration[]) => void };
type Palette = { background: string; accent: string; text: string };

const palettes: Record<string, Palette> = {
  "Rose Garden": { background: "#FBF5EC", accent: "#E9B7BD", text: "#3B2F33" },
  Midnight: { background: "#1B0F1A", accent: "#E8829B", text: "#F3DDB3" },
  Sage: { background: "#F5F4ED", accent: "#8FA68A", text: "#3B2F33" },
  Lavender: { background: "#FFFDF8", accent: "#B9A7D6", text: "#3B2F33" },
  Sunset: { background: "#FFF5EA", accent: "#F4B99A", text: "#433136" },
  Custom: { background: "#FBF5EC", accent: "#E9B7BD", text: "#3B2F33" },
};

const defaultResponses: Record<ExperienceType, { id: string; label: string }[]> = {
  romance: [{ id: "yes", label: "Yes! 💖" }, { id: "talk", label: "Let’s talk 🤍" }, { id: "not-now", label: "Not right now" }],
  apology: [{ id: "hear-you", label: "I forgive you 🤍" }, { id: "talk", label: "Let’s talk ☕" }, { id: "need-time", label: "I need time" }],
  birthday: [{ id: "thank-you", label: "Thank you 🥰" }, { id: "send-note", label: "Send a note 💌" }],
  closure: [{ id: "acknowledge", label: "I’ve read this" }, { id: "talk", label: "Send a reply" }],
  page: [],
};

function fillName(value: string, proposal: Proposal) {
  return value.replaceAll("{name}", proposal.recipientName || "you").replaceAll("{sender}", proposal.senderName || "");
}

function getMusicEmbed(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (url.protocol !== "https:") return null;
    if (host === "open.spotify.com") {
      const parts = url.pathname.split("/").filter(Boolean).filter((part) => !part.startsWith("intl-"));
      if (["track", "album", "playlist", "episode", "show"].includes(parts[0]) && parts[1]) {
        const type = parts[0];
        return {
          provider: "Spotify",
          src: `https://open.spotify.com/embed/${type}/${encodeURIComponent(parts[1])}`,
          height: type === "track" || type === "episode" ? 80 : 152,
        };
      }
    }
    if (host === "music.apple.com" && /^\/[a-z]{2}\/(album|playlist|music-video|station)\/[^/]+\/[a-z0-9._-]+(?:\/|$)/i.test(url.pathname)) {
      return {
        provider: "Apple Music",
        src: `https://embed.music.apple.com${url.pathname}${url.search}`,
        height: 175,
      };
    }
    if (host === "audiomack.com") {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] === "embed" && parts[1] === "song" && parts[2] && parts[3]) {
        return { provider: "Audiomack", src: `https://audiomack.com/${parts.map(encodeURIComponent).join("/")}`, height: 110 };
      }
      if (parts[0] && parts[1] === "song" && parts[2]) {
        return {
          provider: "Audiomack",
          src: `https://audiomack.com/embed/song/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[2])}`,
          height: 110,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function MusicEmbed({ value }: { value: string }) {
  const embed = getMusicEmbed(value);
  if (!embed) return null;
  return <section className="share-music-embed" aria-label={`${embed.provider} music player`}>
    <p><Music2 size={14} /> LISTEN TO THE SONG <span>{embed.provider}</span></p>
    <iframe
      src={embed.src}
      title={`${embed.provider} music player`}
      width="100%"
      height={embed.height}
      loading="lazy"
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  </section>;
}

function Photos({ proposal }: { proposal: Proposal }) {
  const photos = [...new Set([proposal.backgroundImage || proposal.coupleImage || "", ...(proposal.mediaUrls || [])].filter(Boolean))];
  if (!photos.length) return null;
  return <div className="share-photo-row" aria-label="Photos">
    {photos.map((src, index) => <figure key={`${src}-${index}`}>
      <img src={src} alt={proposal.photoAlt || `A memory shared by ${proposal.senderName || "the sender"}`} loading="lazy" style={{ objectPosition: `${proposal.photoFocusX ?? 50}% ${proposal.photoFocusY ?? 50}%` }} />
    </figure>)}
  </div>;
}

function Decorations({ proposal, breakup }: { proposal: Proposal; breakup: boolean }) {
  const design = proposal.design;
  const decoration = breakup ? "leaves" : design?.decoration || "roses";
  const marks: Record<string, string> = { petals: "🌸", roses: "🌹", leaves: "🍃", butterflies: "🦋", none: "" };
  if (decoration === "none") return null;
  const count = Math.max(0, Math.min(24, design?.decorationCount ?? 8));
  return <div className={`share-decorations${breakup ? " is-still" : ""}`} aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <span key={index} style={{ left: `${(index * 37 + 7) % 96}%`, top: `${(index * 53 + 10) % 90}%`, "--decoration-index": index } as CSSProperties}>{marks[decoration]}</span>)}
  </div>;
}

function ResponsePanel({ proposal, preview, breakup }: { proposal: Proposal; preview: boolean; breakup: boolean }) {
  const [pending, setPending] = useState<{ id: string; label: string } | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportError, setReportError] = useState("");
  const [reported, setReported] = useState(false);
  const experienceType = proposal.experienceType || "romance";
  const responses = proposal.responseButtons?.length ? proposal.responseButtons : defaultResponses[experienceType];

  const send = async () => {
    if (!pending || busy || sent) return;
    setBusy(true);
    setError("");
    try {
      if (!preview && proposal.slug) await recordExperienceResponse(proposal.slug, pending.id);
      setSent(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We couldn’t send your response. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const sendReport = async () => {
    if (!reportReason || !proposal.slug || busy) return;
    setBusy(true);
    setReportError("");
    try {
      await recordProposalReport(proposal.slug, reportReason);
      setReported(true);
      setReportOpen(false);
    } catch (reason) {
      setReportError(reason instanceof Error ? reason.message : "The report could not be sent. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (sent) return <p className="share-response-thanks" role="status">Your response has been sent. Thank you.</p>;
  return <div className="share-response-panel">
    {pending ? <>
      <p className="share-response-confirm">Send “{pending.label}” to {proposal.senderName || "the sender"}?</p>
      <div className="share-response-actions">
        <button type="button" className="share-response-button" onClick={() => setPending(null)} disabled={busy}>Cancel</button>
        <button type="button" className="share-response-button share-response-primary" onClick={() => void send()} disabled={busy}>{busy ? "Sending…" : "Confirm and send"}</button>
      </div>
    </> : <div className="share-response-actions">
      {responses.map((response) => <button key={response.id} type="button" className="share-response-button" onClick={() => setPending(response)}>{response.label}</button>)}
    </div>}
    {error && <p className="share-response-error" role="alert">{error}</p>}
    {breakup && <p className="share-response-note">Take your time. You can close this page whenever you like.</p>}
    {!preview && (reported ? <p className="share-response-thanks" role="status">Thank you. Your report was sent.</p> : <div className="share-report">
      {!reportOpen ? <button type="button" className="share-report-button" onClick={() => setReportOpen(true)}>Report this page</button> : <>
        <label>Why are you reporting this page?
          <select value={reportReason} onChange={(event) => setReportReason(event.target.value)}>
            <option value="">Choose a reason</option><option value="unwanted">I didn’t want to receive this</option><option value="harmful">This message feels harmful or threatening</option><option value="impersonation">This page impersonates someone</option><option value="other">Something else</option>
          </select>
        </label>
        <div className="share-response-actions"><button type="button" className="share-response-button" onClick={() => setReportOpen(false)} disabled={busy}>Cancel</button><button type="button" className="share-response-button share-response-primary" onClick={() => void sendReport()} disabled={!reportReason || busy}>{busy ? "Sending…" : "Send report"}</button></div>
        {reportError && <p className="share-response-error" role="alert">{reportError}</p>}
      </>}
    </div>)}
  </div>;
}

function BirthdayCandles() {
  const [out, setOut] = useState<number[]>([]);
  const [celebrate, setCelebrate] = useState(false);
  return <div className="birthday-candles" aria-label="Birthday candles">
    {Array.from({ length: 5 }, (_, index) => <button key={index} type="button" aria-label={out.includes(index) ? "Candle blown out" : "Blow out candle"} onClick={() => {
      if (out.includes(index)) return;
      const next = [...out, index];
      setOut(next);
      if (next.length === 5) setCelebrate(true);
    }}>
      <span className={out.includes(index) ? "candle-flame is-out" : "candle-flame"} aria-hidden="true">🔥</span><span className="candle-stick" />
    </button>)}
    {celebrate && <><div className="birthday-confetti" aria-hidden="true">{Array.from({ length: 24 }, (_, index) => <i key={index} style={{ "--i": index } as CSSProperties} />)}</div><p role="status">Make a wish ✨</p></>}
  </div>;
}

function ProposalChatPreview({ recipientName, senderName, onClose }: { recipientName: string; senderName: string; onClose: () => void }) {
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<string[]>([]);
  const sendMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message) return;
    setMessages((current) => [...current, message]);
    setDraft("");
  };

  return <section className="proposal-chat-preview" aria-label={`Chat preview with ${senderName || "the sender"}`}>
    <header><div><strong>{senderName || "Your person"}</strong><span>Chat preview · messages aren’t sent</span></div><button type="button" onClick={onClose} aria-label="Close chat preview">×</button></header>
    <div className="proposal-chat-preview-messages" aria-live="polite">
      <p className="proposal-chat-preview-welcome">Your conversation starts here, {recipientName || "you"}.</p>
      {messages.map((message, index) => <p className="proposal-chat-preview-message" key={`${index}-${message}`}>{message}</p>)}
    </div>
    <form onSubmit={sendMessage}>
      <input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={1000} placeholder="Type a message…" aria-label="Type a preview message" />
      <button type="submit" disabled={!draft.trim()}>Send</button>
    </form>
  </section>;
}

export default function ShareTemplateExperience({ proposal, preview, onFlowerDecorationsChange }: Props) {
  const templateId: ShareTemplateId = proposal.templateId || "pressed-petals";
  const experienceType = proposal.experienceType || "romance";
  const breakup = experienceType === "closure";
  const design = proposal.design;
  const palette = palettes[design?.palette || "Rose Garden"] || palettes["Rose Garden"];
  const colors = {
    "--share-bg": design?.background || palette.background,
    "--share-accent": design?.accent || palette.accent,
    "--share-text": design?.text || palette.text,
    "--share-heading-font": `"${design?.headingFont || "Cormorant Garamond"}", Georgia, serif`,
    "--share-body-font": `"${design?.bodyFont || "Inter"}", Arial, sans-serif`,
  } as CSSProperties;
  const [entered, setEntered] = useState(false);
  const [envelopeOpen, setEnvelopeOpen] = useState(false);
  const [musicOn, setMusicOn] = useState(false);
  const [musicError, setMusicError] = useState("");
  const [questionOpen, setQuestionOpen] = useState(false);
  const [questionClosing, setQuestionClosing] = useState(false);
  const [answerAccepted, setAnswerAccepted] = useState(false);
  const [answerBusy, setAnswerBusy] = useState(false);
  const [answerError, setAnswerError] = useState("");
  const [noButtonPosition, setNoButtonPosition] = useState({ left: "7%", top: "58%" });
  const [chatOpen, setChatOpen] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [visibleStops, setVisibleStops] = useState(false);
  const stopsRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const memories = proposal.memories || [];
  const photos = [...new Set([proposal.backgroundImage || proposal.coupleImage || "", ...(proposal.mediaUrls || [])].filter(Boolean))];
  const title = fillName(proposal.proposalQuestion || proposal.title || "A little note for you", proposal);
  const message = fillName(proposal.introductionMessage || proposal.pageBody || "", proposal);
  const description = fillName(proposal.description || "", proposal);
  const sections = useMemo(() => design?.sections || ["episodes", "favourites", "message"], [design?.sections]);
  const visibleSections = sections.filter((section) => !(design?.hiddenSections || []).includes(section));

  useEffect(() => {
    const target = stopsRef.current;
    if (!target || !("IntersectionObserver" in window)) {
      setVisibleStops(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisibleStops(true);
        observer.disconnect();
      }
    }, { threshold: 0.1 });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  const playMusic = async () => {
    if (!audioRef.current) return;
    if (musicOn) {
      audioRef.current.pause();
      setMusicOn(false);
      return;
    }
    try {
      await audioRef.current.play();
      setMusicOn(true);
      setMusicError("");
    } catch {
      setMusicOn(false);
      setMusicError("Music could not be played. Try the music control again.");
    }
  };

  useEffect(() => {
    if (!answerAccepted) return;
    const closeTimer = window.setTimeout(() => {
      setQuestionClosing(true);
    }, 10_000);
    const finishTimer = window.setTimeout(() => {
      setQuestionOpen(false);
      setQuestionClosing(false);
      setChatOpen(true);
    }, 10_400);
    return () => {
      window.clearTimeout(closeTimer);
      window.clearTimeout(finishTimer);
    };
  }, [answerAccepted, preview]);

  const acceptProposal = async () => {
    if (answerBusy) return;
    setAnswerBusy(true);
    setAnswerError("");
    try {
      if (!preview && proposal.slug) await recordYes(proposal.slug);
      setAnswerAccepted(true);
    } catch (reason) {
      setAnswerError(reason instanceof Error ? reason.message : "We couldn’t save your response. Please try again.");
    } finally {
      setAnswerBusy(false);
    }
  };

  const declineProposal = async () => {
    if (answerBusy) return;
    setAnswerBusy(true);
    setAnswerError("");
    try {
      if (!preview && proposal.slug) await recordExperienceResponse(proposal.slug, "no");
      setQuestionOpen(false);
      setDeclined(true);
    } catch (reason) {
      setAnswerError(reason instanceof Error ? reason.message : "We couldn’t save your response. Please try again.");
    } finally {
      setAnswerBusy(false);
    }
  };

  const dodgeNoButton = (pointerType?: string) => {
    if (!pointerType) return;
    const positions = [
      { left: "7%", top: "58%" },
      { left: "70%", top: "55%" },
      { left: "14%", top: "8%" },
      { left: "68%", top: "10%" },
      { left: "38%", top: "64%" },
      { left: "38%", top: "30%" },
      { left: "4%", top: "28%" },
      { left: "76%", top: "35%" },
    ];
    setNoButtonPosition((current) => {
      const choices = positions.filter((position) => position.left !== current.left || position.top !== current.top);
      return choices[Math.floor(Math.random() * choices.length)];
    });
  };

  const responseSection = <section className="share-finale" id="share-finale">
    <p className="share-eyebrow">{experienceType === "birthday" ? "SEASON FINALE" : breakup ? "A NOTE, WITH CARE" : "THE MOMENT IS YOURS"}</p>
    <h2>{title}</h2>
    {message && <p className="share-main-message">{message}</p>}
    {experienceType === "birthday" && proposal.birthdayCandles && <BirthdayCandles />}
    <p className="share-signature">{proposal.signature}<br /><strong>{proposal.senderName}</strong></p>
    {!preview && <p className="share-consent-copy">Your choice is only sent after you confirm it.</p>}
    <ResponsePanel proposal={proposal} preview={preview} breakup={breakup} />
  </section>;

  if (experienceType === "romance") return <main className="share-template share-proposal-letter" style={colors}>
    {proposal.backgroundMusic && <audio ref={audioRef} src={proposal.backgroundMusic} loop preload="none" onPlay={() => setMusicOn(true)} onPause={() => setMusicOn(false)} />}
    <div className={`proposal-letter-toolbar${proposal.backgroundMusicUrl ? " has-stream-player" : ""}`}>
      {proposal.backgroundMusic && <button type="button" className="share-music-button" onClick={() => void playMusic()}>{musicOn ? "Pause music" : "Play music"}</button>}
      {proposal.backgroundMusicUrl && <MusicEmbed value={proposal.backgroundMusicUrl} />}
      {musicError && <p role="alert" className="share-response-error">{musicError}</p>}
    </div>
    <ProposalLetterExperience proposal={proposal} preview={preview} onFlowersChange={onFlowerDecorationsChange}>
      <section className="proposal-question-card">
        <h1>The big question</h1>
        <p>{title}</p>
        {declined && <p className="proposal-declined-note" role="status">Thank you for being honest. Your answer is respected.</p>}
        <button type="button" className="proposal-open-question" onClick={() => {
          setAnswerAccepted(false);
          setQuestionClosing(false);
          setAnswerError("");
          setQuestionOpen(true);
        }}>Tap to Answer</button>
      </section>
    </ProposalLetterExperience>
    {questionOpen && createPortal(<div className={`proposal-question-overlay${questionClosing ? " is-closing" : ""}`} role="presentation">
      <section className="proposal-question-dialog" role="dialog" aria-modal="true" aria-labelledby="proposal-dialog-title">
        {!answerAccepted ? <>
          <p className="proposal-question-eyebrow">THE BIG QUESTION</p>
          <h2 id="proposal-dialog-title">{title}</h2>
          <div className="proposal-answer-arena">
            <button type="button" className="proposal-answer-yes" onClick={() => void acceptProposal()} disabled={answerBusy}>{answerBusy ? "One moment…" : "Yes, I will be your girlfriend"}</button>
            <button
              type="button"
              className="proposal-answer-no"
              style={noButtonPosition}
              onPointerEnter={(event) => dodgeNoButton(event.pointerType)}
              onPointerDown={(event) => {
                if (event.pointerType !== "mouse") {
                  event.preventDefault();
                  dodgeNoButton(event.pointerType);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  void declineProposal();
                }
              }}
              onClick={(event) => {
                event.preventDefault();
                dodgeNoButton("mouse");
              }}
              disabled={answerBusy}
            >No, I’m sorry</button>
          </div>
          {answerError && <p className="share-response-error" role="alert">{answerError}</p>}
        </> : <>
          <p className="proposal-question-eyebrow">A MOMENT TO REMEMBER</p>
          <h2 id="proposal-dialog-title">{proposal.congratulatoryHeading || "Yaaay!"}</h2>
          <video
            className="proposal-answer-video"
            src={loveVideo}
            autoPlay
            muted
            controls
            playsInline
            preload="auto"
          >Video playback is not supported in this browser.</video>
          <p className="proposal-answer-countdown">Your conversation will open in a few seconds…</p>
        </>}
      </section>
    </div>, document.body)}
    {chatOpen && (preview
      ? createPortal(<ProposalChatPreview recipientName={proposal.recipientName} senderName={proposal.senderName} onClose={() => setChatOpen(false)} />, document.body)
      : <LiveChatPanel proposal={proposal} role="recipient" onClose={() => setChatOpen(false)} />)}
    {!preview && <a className="share-home-link" href="/">Just us</a>}
  </main>;

  if (templateId === "premiere-night") return <main className={`share-template share-premiere${breakup ? " is-breakup" : ""}`} style={colors}>
    <Decorations proposal={proposal} breakup={breakup} />
    {proposal.backgroundMusic && !breakup && <audio ref={audioRef} src={proposal.backgroundMusic} loop preload="none" />}
    {!entered ? <section className="premiere-watching">
      <p className="share-eyebrow">A PRIVATE PREMIERE</p><h1>Who’s watching?</h1>
      <button type="button" className="premiere-profile" onClick={() => setEntered(true)}>
        {photos[0] && <img src={photos[0]} alt={proposal.photoAlt || `Portrait for ${proposal.recipientName || "you"}`} style={{ objectPosition: `${proposal.photoFocusX ?? 50}% ${proposal.photoFocusY ?? 50}%` }} />}
        <span>{proposal.recipientName || "You"}</span><small>Come on in</small>
      </button>
      <span className="premiere-flower" aria-hidden="true">🌹</span>
    </section> : <>
      <header className="premiere-hero" style={photos[0] ? { backgroundImage: `linear-gradient(90deg, rgba(27,15,26,.94), rgba(27,15,26,.22)), url("${photos[0]}")`, backgroundPosition: `${proposal.photoFocusX ?? 50}% ${proposal.photoFocusY ?? 50}%` } : undefined}>
        <p className="share-eyebrow">A STORY MADE FOR {proposal.recipientName || "YOU"}</p><h1>{title}</h1>
        {description && <p>{description}</p>}
        <div className="premiere-hero-actions"><button type="button" onClick={() => stopsRef.current?.scrollIntoView({ behavior: "smooth" })}>▶️ Play our story</button><button type="button" onClick={() => document.getElementById("share-letter")?.scrollIntoView({ behavior: "smooth" })}>💌 Read my letter</button>
          {proposal.backgroundMusic && !breakup && <button type="button" onClick={() => void playMusic()}>{musicOn ? "Pause music" : "Play music"}</button>}
        </div>
      </header>
      <div ref={stopsRef} className="share-template-content">
        {visibleSections.map((section) => section === "episodes"
          ? memories.length > 0 && <section key={section} className="share-section"><p className="share-eyebrow">EPISODES</p><h2>Our story, so far</h2><div className="share-episodes">{memories.map((memory, index) => <article className={visibleStops ? "share-memory is-visible" : "share-memory"} key={memory.id}>
            {memory.photoUrl && <img src={memory.photoUrl} alt={memory.title ? `Photo for ${memory.title}` : proposal.photoAlt || "A shared memory"} loading="lazy" />}
            <div><p className="share-eyebrow">EPISODE {index + 1}{memory.date && ` · ${memory.date}`}</p><h3>{memory.title}</h3><p>{memory.description}</p></div>
          </article>)}</div></section>
          : section === "favourites"
            ? photos.length > 1 && <section key={section} className="share-section"><p className="share-eyebrow">FAVOURITE MOMENTS</p><h2>A few frames I keep close</h2><Photos proposal={proposal} /></section>
            : section === "message" && <div key={section} id="share-letter">{responseSection}</div>)}
        {musicError && <p role="alert" className="share-response-error">{musicError}</p>}
      </div>
    </>}
    {!preview && <a className="share-home-link" href="/">Just us</a>}
  </main>;

  if (templateId === "pressed-petals") return <main className={`share-template share-petals${breakup ? " is-breakup" : ""}`} style={colors}>
    <Decorations proposal={proposal} breakup={breakup} />
    {proposal.backgroundMusic && !breakup && <audio ref={audioRef} src={proposal.backgroundMusic} loop preload="none" />}
    {!envelopeOpen ? <section className="petal-envelope-wrap">
      <p className="share-eyebrow">A LETTER, SEALED WITH CARE</p>
      <button type="button" className="petal-envelope" onClick={() => setEnvelopeOpen(true)} aria-label={`Open the letter for ${proposal.recipientName || "you"}`}>
        <span className="petal-envelope-name">For {proposal.recipientName || "you"}</span><span className="petal-wax-seal" aria-hidden="true">🌸</span>
      </button><p>Tap the seal when you’re ready</p>
    </section> : <div className="share-template-content petal-letter-layout">
      <article className="petal-letter">
        {proposal.design?.decoration !== "none" && <><span className="pressed-flower pressed-flower-one" aria-hidden="true">🌸</span><span className="pressed-flower pressed-flower-two" aria-hidden="true">🌿</span></>}
        <p className="share-eyebrow">A NOTE FROM {proposal.senderName || "SOMEONE WHO CARES"}</p><h1>{title}</h1>
        {description && <p className="share-description">{description}</p>}
        {message && <p className="share-main-message">{message}</p>}
        {photos.length > 0 && <Photos proposal={proposal} />}
        {memories.length > 0 && <section className="little-things"><h2>Little things I remember</h2><div className="little-things-grid">{memories.map((memory) => <button type="button" key={memory.id} onClick={(event) => event.currentTarget.classList.toggle("is-flipped")} aria-label={`Turn memory card: ${memory.title}`}>
          <span className="little-thing-front">🌷<strong>{memory.title}</strong><small>Tap to remember</small></span><span className="little-thing-back">{memory.description}</span>
        </button>)}</div></section>}
        <p className="share-signature">{proposal.signature}<br /><strong>{proposal.senderName}</strong></p>
        {proposal.backgroundMusic && !breakup && <button type="button" className="share-music-button" onClick={() => void playMusic()}>{musicOn ? "Pause music" : "Play music"}</button>}
        {!preview && <p className="share-consent-copy">Your choice is only sent after you confirm it.</p>}
        <ResponsePanel proposal={proposal} preview={preview} breakup={breakup} />
      </article>
    </div>}
    {!preview && <a className="share-home-link" href="/">Just us</a>}
  </main>;

  return <GardenWalk
    proposal={proposal}
    preview={preview}
    style={colors}
    title={title}
    description={description}
    memories={memories}
    photos={photos}
    sections={visibleSections}
    responseSection={responseSection}
    entered={entered}
    setEntered={setEntered}
    visibleStops={visibleStops}
    breakup={breakup}
    stopsRef={stopsRef}
  />;
}

function GardenWalk({
  proposal, preview, style, title, description, memories, photos, sections, responseSection, entered,
  setEntered, visibleStops, breakup, stopsRef,
}: {
  proposal: Proposal;
  preview: boolean;
  style: CSSProperties;
  title: string;
  description: string;
  memories: Proposal["memories"];
  photos: string[];
  sections: string[];
  responseSection: ReactNode;
  entered: boolean;
  setEntered: (value: boolean) => void;
  visibleStops: boolean;
  breakup: boolean;
  stopsRef: RefObject<HTMLDivElement>;
}) {
  const [musicOn, setMusicOn] = useState(false);
  const [musicError, setMusicError] = useState("");
  const audioRef = useRef<HTMLAudioElement>(null);
  const toggleMusic = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (musicOn) {
      audio.pause();
      setMusicOn(false);
      return;
    }
    try {
      await audio.play();
      setMusicOn(true);
      setMusicError("");
    } catch {
      setMusicOn(false);
      setMusicError("Music could not be played. Try the music control again.");
    }
  };
  return <main className={`share-template share-garden${breakup ? " is-breakup" : ""}`} style={style}>
    <Decorations proposal={proposal} breakup={breakup} />
    {proposal.backgroundMusic && !breakup && <audio ref={audioRef} src={proposal.backgroundMusic} loop preload="none" />}
    {!entered ? <section className="garden-gate"><span aria-hidden="true">{breakup ? "🍂　🌾　🍂" : "🌷　🦋　🌿"}</span><p className="share-eyebrow">A QUIET PATH, JUST FOR YOU</p><h1>{proposal.recipientName || "A little moment"}</h1><button type="button" onClick={() => setEntered(true)}>Come in</button></section> : <div className="share-template-content garden-path" ref={stopsRef}>
      <header className="garden-opening"><p className="share-eyebrow">A GARDEN WALK</p><h1>{title}</h1>{description && <p>{description}</p>}</header>
      {proposal.backgroundMusic && !breakup && <button type="button" className="share-music-button" onClick={() => void toggleMusic()}>{musicOn ? "Pause music" : "Play music"}</button>}
      {musicError && <p role="alert" className="share-response-error">{musicError}</p>}
      {sections.map((section) => section === "episodes"
        ? (memories || []).length > 0 && (memories || []).map((memory, index) => <article className={`garden-stop${visibleStops ? " is-visible" : ""}`} key={memory.id}>
          <span className="garden-stop-flower" aria-hidden="true">{breakup ? "🍂" : "🌷"}</span>
          {memory.photoUrl && <img src={memory.photoUrl} alt={memory.title ? `Photo for ${memory.title}` : proposal.photoAlt || "A shared memory"} loading="lazy" style={{ objectPosition: `${proposal.photoFocusX ?? 50}% ${proposal.photoFocusY ?? 50}%` }} />}
          <p className="share-eyebrow">STOP {index + 1}{memory.date && ` · ${memory.date}`}</p><h2>{memory.title}</h2><p>{memory.description}</p>
        </article>)
        : section === "favourites"
          ? photos.length > 0 && <section key={section} className="garden-stop"><p className="share-eyebrow">A FEW MORE MOMENTS</p><Photos proposal={proposal} /></section>
          : section === "message" && <section key={section} className="garden-arch"><span aria-hidden="true">{breakup ? "🍂　🌾　🍂" : "🌷　🦋　🌷"}</span><p className="share-eyebrow">THE END OF THE PATH</p>{responseSection}</section>)}
    </div>}
    {!preview && <a className="share-home-link" href="/">Just us</a>}
  </main>;
}
