import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Heart, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { themes, type Proposal } from "./types";
import { recordYes } from "./services";

type Props = { proposal: Proposal; preview?: boolean };
const playful = ["Are you really sure?", "Think about it again…", "That button seems shy."];

export default function ProposalExperience({ proposal, preview = false }: Props) {
  const [accepted, setAccepted] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [musicOn, setMusicOn] = useState(false);
  const [error, setError] = useState("");
  const areaRef = useRef<HTMLDivElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);
  const yesRef = useRef<HTMLButtonElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    setAccepted(false);
    setAttempts(0);
    setPosition(null);
  }, [proposal.id, proposal.slug]);
  useEffect(() => {
    const resetPosition = () => setPosition(null);
    window.addEventListener("resize", resetPosition);
    return () => window.removeEventListener("resize", resetPosition);
  }, []);

  const moveNo = () => {
    if (!proposal.settings?.movingNo || accepted || !areaRef.current || !noRef.current) return;
    const area = areaRef.current.getBoundingClientRect();
    const button = noRef.current.getBoundingClientRect();
    const yes = yesRef.current?.getBoundingClientRect();
    const maxLeft = Math.max(0, area.width - button.width);
    const maxTop = Math.max(0, area.height - button.height);
    let next = { left: 0, top: 0 };
    for (let i = 0; i < 20; i += 1) {
      next = { left: Math.random() * maxLeft, top: Math.random() * maxTop };
      const overlapsYes = yes && next.left < yes.right - area.left && next.left + button.width > yes.left - area.left &&
        next.top < yes.bottom - area.top && next.top + button.height > yes.top - area.top;
      if (!overlapsYes) break;
    }
    setPosition(next);
    const count = attempts + 1;
    setAttempts(count);
    setMessage(proposal.settings?.playfulMessages ? playful[Math.min(count - 1, playful.length - 1)] : "");
  };

  const accept = async () => {
    if (busy || accepted) return;
    setBusy(true);
    if (proposal.settings?.musicAfterYes && proposal.backgroundMusic && audioRef.current) {
      try { await audioRef.current.play(); setMusicOn(true); } catch { setMusicOn(false); }
    }
    if (!preview && proposal.slug) {
      try { await recordYes(proposal.slug); }
      catch (reason) {
        audioRef.current?.pause();
        setMusicOn(false);
        setError(reason instanceof Error ? "Your yes is lovely, but we couldn’t save it just yet. Please try once more." : "We couldn’t save your response. Please try again.");
        setBusy(false);
        return;
      }
    }
    setAccepted(true);
    setBusy(false);
  };

  const playAgain = () => { setAccepted(false); setAttempts(0); setPosition(null); setMessage(""); setError(""); };
  const toggleMusic = async () => {
    if (!audioRef.current) return;
    if (musicOn) { audioRef.current.pause(); setMusicOn(false); return; }
    try { await audioRef.current.play(); setMusicOn(true); }
    catch { setError("Tap the music control once more to start playback."); }
  };
  const theme = `experience theme-${proposal.themeId || "classic"}${accepted ? " is-celebrating" : ""}`;
  const personalImage = proposal.coupleImage || proposal.backgroundImage;
  const image = personalImage || themes.find((item) => item.id === proposal.themeId)?.image;

  return (
    <main className={theme} style={image ? { backgroundImage: `linear-gradient(180deg,rgba(27,17,20,.14),rgba(27,17,20,.60)),url("${image}")` } : undefined}>
      <div className="experience-wash" />
      {accepted && proposal.settings?.confetti && <div className="confetti" aria-hidden="true">{Array.from({ length: 42 }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</div>}
      <Link to={preview ? "#" : "/"} className="experience-exit" onClick={preview ? (event) => event.preventDefault() : undefined} aria-label="Close experience"><span>Close</span><ArrowUpRight size={16} /></Link>
      {proposal.backgroundMusic && <><audio ref={audioRef} src={proposal.backgroundMusic} loop preload="none" /><button className="music-toggle" onClick={() => void toggleMusic()} aria-label={musicOn ? "Pause music" : "Play music"} title={musicOn ? "Pause music" : "Play music"}>
        {musicOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
      </button></>}
      {accepted && proposal.settings?.floatingHearts && <div className="floating-hearts" aria-hidden="true">{Array.from({ length: 7 }, (_, i) => <Heart key={i} size={14 + i % 3 * 5} fill="currentColor" style={{ "--i": i } as CSSProperties} />)}</div>}
      {accepted ? (
        <section className="experience-content celebration" aria-live="polite">
          <div className="celebration-heart"><Heart size={25} fill="currentColor" /></div>
          <p className="experience-kicker">A little moment, forever yours</p>
          <h1>{proposal.congratulatoryHeading}</h1>
          {personalImage && <img className="celebration-photo" src={personalImage} alt="" />}
          <p className="celebration-copy">{proposal.congratulatoryMessage}</p>
          <p className="signature">{proposal.signature}<br /><strong>{proposal.senderName}</strong></p>
          <button className="replay-button" onClick={playAgain}><RotateCcw size={15} /> Relive the moment</button>
        </section>
      ) : (
        <section className="experience-content proposal-card">
          <span className="experience-flower" aria-hidden="true">✳</span>
          <p className="experience-kicker">A question from {proposal.senderName || "someone special"}</p>
          <h1>Hey, {proposal.recipientName || "you"}<span className="headline-comma">.</span></h1>
          <p className="experience-intro">{proposal.introductionMessage}</p>
          <div className="experience-divider"><span /><Heart size={14} fill="currentColor" /><span /></div>
          <h2>{proposal.proposalQuestion}</h2>
          <div className="choice-area" ref={areaRef}>
            <button ref={yesRef} className="choice-yes" onClick={accept} disabled={busy}>{busy ? "One moment…" : proposal.yesButtonText || "Yes, absolutely!"}</button>
            <button ref={noRef} className="choice-no" onPointerEnter={moveNo} onPointerDown={(event) => { if (event.pointerType === "touch") { event.preventDefault(); moveNo(); } }} onClick={moveNo} style={position ? { left: position.left, top: position.top, right: "auto", bottom: "auto" } : undefined}>{proposal.noButtonText || "Not right now"}</button>
          </div>
          <p className="playful-message" aria-live="polite">{message}</p>
          {error && <p className="experience-error" role="alert">{error}</p>}
          <p className="experience-footer">Made with care, just for you <span>·</span> {proposal.senderName}</p>
        </section>
      )}
    </main>
  );
}
