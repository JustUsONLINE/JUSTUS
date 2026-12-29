import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Music2 } from "lucide-react";
import { recordExperienceResponse, recordProposalReport, recordYes } from "./services";
import { LiveChatPanel } from "./LiveChat";
import { getProposalPartnerRole } from "./types";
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
        const embedUrl = new URL(`https://open.spotify.com/embed/${type}/${encodeURIComponent(parts[1])}`);
        embedUrl.searchParams.set("autoplay", "1");
        return {
          provider: "Spotify",
          src: embedUrl.toString(),
        };
      }
    }
    if (host === "music.apple.com" && /^\/[a-z]{2}\/(album|playlist|music-video|station)\/[^/]+\/[a-z0-9._-]+(?:\/|$)/i.test(url.pathname)) {
      url.hostname = "embed.music.apple.com";
      url.searchParams.set("autoplay", "1");
      return {
        provider: "Apple Music",
        src: url.toString(),
      };
    }
    if (host === "audiomack.com") {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] === "embed" && parts[1] === "song" && parts[2] && parts[3]) {
        const embedUrl = new URL(`https://audiomack.com/${parts.map(encodeURIComponent).join("/")}`);
        embedUrl.searchParams.set("autoplay", "1");
        return { provider: "Audiomack", src: embedUrl.toString() };
      }
      if (parts[0] && parts[1] === "song" && parts[2]) {
        const embedUrl = new URL(`https://audiomack.com/embed/song/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[2])}`);
        embedUrl.searchParams.set("autoplay", "1");
        return {
          provider: "Audiomack",
          src: embedUrl.toString(),
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function MusicEmbed({ value, started, onClose }: { value: string; started: boolean; onClose: () => void }) {
  const embed = getMusicEmbed(value);
  if (!embed || !started) return null;
  return <section className="share-background-music" data-provider={embed.provider} aria-label={`${embed.provider} song player`}>
    <div className="share-background-music-heading">
      <span>YOUR SONG · {embed.provider.toUpperCase()}</span>
      <button type="button" onClick={onClose} aria-label="Close song player">×</button>
    </div>
    <iframe
      src={embed.src}
      title={`${embed.provider} music player`}
      width="100%"
      height="152"
      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
    />
    <p className="share-background-music-hint">If the song doesn’t start automatically, press play in the player.</p>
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
  const partnerRole = getProposalPartnerRole(proposal);
  const yesButtonLabel = proposal.yesButtonText === "Yes! 💖"
    ? `Yes, I will be your ${partnerRole}`
    : proposal.yesButtonText;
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
  const [romanceEntryOpened, setRomanceEntryOpened] = useState(false);
  const [romanceEntryLeaving, setRomanceEntryLeaving] = useState(false);
  const [musicOn, setMusicOn] = useState(false);
  const [streamMusicStarted, setStreamMusicStarted] = useState(false);
  const [musicError, setMusicError] = useState("");
  const [questionOpen, setQuestionOpen] = useState(false);
  const [questionClosing, setQuestionClosing] = useState(false);
  const [answerAccepted, setAnswerAccepted] = useState(false);
  const [answerBusy, setAnswerBusy] = useState(false);
  const [answerError, setAnswerError] = useState("");
  const [showHappyPage, setShowHappyPage] = useState(false);
  const [noButtonPosition, setNoButtonPosition] = useState<{ left: number; top: number } | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [visibleStops, setVisibleStops] = useState(false);
  const stopsRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const musicStartedRef = useRef(false);
  const yesButtonRef = useRef<HTMLButtonElement>(null);
  const noButtonRef = useRef<HTMLButtonElement>(null);
  const noButtonPointerHandledRef = useRef(false);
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
    musicStartedRef.current = false;
    setStreamMusicStarted(false);
    setMusicOn(false);
    if (preview || (!proposal.backgroundMusic && !proposal.backgroundMusicUrl)) return;

    const startOnFirstInteraction = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(".share-music-button")) return;
      if (musicStartedRef.current) return;
      musicStartedRef.current = true;
      const audio = audioRef.current;
      if (audio) {
        audio.volume = 0.22;
        void audio.play().then(() => {
          setMusicOn(true);
          setMusicError("");
        }).catch((reason: unknown) => {
          musicStartedRef.current = false;
          setMusicOn(false);
          setMusicError(reason instanceof Error && reason.name === "NotAllowedError"
            ? "Tap Play music to start the song."
            : "The song couldn’t be played. Try the music control again.");
        });
      }
      if (proposal.backgroundMusicUrl) setStreamMusicStarted(true);
    };

    document.addEventListener("pointerdown", startOnFirstInteraction, { capture: true, once: true });
    document.addEventListener("keydown", startOnFirstInteraction, { capture: true, once: true });
    return () => {
      document.removeEventListener("pointerdown", startOnFirstInteraction, true);
      document.removeEventListener("keydown", startOnFirstInteraction, true);
    };
  }, [preview, proposal.backgroundMusic, proposal.backgroundMusicUrl]);

  useEffect(() => {
    if (!answerAccepted) return;
    const closeTimer = window.setTimeout(() => {
      setQuestionClosing(true);
    }, 10_000);
    const finishTimer = window.setTimeout(() => {
      setQuestionOpen(false);
      setQuestionClosing(false);
      setShowHappyPage(true);
    }, 10_400);
    const chatTimer = window.setTimeout(() => {
      setShowHappyPage(false);
      setChatOpen(true);
    }, 16_400);
    return () => {
      window.clearTimeout(closeTimer);
      window.clearTimeout(finishTimer);
      window.clearTimeout(chatTimer);
    };
  }, [answerAccepted, preview]);

  const openConversation = () => {
    setShowHappyPage(false);
    setChatOpen(true);
  };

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
    const button = noButtonRef.current;
    const yesBounds = yesButtonRef.current?.getBoundingClientRect();
    const width = button?.offsetWidth || 140;
    const height = button?.offsetHeight || 40;
    const padding = 12;
    const maxLeft = Math.max(padding, window.innerWidth - width - padding);
    const maxTop = Math.max(padding, window.innerHeight - height - padding);
    const safeYesBounds = yesBounds ? {
      left: yesBounds.left - width,
      right: yesBounds.right + width,
      top: yesBounds.top - height,
      bottom: yesBounds.bottom + height,
    } : null;
    let position = { left: padding, top: padding };
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const candidate = {
        left: padding + Math.random() * (maxLeft - padding),
        top: padding + Math.random() * (maxTop - padding),
      };
      const overlapsYes = safeYesBounds
        && candidate.left < safeYesBounds.right
        && candidate.left + width > safeYesBounds.left
        && candidate.top < safeYesBounds.bottom
        && candidate.top + height > safeYesBounds.top;
      position = candidate;
      if (!overlapsYes) break;
    }
    setNoButtonPosition(position);
  };

  const placeNoButtonBelowYes = () => {
    const yesBounds = yesButtonRef.current?.getBoundingClientRect();
    const button = noButtonRef.current;
    if (!yesBounds || !button) return;
    const width = button.offsetWidth || 140;
    const height = button.offsetHeight || 40;
    const padding = 12;
    const left = Math.max(padding, Math.min(
      yesBounds.left + (yesBounds.width - width) / 2,
      window.innerWidth - width - padding,
    ));
    const belowTop = yesBounds.bottom + 12;
    const top = belowTop + height <= window.innerHeight - padding
      ? belowTop
      : Math.max(padding, yesBounds.top - height - 12);
    setNoButtonPosition({ left, top });
  };

  useEffect(() => {
    if (!questionOpen || answerAccepted) {
      setNoButtonPosition(null);
      noButtonPointerHandledRef.current = false;
      return;
    }
    const frame = window.requestAnimationFrame(placeNoButtonBelowYes);
    return () => window.cancelAnimationFrame(frame);
  }, [questionOpen, answerAccepted]);

  const responseSection = <section className="share-finale" id="share-finale">
    <p className="share-eyebrow">{experienceType === "birthday" ? "SEASON FINALE" : breakup ? "A NOTE, WITH CARE" : "THE MOMENT IS YOURS"}</p>
    <h2>{title}</h2>
    {message && <p className="share-main-message">{message}</p>}
    {experienceType === "birthday" && proposal.birthdayCandles && <BirthdayCandles />}
    <p className="share-signature">{proposal.signature}<br /><strong>{proposal.senderName}</strong></p>
    {!preview && <p className="share-consent-copy">Your choice is only sent after you confirm it.</p>}
    <ResponsePanel proposal={proposal} preview={preview} breakup={breakup} />
  </section>;

  if (experienceType === "romance") return <main className={`share-template share-proposal-letter${preview ? " is-preview" : ""}`} style={colors}>
    {proposal.backgroundMusic && <audio ref={audioRef} src={proposal.backgroundMusic} loop preload="none" onPlay={() => setMusicOn(true)} onPause={() => setMusicOn(false)} />}
    <div className="proposal-letter-toolbar">
      {proposal.backgroundMusic && <button type="button" className="share-music-button" onClick={() => void playMusic()}>{musicOn ? "Pause music" : "Play music"}</button>}
      {musicError && <p role="alert" className="share-response-error">{musicError}</p>}
    </div>
    {proposal.backgroundMusicUrl && <MusicEmbed
      value={proposal.backgroundMusicUrl}
      started={streamMusicStarted}
      onClose={() => setStreamMusicStarted(false)}
    />}
    <div className={`proposal-letter-reveal${!romanceEntryOpened && !romanceEntryLeaving ? " is-hidden" : romanceEntryLeaving ? " is-entering" : ""}`}>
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
    </div>
    {!romanceEntryOpened && <section
      className={`proposal-unwrapping-screen${romanceEntryLeaving ? " is-opening" : ""}`}
      onAnimationEnd={(event) => {
        if (event.currentTarget === event.target && romanceEntryLeaving) {
          setRomanceEntryOpened(true);
          setRomanceEntryLeaving(false);
        }
      }}
    >
      <div className="proposal-unwrapping-stars" aria-hidden="true">✦　✧　✦</div>
      <p className="proposal-question-eyebrow">A MOMENT MADE FOR YOU</p>
      <h1><span>{proposal.recipientName || "You"},</span><span>this one’s just for you</span></h1>
      <p>{proposal.senderName || "Someone special"} wanted to get this just right. Open it to uncover the surprise.</p>
      <button type="button" onClick={() => setRomanceEntryLeaving(true)}>Unwrap it <span aria-hidden="true">💝</span></button>
    </section>}
    {questionOpen && createPortal(<div className={`proposal-question-overlay${questionClosing ? " is-closing" : ""}`} role="dialog" aria-modal="true" aria-labelledby="proposal-dialog-title">
      <section className="proposal-question-dialog">
        {!answerAccepted ? <>
          <p className="proposal-question-eyebrow">THE BIG QUESTION</p>
          <h2 id="proposal-dialog-title">{title}</h2>
          <div className="proposal-answer-arena">
            <button ref={yesButtonRef} type="button" className="proposal-answer-yes" onClick={() => void acceptProposal()} disabled={answerBusy}>{answerBusy ? "One moment…" : yesButtonLabel}</button>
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
      {!answerAccepted && <button
        ref={noButtonRef}
        type="button"
        className="proposal-answer-no"
        style={noButtonPosition ? { left: noButtonPosition.left, top: noButtonPosition.top } : { visibility: "hidden" }}
        aria-describedby="proposal-dialog-title"
        onPointerDown={(event) => {
          event.preventDefault();
          noButtonPointerHandledRef.current = true;
          dodgeNoButton(event.pointerType);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            void declineProposal();
          }
        }}
        onClick={(event) => {
          event.preventDefault();
          if (!noButtonPointerHandledRef.current) dodgeNoButton("mouse");
          noButtonPointerHandledRef.current = false;
        }}
        disabled={answerBusy}
      >No, I’m sorry</button>}
    </div>, document.body)}
    {showHappyPage && createPortal(<main className="proposal-happy-page" role="status">
      <div className="proposal-happy-sparkles" aria-hidden="true">💖　✨　🌹　✨　💖</div>
      <p className="proposal-question-eyebrow">A YES I’LL NEVER FORGET</p>
      <h1>You’ve made me the happiest guy on earth right now</h1>
      <p className="proposal-happy-message">And I’ll make sure you’re the happiest princess on earth too.</p>
      <p className="proposal-happy-signature">With all my love,<br /><strong>{proposal.senderName}</strong></p>
      <button type="button" className="proposal-open-question" onClick={openConversation}>Open our conversation</button>
    </main>, document.body)}
    {chatOpen && (preview
      ? createPortal(<ProposalChatPreview recipientName={proposal.recipientName} senderName={proposal.senderName} onClose={() => setChatOpen(false)} />, document.body)
      : <LiveChatPanel proposal={proposal} role="recipient" onClose={() => setChatOpen(false)} />)}
    {!preview && <a className="share-home-link" href="/">Just us</a>}
  </main>;

  if (experienceType === "apology") return <main className="share-template share-apology-celestial" style={colors}>
    {proposal.backgroundMusic && <audio ref={audioRef} src={proposal.backgroundMusic} loop preload="none" />}
    <div className="apology-celestial-sky" aria-hidden="true">
      <span className="apology-celestial-moon" />
      <span className="apology-celestial-star apology-celestial-star-one">✦</span>
      <span className="apology-celestial-star apology-celestial-star-two">✧</span>
      <span className="apology-celestial-star apology-celestial-star-three">✧</span>
      <span className="apology-celestial-star apology-celestial-star-four">✦</span>
    </div>
    <div className="apology-celestial-topline">
      <span>A PRIVATE NOTE</span>
      {proposal.backgroundMusic && <button type="button" className="share-music-button" onClick={() => void playMusic()}>{musicOn ? "Pause music" : "Play music"}</button>}
      {musicError && <p role="alert" className="share-response-error">{musicError}</p>}
    </div>
    {proposal.backgroundMusicUrl && <MusicEmbed
      value={proposal.backgroundMusicUrl}
      started={streamMusicStarted}
      onClose={() => setStreamMusicStarted(false)}
    />}
    {!entered ? <section className="apology-celestial-gate">
      <span className="apology-celestial-orbit" aria-hidden="true"><span>✦</span></span>
      <p className="share-eyebrow">A QUIET MOMENT UNDER THE STARS</p>
      <h1>A note from the heart</h1>
      <p className="apology-celestial-recipient">For {proposal.recipientName || "you"}</p>
      <p className="apology-celestial-gate-copy">Whenever you’re ready, there are a few words waiting for you.</p>
      <button type="button" className="apology-celestial-open" onClick={() => setEntered(true)}>Read the note <span aria-hidden="true">→</span></button>
      <p className="apology-celestial-sender">Sent with care by {proposal.senderName || "someone who cares"}</p>
    </section> : <div className="apology-celestial-content">
      <article className="apology-celestial-letter">
        <p className="share-eyebrow">WORDS UNDER THE SAME SKY</p>
        <h1>{title}</h1>
        {description && <p className="apology-celestial-description">{description}</p>}
        {message && <p className="apology-celestial-message">{message}</p>}
        {photos.length > 0 && <Photos proposal={proposal} />}
        {proposal.voiceRecordingUrl && <div className="recipient-voice"><span><Music2 size={17} /></span><div><strong>A voice note, if you’d like to hear it</strong><audio controls preload="metadata" src={proposal.voiceRecordingUrl}>Audio playback is not supported in this browser.</audio></div></div>}
        {proposal.videoUrl && <video className="recipient-video" controls playsInline preload="metadata" src={proposal.videoUrl}>Video playback is not supported in this browser.</video>}
        <div className="apology-celestial-divider" aria-hidden="true"><span />✦<span /></div>
        <p className="apology-celestial-closing">{proposal.congratulatoryMessage}</p>
        <p className="apology-celestial-signature">{proposal.signature}<br /><strong>{proposal.senderName}</strong></p>
        <section className="apology-celestial-response">
          <p className="share-eyebrow">YOUR FEELINGS COME FIRST</p>
          <p>Take all the time you need. You don’t owe an immediate answer.</p>
          <ResponsePanel proposal={proposal} preview={preview} breakup={false} />
        </section>
      </article>
    </div>}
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
  const musicStartedRef = useRef(false);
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
  useEffect(() => {
    musicStartedRef.current = false;
    if (preview || breakup || !proposal.backgroundMusic) return;
    const startOnFirstInteraction = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(".share-music-button")) return;
      if (musicStartedRef.current || !audioRef.current) return;
      musicStartedRef.current = true;
      void audioRef.current.play().then(() => {
        setMusicOn(true);
        setMusicError("");
      }).catch((reason: unknown) => {
        musicStartedRef.current = false;
        setMusicOn(false);
        setMusicError(reason instanceof Error && reason.name === "NotAllowedError"
          ? "Tap Play music to start the song."
          : "Music could not be played. Try the music control again.");
      });
    };
    document.addEventListener("pointerdown", startOnFirstInteraction, { capture: true, once: true });
    document.addEventListener("keydown", startOnFirstInteraction, { capture: true, once: true });
    return () => {
      document.removeEventListener("pointerdown", startOnFirstInteraction, true);
      document.removeEventListener("keydown", startOnFirstInteraction, true);
    };
  }, [preview, breakup, proposal.backgroundMusic]);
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
