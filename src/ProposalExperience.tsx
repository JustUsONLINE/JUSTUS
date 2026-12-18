import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Heart, MessageCircle, Music2, RotateCcw, Volume2, VolumeX } from "lucide-react";
import type { ExperienceType, Proposal } from "./types";
import { recordExperienceResponse, recordYes } from "./services";
import { LiveChatPanel } from "./LiveChat";

type Props = { proposal: Proposal; preview?: boolean };
const recipientResponses: Record<Exclude<ExperienceType, "romance" | "page">, { id: string; label: string }[]> = {
  apology: [{ id: "hear-you", label: "I hear you" }, { id: "need-time", label: "I need time" }, { id: "talk", label: "I’d like to talk" }],
  closure: [{ id: "acknowledge", label: "I’ve read this" }, { id: "talk", label: "I’d like to talk" }, { id: "need-time", label: "I need time" }, { id: "no-contact", label: "Please don’t contact me" }],
};
const flowerAssets = ["/images/petals.png", "/images/pink-1.png", "/images/pink-2.png", "/images/pink-3.png"];
const letterFlowerAssets = ["/images/pink-1.png", "/images/pink-2.png", "/images/pink-3.png"];

export default function ProposalExperience({ proposal, preview = false }: Props) {
  const [opened, setOpened] = useState(false);
  const [envelopeOpen, setEnvelopeOpen] = useState(false);
  const [envelopeAnimating, setEnvelopeAnimating] = useState(false);
  const [revealStep, setRevealStep] = useState(2);
  const [accepted, setAccepted] = useState(false);
  const [response, setResponse] = useState("");
  const [noButtonBounce, setNoButtonBounce] = useState<"a" | "b" | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [musicOn, setMusicOn] = useState(false);
  const [musicNeedsGesture, setMusicNeedsGesture] = useState(false);
  const [error, setError] = useState("");
  const audioRef = useRef<HTMLAudioElement>(null);
  const firstInteractionUsedRef = useRef(false);
  const envelopeTimerRef = useRef<number | null>(null);
  const experienceType = proposal.experienceType || "romance";

  const startMusic = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      audio.volume = 0.22;
      await audio.play();
      setMusicOn(true);
      setMusicNeedsGesture(false);
    } catch (reason) {
      setMusicOn(false);
      if (reason instanceof DOMException && reason.name === "NotAllowedError") {
        setMusicNeedsGesture(true);
      } else {
        setError("The song couldn’t be played. Try the music control again.");
      }
    }
  }, []);

  useEffect(() => {
    if (envelopeTimerRef.current !== null) window.clearTimeout(envelopeTimerRef.current);
    envelopeTimerRef.current = null;
    setEnvelopeOpen(false);
    setEnvelopeAnimating(false);
    setOpened(false);
    setRevealStep(2);
    setAccepted(false);
    setResponse("");
    setNoButtonBounce(null);
    setChatOpen(false);
    setMusicOn(false);
    setMusicNeedsGesture(false);
    setError("");
    return () => {
      if (envelopeTimerRef.current !== null) window.clearTimeout(envelopeTimerRef.current);
    };
  }, [proposal.id, proposal.slug]);

  const startMusicOnFirstInteraction = () => {
    if (firstInteractionUsedRef.current) return;
    firstInteractionUsedRef.current = true;
    if (!preview && proposal.backgroundMusic && experienceType !== "closure" && !audioRef.current?.paused) return;
    if (!preview && proposal.backgroundMusic && experienceType !== "closure") void startMusic();
  };

  useEffect(() => {
    firstInteractionUsedRef.current = false;
  }, [proposal.id, proposal.slug]);

  useEffect(() => {
    if (!preview && proposal.backgroundMusic && experienceType !== "closure") {
    void startMusic();
    }
  }, [proposal.id, proposal.slug, proposal.backgroundMusic, preview, experienceType, startMusic]);

  useEffect(() => {
    if (preview || !proposal.backgroundMusic || experienceType === "closure" || !("mediaSession" in navigator)) return;
    const mediaSession = navigator.mediaSession;
    mediaSession.metadata = new MediaMetadata({
    title: proposal.title || `A moment for ${proposal.recipientName || "you"}`,
    artist: proposal.senderName || "Just us",
    album: "Just us",
    });
    mediaSession.setActionHandler("play", () => { void startMusic(); });
    mediaSession.setActionHandler("pause", () => {
    audioRef.current?.pause();
    setMusicOn(false);
    });
    return () => {
    mediaSession.metadata = null;
    mediaSession.setActionHandler("play", null);
    mediaSession.setActionHandler("pause", null);
    };
  }, [proposal.backgroundMusic, proposal.recipientName, proposal.senderName, proposal.title, preview, experienceType, startMusic]);

  const accept = async () => {
    if (busy || accepted) return;
    setBusy(true);
    if (proposal.settings?.musicAfterYes && proposal.backgroundMusic) await startMusic();
    if (!preview && proposal.slug) {
      try { await recordYes(proposal.slug); }
      catch {
        audioRef.current?.pause();
        setMusicOn(false);
        setError("We couldn’t save your response. Please try again.");
        setBusy(false);
        return;
      }
    }
    setAccepted(true);
    setChatOpen(true);
    setBusy(false);
  };

  const respond = async (responseType: string) => {
    if (busy || response) return;
    setBusy(true);
    if (!preview && proposal.slug) {
      try { await recordExperienceResponse(proposal.slug, responseType); }
      catch {
        setError("We couldn’t save your response. Please try again.");
        setBusy(false);
        return;
      }
    }
    setResponse(responseType);
    setChatOpen(true);
    setBusy(false);
  };

  const playAgain = () => {
    setAccepted(false);
    setResponse("");
    setNoButtonBounce(null);
    setChatOpen(false);
    setOpened(false);
    setEnvelopeOpen(false);
    setError("");
  };

  const toggleMusic = async () => {
    if (!audioRef.current) return;
    if (musicOn) { audioRef.current.pause(); setMusicOn(false); return; }
    await startMusic();
  };

  const reveal = () => {
    if (!preview && proposal.backgroundMusic && !musicOn) void startMusic();
    setOpened(true);
    setRevealStep(experienceType !== "closure" && proposal.suspenseMode === "three-step" ? 0 : 2);
  };
  const openEnvelope = () => {
    if (envelopeAnimating || envelopeOpen) return;
    setEnvelopeAnimating(true);
    const openingDuration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 50 : 2050;
    envelopeTimerRef.current = window.setTimeout(() => {
      envelopeTimerRef.current = null;
      setEnvelopeOpen(true);
      setEnvelopeAnimating(false);
    }, openingDuration);
  };
  const continueReveal = () => setRevealStep((current) => Math.min(current + 1, 2));
  const theme = `experience experience-${experienceType}${accepted ? " is-celebrating" : ""}`;
  const personalImage = experienceType === "closure" ? undefined : proposal.coupleImage || proposal.backgroundImage;
  const recipientMessage = experienceType === "romance" && response === "no"
    ? "Thank you for being honest. There’s no pressure—thank you for telling me how you feel."
    : experienceType === "apology"
    ? "Thank you for sharing how you feel."
    : "Thank you for taking a moment to read this.";

  if (experienceType === "page") return <PageRecipientExperience proposal={proposal} />;

  return (
    <main className={theme} onPointerDownCapture={startMusicOnFirstInteraction} onKeyDownCapture={startMusicOnFirstInteraction}>
      <div className="experience-wash" />
      <div className="romantic-flowers" aria-hidden="true">{Array.from({ length: 16 }, (_, index) => <span key={index} style={{ "--flower-index": index } as CSSProperties}><img src={flowerAssets[index % flowerAssets.length]} alt="" /></span>)}</div>
      {accepted && experienceType === "romance" && proposal.settings?.confetti && <div className="confetti" aria-hidden="true">{Array.from({ length: 42 }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</div>}
      {preview && <Link to="#" className="experience-exit" onClick={(event) => event.preventDefault()} aria-label="Close experience"><span>Close</span><ArrowUpRight size={16} /></Link>}
      {proposal.backgroundMusic && experienceType !== "closure" && <><audio ref={audioRef} src={proposal.backgroundMusic} loop preload={preview ? "none" : "auto"} onPlay={() => setMusicOn(true)} onPause={() => setMusicOn(false)} /><button className={`music-toggle${musicNeedsGesture ? " music-toggle-prompt" : ""}`} onClick={() => void toggleMusic()} aria-label={musicOn ? "Pause music" : "Play music"} title={musicOn ? "Pause music" : "Play music"}>
        {musicOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
        {musicNeedsGesture && <span>Tap to play music</span>}
      </button></>}
      {accepted && proposal.settings?.floatingHearts && <div className="floating-hearts" aria-hidden="true">{Array.from({ length: 7 }, (_, i) => <Heart key={i} size={14 + i % 3 * 5} fill="currentColor" style={{ "--i": i } as CSSProperties} />)}</div>}
      {!opened && !envelopeOpen ? (
        <section className="envelope-scene" aria-label="A letter for you">
          <button type="button" className={`romantic-envelope${envelopeAnimating ? " opening" : ""}`} onClick={openEnvelope} aria-label="Tap to open your letter" disabled={envelopeAnimating}>
            <span className="envelope-letter-preview"><span>For {proposal.recipientName || "you"}<Heart size={24} fill="currentColor" /></span></span>
            <span className="envelope-wax-seal" aria-hidden="true">J</span>
            <img className="envelope-art" src="/images/envelope.png" alt="" />
            <span className="envelope-hint">{envelopeAnimating ? "Opening…" : "Tap to open"}</span>
          </button>
        </section>
      ) : !opened ? (
        <section className="experience-content letter-cover">
          <div className="template-signature">JUST FOR YOU</div>
          <p className="experience-kicker">{experienceType === "romance" ? "THE MOMENT IS YOURS" : experienceType === "apology" ? "A NOTE FROM THE HEART" : "A MESSAGE WITH CARE"} · {proposal.senderName || "someone special"}</p>
          <span className="letter-love-emojis" aria-hidden="true">💕　🌸　💌　🌷</span>
          <h1>For {proposal.recipientName || "you"}.</h1>
          <p className="experience-intro">{proposal.introductionMessage || (experienceType === "romance" ? "A little moment, made just for you." : "A personal message, sent with care.")}</p>
          {proposal.title && <p className="letter-title">{proposal.title}</p>}
          <button className="open-letter-button" onClick={reveal}><span>See your surprise</span><ArrowRight size={17} /></button>
          <div className="letter-cover-flowers" aria-hidden="true">{letterFlowerAssets.map((asset, index) => <img key={asset} className={`letter-cover-flower flower-${index + 1}`} src={asset} alt="" />)}</div>
        </section>
      ) : revealStep < 2 ? (
        <section className="experience-content suspense-card" key={`suspense-${revealStep}`} aria-live="polite">
          <div className="template-signature">JUST FOR YOU</div>
          <p className="experience-kicker">A moment, just for you</p>
          <h1>{revealStep === 0
            ? experienceType === "closure" ? "Take a quiet moment." : "Someone has something for you."
            : experienceType === "apology" ? "There’s something they want you to hear."
              : experienceType === "closure" ? "A personal message is waiting."
                : "There’s something they’ve wanted to share."}</h1>
          <p className="experience-intro">{revealStep === 0
            ? "This was made with care. Continue whenever you’re ready."
            : "Take your time. You can close this whenever you like."}</p>
          <button className="open-letter-button" onClick={continueReveal}>
            <span>{revealStep === 0 ? "Continue" : "Reveal my message"}</span><ArrowRight size={17} />
          </button>
          <p className="suspense-progress">A little build-up · {revealStep + 1} of 2</p>
        </section>
      ) : accepted || response ? (
        <section className="experience-content celebration" aria-live="polite">
          <div className="celebration-heart"><Heart size={25} fill="currentColor" /></div>
          <p className="experience-kicker">{response === "no" ? "Thank you for being honest" : experienceType === "romance" ? "A little moment, forever yours" : "Received with care"}</p>
          <h1>{response ? "Thank you." : proposal.congratulatoryHeading}</h1>
          {personalImage && <img className="celebration-photo" src={personalImage} alt="" />}
          <p className="celebration-copy">{response ? recipientMessage : proposal.congratulatoryMessage}</p>
          <p className="signature">{proposal.signature}<br /><strong>{proposal.senderName}</strong></p>
          {!preview && <button type="button" className="open-chat-button" onClick={() => setChatOpen(true)}><MessageCircle size={17} /> Continue with a heart-to-heart</button>}
          {experienceType === "romance" && <button className="replay-button" onClick={playAgain}><RotateCcw size={15} /> Relive the moment</button>}
          {!preview && chatOpen && <LiveChatPanel proposal={proposal} role="recipient" onClose={() => setChatOpen(false)} />}
        </section>
      ) : (
        <section className="experience-content proposal-card" key={`${proposal.id}-${opened}`}>
          <span className="experience-flower" aria-hidden="true"><Heart size={18} fill="currentColor" /></span>
          <p className="experience-kicker">{experienceType === "romance" ? `A question from ${proposal.senderName || "someone special"}` : `A message from ${proposal.senderName || "someone special"}`}</p>
          <h1 className="proposal-recipient-title">Hey, {proposal.recipientName || "you"}<span className="headline-comma">.</span></h1>
          <p className="experience-intro proposal-intro">{proposal.introductionMessage}</p>
          {proposal.voiceRecordingUrl && <div className="recipient-voice"><span><Music2 size={17} /></span><div><strong>A voice note, just for you</strong><audio controls preload="metadata" src={proposal.voiceRecordingUrl}>Audio playback is not supported in this browser.</audio></div></div>}
          {proposal.videoUrl && <video className="recipient-video" controls playsInline preload="metadata" src={proposal.videoUrl}>Video playback is not supported in this browser.</video>}
          <div className="experience-divider proposal-divider"><span /><Heart size={14} fill="currentColor" /><span /></div>
          <h2 className="proposal-question">{proposal.proposalQuestion}</h2>
          {experienceType !== "romance" && <p className="experience-closing">{proposal.congratulatoryMessage}</p>}
          {experienceType === "romance" ? <div className="choice-area">
            <button className="choice-yes" onClick={accept} disabled={busy}>{busy ? "One moment…" : proposal.yesButtonText || "Yes, absolutely!"}</button>
            <button
              className={`choice-no${noButtonBounce ? ` is-bouncing-${noButtonBounce}` : ""}`}
              onPointerEnter={() => {
                if (window.matchMedia("(hover: hover)").matches) {
                  setNoButtonBounce((current) => current === "a" ? "b" : "a");
                }
              }}
              onPointerDown={() => setNoButtonBounce((current) => current === "a" ? "b" : "a")}
              onClick={(event) => { event.preventDefault(); event.stopPropagation(); }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setNoButtonBounce((current) => current === "a" ? "b" : "a");
                }
              }}
              disabled={busy}
              aria-label={`${proposal.noButtonText || "Not right now"}. Bounces away when tapped.`}
            >{proposal.noButtonText || "Not right now"}</button>
          </div> : <div className="recipient-responses">{recipientResponses[experienceType].map((item) => <button key={item.id} onClick={() => void respond(item.id)} disabled={busy}>{item.label}<ArrowRight size={15} /></button>)}</div>}
          {error && <p className="experience-error" role="alert">{error}</p>}
          {experienceType === "romance" && <p className="experience-footer">Made with care, just for you <span>·</span> {proposal.senderName}</p>}
        </section>
      )}
    </main>
  );
}

function PageRecipientExperience({ proposal }: { proposal: Proposal }) {
  return <main className="standalone-page">
    <article className="page-profile">
      <div className="page-cover" aria-label="Page cover photo">
        {proposal.backgroundImage && <img src={proposal.backgroundImage} alt="" />}
      </div>
      <section className="page-copy">
        <h1>{proposal.pageHeading || "A little note for you"}</h1>
        <p className="page-body">{proposal.pageBody}</p>
      </section>
    </article>
  </main>;
}
