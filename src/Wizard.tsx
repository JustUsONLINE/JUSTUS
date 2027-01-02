import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ArrowLeft, ArrowRight, Check, ImagePlus, Link2, LoaderCircle, Music2, Smartphone, Monitor, Upload, Video } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { ExperienceType, Proposal, ShareTemplateId } from "./types";
import { emptyProposal, getProposalPartnerRole } from "./types";
import { fetchProposals, saveProposal, uploadProposalImage, uploadProposalGalleryImage, uploadProposalMusic, uploadProposalVoice, uploadProposalVideo, publishProposal } from "./services";
import { auth } from "./firebase";
import ProposalExperience from "./ProposalExperience";
import VoiceRecorder from "./VoiceRecorder";

function contrastRatio(foreground: string, background: string) {
  const luminance = (color: string) => {
    const channels = color.match(/[0-9a-f]{2}/gi)?.map((value) => parseInt(value, 16) / 255) || [0, 0, 0];
    const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}
function withTimeout<T>(operation: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timeout: number;
  return Promise.race([
    operation,
    new Promise<T>((_, reject) => {
      timeout = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    }),
  ]).finally(() => window.clearTimeout(timeout));
}
function validateMusicLink(value: string) {
  if (!value.trim()) return "";
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (url.protocol !== "https:") return "Use a secure https:// link from Spotify, Audiomack, or Apple Music.";
    if (host === "open.spotify.com") {
      const parts = url.pathname.split("/").filter(Boolean).filter((part) => !part.startsWith("intl-"));
      if (["track", "album", "playlist", "episode", "show"].includes(parts[0]) && parts[1]) return "";
    }
    if (host === "music.apple.com" && /^\/[a-z]{2}\/(album|playlist|music-video|station)\/[^/]+\/[a-z0-9._-]+(?:\/|$)/i.test(url.pathname)) return "";
    if (host === "audiomack.com") {
      const parts = url.pathname.split("/").filter(Boolean);
      if ((parts[0] === "embed" && parts[1] === "song" && parts[2] && parts[3])
        || (parts[0] && parts[1] === "song" && parts[2])) return "";
    }
  } catch {
    return "Enter a full music link, including https://.";
  }
  return "Use a Spotify, Audiomack, or Apple Music song, album, or playlist link.";
}
type Props = { userId: string; userName: string; experienceType?: ExperienceType };

export default function Wizard({ userId, userName, experienceType = "romance" }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [proposal, setProposal] = useState<Proposal>(() => emptyProposal(userId, experienceType));
  const [partnerSelectionComplete, setPartnerSelectionComplete] = useState(Boolean(id) || experienceType !== "romance");
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [savingStage, setSavingStage] = useState("");
  const [error, setError] = useState("");
  const [needsPlan, setNeedsPlan] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [galleryPhotos, setGalleryPhotos] = useState<File[]>([]);
  const [galleryPhotoPreviews, setGalleryPhotoPreviews] = useState<string[]>([]);
  const [music, setMusic] = useState<File | null>(null);
  const [musicLinkInput, setMusicLinkInput] = useState("");
  const [musicLinkError, setMusicLinkError] = useState("");
  const [voice, setVoice] = useState<Blob | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState("");
  const [device, setDevice] = useState<"mobile" | "desktop">("mobile");
  const history = useRef<Proposal[]>([]);
  const redoHistory = useRef<Proposal[]>([]);
  const [historyVersion, setHistoryVersion] = useState(0);
  const isRomance = (proposal.experienceType || experienceType) === "romance";
  const isApology = (proposal.experienceType || experienceType) === "apology";
  const isClosure = (proposal.experienceType || experienceType) === "closure";
  const isPage = (proposal.experienceType || experienceType) === "page";
  const isBirthday = (proposal.experienceType || experienceType) === "birthday";
  const hasRecipientPrompts = isRomance || isApology || isClosure;
  const returnTo = isApology ? "/apologies" : (proposal.experienceType || experienceType) === "closure" ? "/breakup" : isPage ? "/pages" : isBirthday ? "/birthdays" : "/dashboard";
  const previewStep = 3;
  const steps = ["The basics", "Your words", "Personal touches", "Preview"];
  const textContrast = contrastRatio(proposal.design?.text || "#3B2F33", proposal.design?.background || "#FBF5EC");

  useEffect(() => {
    const urls = galleryPhotos.map((file) => URL.createObjectURL(file));
    setGalleryPhotoPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [galleryPhotos]);

  useEffect(() => {
    if (!id) {
      setProposal({ ...emptyProposal(userId, experienceType), senderName: userName || (experienceType === "page" ? "Someone" : "") });
      setPartnerSelectionComplete(experienceType !== "romance");
      setMusicLinkInput("");
      setMusicLinkError("");
      return;
    }
    let active = true;
    fetchProposals(userId).then((list) => {
      const found = list.find((item) => item.id === id);
      if (active && found) {
        const defaults = emptyProposal(userId, "romance");
        const experienceDefaults = emptyProposal(userId, found.experienceType || "romance");
        const oldDefaultMessage = "Every ordinary day became my favourite once you were in it. I want all the rest of them with you. Will you marry me? 💍🌹";
        const isRomanceProposal = (found.experienceType || "romance") === "romance";
        const hasGeneratedRomanceTitle = isRomanceProposal
          && found.proposalQuestion === defaults.proposalQuestion
          && (/^A note for /i.test(found.title || "")
            || found.title === defaults.proposalQuestion
            || found.title === "A Special Moment I've been waiting for");
        setProposal({
          ...found,
          ...(!found.proposalPrompts ? { proposalPrompts: experienceDefaults.proposalPrompts } : {}),
          ...(isRomanceProposal && found.introductionMessage === oldDefaultMessage ? { introductionMessage: defaults.introductionMessage } : {}),
          ...(hasGeneratedRomanceTitle ? { title: defaults.title } : {}),
        });
        setMusicLinkInput(found.backgroundMusicUrl || "");
        setPartnerSelectionComplete(true);
      }
      if (active && !found) setError("We couldn’t find that experience in your account.");
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load this proposal."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, userId, userName, experienceType]);

  const commitProposal = (next: Proposal) => {
    history.current = [...history.current.slice(-39), proposal];
    redoHistory.current = [];
    setProposal(next);
    setHistoryVersion((version) => version + 1);
  };
  const undo = () => {
    const previous = history.current.pop();
    if (!previous) return;
    redoHistory.current.push(proposal);
    setProposal(previous);
    setHistoryVersion((version) => version + 1);
  };
  const redo = () => {
    const next = redoHistory.current.pop();
    if (!next) return;
    history.current.push(proposal);
    setProposal(next);
    setHistoryVersion((version) => version + 1);
  };
  const set = <K extends keyof Proposal>(key: K, value: Proposal[K]) => commitProposal({
    ...proposal, [key]: value, updatedAt: Date.now(),
    ...(key === "proposalQuestion" && !proposal.title ? { title: value as string } : {}),
  });
  const setField = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = event.target;
    commitProposal({ ...proposal, [name]: value, updatedAt: Date.now(), ...(name === "recipientName" && !proposal.title ? { title: `A note for ${value}` } : {}) });
  };
  const switchTemplate = (templateId: ShareTemplateId) => {
    const nextDesign = templateId === "premiere-night"
      ? { palette: "Midnight" as const, background: "#1B0F1A", accent: "#E8829B", text: "#F3DDB3", headingFont: "DM Serif Display", bodyFont: "Inter" }
      : templateId === "pressed-petals"
        ? { palette: "Rose Garden" as const, background: "#FBF5EC", accent: "#E9B7BD", text: "#3B2F33", headingFont: "Cormorant Garamond", bodyFont: "Nunito" }
        : { palette: "Lavender" as const, background: "#FFFDF8", accent: "#B9A7D6", text: "#3B2F33", headingFont: "Playfair Display", bodyFont: "Nunito" };
    commitProposal({ ...proposal, templateId, design: { ...proposal.design!, ...nextDesign }, updatedAt: Date.now() });
  };
  const switchOccasion = (nextType: ExperienceType) => {
    const currentType = proposal.experienceType || experienceType;
    if (nextType === currentType || nextType === "page") return;
    const currentDefaults = emptyProposal(userId, currentType);
    const nextDefaults = emptyProposal(userId, nextType);
    const textFields = ["title", "proposalQuestion", "introductionMessage", "description", "congratulatoryHeading", "congratulatoryMessage", "signature", "yesButtonText", "noButtonText"] as const;
    const preservedWords = Object.fromEntries(textFields
      .filter((key) => proposal[key] !== currentDefaults[key] && proposal[key] !== "")
      .map((key) => [key, proposal[key]]));
    const wordsToReplace = textFields.filter((key) => proposal[key] !== currentDefaults[key] && proposal[key] !== "" && nextDefaults[key] !== proposal[key]);
    if (wordsToReplace.length && !window.confirm("You’ve edited some words. Keep them while changing the occasion? Your photos and wording will stay as they are.")) return;
    commitProposal({
      ...nextDefaults,
      ...proposal,
      ...preservedWords,
      experienceType: nextType,
      responseButtons: nextDefaults.responseButtons,
      proposalPrompts: nextType === "romance" ? proposal.proposalPrompts || nextDefaults.proposalPrompts : nextDefaults.proposalPrompts,
      design: proposal.design,
      updatedAt: Date.now(),
    });
  };
  const setDesign = <K extends keyof NonNullable<Proposal["design"]>>(key: K, value: NonNullable<Proposal["design"]>[K]) => {
    commitProposal({ ...proposal, design: { ...proposal.design!, [key]: value }, updatedAt: Date.now() });
  };
  const save = async (publish = false) => {
    if (!auth?.currentUser) { setError("Please sign in again to continue."); return; }
    const linkError = validateMusicLink(musicLinkInput);
    if (linkError) {
      setMusicLinkError(linkError);
      setError("Fix the music link before saving.");
      return;
    }
    const setProgress = (stage: string) => setSavingStage(publish ? "Publishing" : stage);
    setSaving(true);
    setProgress("Saving your draft…");
    setError("");
    setNeedsPlan(false);
    try {
      let saved = await withTimeout(
        saveProposal(proposal, auth.currentUser, (id) => {
          setProposal((current) => current.id ? current : { ...current, id });
        }),
        25_000,
        "The save is taking longer than expected. Check your connection and retry. Your experience is still open here.",
      );
      if (photo) {
        setProgress("Uploading your photo…");
        const url = await uploadProposalImage(photo, userId, saved.id);
        saved = await saveProposal({ ...saved, backgroundImage: url }, auth.currentUser);
      }
      if (galleryPhotos.length) {
        setProgress("Uploading gallery photos…");
        for (const file of galleryPhotos) {
          const url = await uploadProposalGalleryImage(file, userId, saved.id);
          saved = await saveProposal({ ...saved, mediaUrls: [...new Set([...(saved.mediaUrls || []), url])] }, auth.currentUser);
          setProposal((current) => ({ ...current, mediaUrls: saved.mediaUrls }));
          setGalleryPhotos((current) => current.filter((item) => item !== file));
        }
      }
      if (music) {
        setProgress("Uploading your music…");
        const url = await uploadProposalMusic(music, userId, saved.id);
        saved = await saveProposal({ ...saved, backgroundMusic: url }, auth.currentUser);
      }
      if (voice) {
        setProgress("Uploading your voice note…");
        const url = await uploadProposalVoice(voice, userId, saved.id);
        saved = await saveProposal({ ...saved, voiceRecordingUrl: url }, auth.currentUser);
      }
      if (video) {
        setProgress("Uploading your video…");
        const url = await uploadProposalVideo(video, userId, saved.id);
        saved = await saveProposal({ ...saved, videoUrl: url }, auth.currentUser);
      }
      if (publish) {
        setProgress("Publishing");
        const result = await publishProposal(saved.id, "") as { data: { slug: string } };
        const destination = saved.experienceType === "apology" ? "/apologies" : saved.experienceType === "closure" ? "/breakup" : saved.experienceType === "page" ? "/pages" : saved.experienceType === "birthday" ? "/birthdays" : "/dashboard";
        navigate(destination, { state: { notice: `Your experience is live at /p/${result.data.slug}` } });
      } else {
        const destination = saved.experienceType === "apology" ? "/apologies" : saved.experienceType === "closure" ? "/breakup" : saved.experienceType === "page" ? "/pages" : saved.experienceType === "birthday" ? "/birthdays" : "/dashboard";
        navigate(destination, { state: { notice: "Your draft is saved." } });
      }
    } catch (reason) {
      if (reason instanceof Error) {
        const code = (reason as Error & { code?: string }).code;
        if (code === "permission-denied" || code === "resource-exhausted"
          || /free (use|experience)|subscribe to manage/i.test(reason.message)) {
          setError("Your current access doesn’t include this action, or your free use for this category has already been used.");
          setNeedsPlan(true);
        } else if (code === "unavailable" || code === "network-request-failed") {
          setError("Firebase is unreachable right now. Check your connection and retry. Your experience is still open here.");
        } else {
          setError(reason.message);
        }
      } else {
        setError("Something went wrong while saving. Your experience is still open here.");
      }
    } finally { setSaving(false); setSavingStage(""); }
  };
  const onPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024) { setError("Choose a JPEG, PNG or WebP image under 8 MB."); return; }
    if (photoUrl.startsWith("blob:")) URL.revokeObjectURL(photoUrl);
    setPhoto(file); setPhotoUrl(URL.createObjectURL(file)); setError("");
  };
  const onGalleryPhotos = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.currentTarget.value = "";
    if (files.some((file) => !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8 * 1024 * 1024)) {
      setError("Choose JPEG, PNG or WebP gallery photos under 8 MB each.");
      return;
    }
    if ((proposal.mediaUrls || []).length + galleryPhotos.length + files.length > 6) {
      setError("A proposal can have up to 6 gallery photos.");
      return;
    }
    setGalleryPhotos((current) => [...current, ...files]);
    setError("");
  };
  const onMusic = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^audio\/(mpeg|mp4|wav|x-wav|ogg)$/.test(file.type) || file.size > 15 * 1024 * 1024) {
      setError("Choose an MP3, M4A, WAV or OGG audio file under 15 MB.");
      event.currentTarget.value = "";
      return;
    }
    setMusic(file);
    setMusicLinkInput("");
    setMusicLinkError("");
    commitProposal({ ...proposal, backgroundMusic: "", backgroundMusicUrl: "", updatedAt: Date.now() });
    event.currentTarget.value = "";
    setError("");
  };
  const onMusicLinkChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setMusicLinkInput(value);
    const linkError = validateMusicLink(value);
    setMusicLinkError(linkError);
    if (!linkError) {
      setMusic(null);
      commitProposal({ ...proposal, backgroundMusic: "", backgroundMusicUrl: value.trim(), updatedAt: Date.now() });
    }
    setError("");
  };
  const onVideo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^video\/(mp4|webm|quicktime)$/.test(file.type) || file.size > 50 * 1024 * 1024) {
      setError("Choose an MP4, WebM or MOV video under 50 MB.");
      return;
    }
    if (videoPreviewUrl.startsWith("blob:")) URL.revokeObjectURL(videoPreviewUrl);
    setVideo(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
    set("videoUrl", "");
    setError("");
  };

  if (loading) return <div className="center-loading"><LoaderCircle className="spin" /> Preparing your experience…</div>;
  if (isRomance && !partnerSelectionComplete) return <div className="wizard-page proposal-role-page">
    <div className="wizard-top"><button className="text-back" onClick={() => navigate(returnTo)}><ArrowLeft size={17} /> Back to experiences</button></div>
    <main className="proposal-role-screen">
      <div className="proposal-role-sparkles" aria-hidden="true">✦　✧　✦</div>
      <p className="proposal-role-eyebrow">LET’S MAKE IT PERSONAL</p>
      <h1>What are they to you?</h1>
      <p className="proposal-role-intro">Choose whichever feels right</p>
      <div className="proposal-role-options" role="group" aria-label="Choose who you are asking">
        <button type="button" className="proposal-role-option girlfriend" onClick={() => {
          commitProposal({
            ...proposal,
            relationshipType: "Incoming Girlfriend",
            proposalQuestion: "Will you be my girlfriend?",
            yesButtonText: "Yes, I will be your girlfriend 💖",
            updatedAt: Date.now(),
          });
          setPartnerSelectionComplete(true);
        }}><span aria-hidden="true">💖</span><strong>Incoming Girlfriend</strong></button>
        <button type="button" className="proposal-role-option boyfriend" onClick={() => {
          commitProposal({
            ...proposal,
            relationshipType: "Incoming Boyfriend",
            proposalQuestion: "Will you be my boyfriend?",
            yesButtonText: "Yes, I will be your boyfriend 💝",
            updatedAt: Date.now(),
          });
          setPartnerSelectionComplete(true);
        }}><span aria-hidden="true">💝</span><strong>Incoming Boyfriend</strong></button>
      </div>
    </main>
  </div>;
  const next = () => {
    if (step === 0 && (!proposal.recipientName.trim() || !proposal.senderName.trim() || !proposal.title.trim())) { setError(isPage ? "Add your name and a title for this page." : "Add a title and both names to continue."); return; }
    if (step === 1 && isPage && (!proposal.pageHeading?.trim() || !proposal.pageBody?.trim())) { setError("Add a heading and some page text to continue."); return; }
    if (step === 1 && !isPage && !proposal.proposalQuestion.trim()) { setError("Add the question you want to ask."); return; }
    setError(""); setStep((current) => Math.min(current + 1, previewStep));
  };
  const fileLabel = photo ? photo.name : proposal.backgroundImage ? "Your photo is ready" : "Choose a photo";
  const promptDescription = isRomance
    ? "Write up to three prompts they can answer before opening the envelope. Their answers stay on their device."
    : isApology
      ? "Add up to three optional questions to invite reflection. Their answers stay on their device."
      : "Add up to three optional questions. They can skip them if they would rather not respond.";
  const promptEditor = hasRecipientPrompts && <section className="proposal-prompt-builder full-field" aria-labelledby="proposal-prompt-title">
    <div><h3 id="proposal-prompt-title">{isRomance ? "A few questions for them" : isApology ? "Questions to invite reflection" : "Optional questions for them"}</h3><p>{promptDescription}</p></div>
    {(proposal.proposalPrompts || []).map((prompt, index) => <label key={index}>Question {index + 1}
      <span className="proposal-prompt-input"><input value={prompt} maxLength={120} onChange={(event) => set("proposalPrompts", (proposal.proposalPrompts || []).map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder={isRomance ? "e.g. What do you like most about me?" : "Write a question they can answer if they want to…"} /><button type="button" onClick={() => set("proposalPrompts", (proposal.proposalPrompts || []).filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove question ${index + 1}`}>Remove</button></span>
    </label>)}
    {(proposal.proposalPrompts || []).length < 3 && <button type="button" className="proposal-prompt-add" onClick={() => set("proposalPrompts", [...(proposal.proposalPrompts || []), ""])}>Add a question</button>}
  </section>;

  return (
    <div className="wizard-page">
      <div className="wizard-top"><button className="text-back" onClick={() => navigate(returnTo)}><ArrowLeft size={17} /> Back to experiences</button></div>
      <div className="wizard-shell">
        <header className="wizard-heading"><h1>{isPage ? "Make a page of your own." : isApology ? "Make it heartfelt." : isRomance ? "Make it personal." : isBirthday ? "Make their birthday special." : "Say it with care."}</h1>{!isRomance && <p>{isPage ? "A photo, a headline, and whatever you want to say." : isApology ? "A sincere message, in your own words." : isBirthday ? "A bright, personal celebration in your own words." : "A thoughtful way to share what’s on your heart."}</p>}</header>
        <div className="step-track" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((label, index) => <button key={label} onClick={() => index < step && setStep(index)} className={`step-dot ${index === step ? "active" : ""} ${index < step ? "complete" : ""}`} aria-current={index === step ? "step" : undefined}><span>{index < step ? <Check size={14} /> : index + 1}</span><small>{label}</small></button>)}
        </div>
        {error && <div className="inline-error" role="alert">{error}{needsPlan && <> <Link to="/plans">View plans</Link></>}</div>}
        <section className="wizard-panel">
          {step === 0 && <>
            <div className="section-lead"><h2>{isPage ? "Name this page." : isRomance ? "Start with the names." : isBirthday ? "Who are we celebrating?" : "Who is this for?"}</h2>{isRomance ? <p>A few details to make this just for them.</p> : !isPage && <p>{isBirthday ? "Make their birthday feel personal." : "A personal message, sent with care."}</p>}</div>
            <div className="form-grid">
              {!isPage && <label>Recipient’s name<input name="recipientName" value={proposal.recipientName} onChange={setField} placeholder="e.g. Ama" maxLength={70} autoFocus /></label>}
              <label className={isPage ? "full-field" : ""}>Your name<input name="senderName" value={proposal.senderName} onChange={setField} placeholder="e.g. David" maxLength={70} /></label>
              <label className="full-field">{isPage ? "Page title" : isRomance ? "Give this moment a name" : isBirthday ? "Give this birthday moment a name" : "Give this message a name"}<input name="title" value={proposal.title} onChange={setField} placeholder={isPage ? "e.g. A note for Maya" : isRomance ? "A Special Moment I've been waiting for" : isBirthday ? "e.g. A day to celebrate you" : isApology ? "e.g. From my heart" : "e.g. A conversation we need"} maxLength={80} required /></label>
            </div>
          </>}
          {step === 1 && <>
            <div className="section-lead"><h2>{isPage ? "Write your page." : isRomance ? "Find the words." : isApology ? "Say you’re sorry." : isBirthday ? "Write them a birthday wish." : "Share what’s true."}</h2></div>
            <div className="form-grid">
              {isPage ? <>
                <label className="full-field">Header text<input name="pageHeading" value={proposal.pageHeading || ""} onChange={setField} maxLength={100} placeholder="A little note for you" /></label>
                <label className="full-field">Page text<textarea name="pageBody" value={proposal.pageBody || ""} onChange={setField} rows={9} maxLength={6000} placeholder="Write your message here..." /></label>
              </> : isRomance ? <>
                <label className="full-field">Love Notes<textarea name="introductionMessage" value={proposal.introductionMessage} onChange={setField} rows={4} maxLength={6000} /></label>
                {promptEditor}
                <label className="full-field">The big question<input name="proposalQuestion" value={proposal.proposalQuestion} onChange={setField} maxLength={140} /></label>
                <label>Yes button<input name="yesButtonText" value={proposal.yesButtonText} onChange={setField} maxLength={50} /></label>
                <label>Celebration headline<input name="congratulatoryHeading" value={proposal.congratulatoryHeading} onChange={setField} maxLength={70} /></label>
                <label>Your sign-off<input name="signature" value={proposal.signature} onChange={setField} maxLength={70} /></label>
              </> : <>
                <label className="full-field">{isApology ? "Opening line" : "Your opening"}<input name="proposalQuestion" value={proposal.proposalQuestion} onChange={setField} maxLength={140} /></label>
                <label className="full-field">Your message<textarea name="introductionMessage" value={proposal.introductionMessage} onChange={setField} rows={5} maxLength={240} /></label>
                {promptEditor}
                <label className="full-field">Your closing note<textarea name="congratulatoryMessage" value={proposal.congratulatoryMessage} onChange={setField} rows={3} maxLength={400} /></label>
                <label>Your sign-off<input name="signature" value={proposal.signature} onChange={setField} maxLength={70} /></label>
              </>}
            </div>
          </>}
          {step === 2 && <>
            <section className="redesign-studio" aria-labelledby="redesign-title">
              <div className="section-lead"><h2 id="redesign-title">Make it yours</h2><p>{isRomance ? "Personalize your proposal and keep your own words." : isBirthday ? "Personalize this birthday moment and keep your own words." : "Choose an occasion, shape the look, and keep your own words."}</p></div>
              <div className="studio-history-actions"><button type="button" className="button-secondary" onClick={undo} disabled={!history.current.length}>Undo</button><button type="button" className="button-secondary" onClick={redo} disabled={!redoHistory.current.length}>Redo</button><button type="button" className="button-secondary" onClick={() => {
                if (!window.confirm("Reset the words and design to the selected occasion’s starting text? Your photos and names will stay.")) return;
                const defaults = emptyProposal(userId, proposal.experienceType || experienceType);
                const partnerRole = getProposalPartnerRole(proposal);
                commitProposal({ ...defaults, ...proposal, title: isRomance ? defaults.title : proposal.title, relationshipType: isRomance ? `Incoming ${partnerRole === "girlfriend" ? "Girlfriend" : "Boyfriend"}` : defaults.relationshipType, proposalQuestion: isRomance ? `Will you be my ${partnerRole}?` : defaults.proposalQuestion, proposalPrompts: defaults.proposalPrompts, yesButtonText: isRomance ? `Yes, I will be your ${partnerRole} 💖` : defaults.yesButtonText, introductionMessage: defaults.introductionMessage, description: defaults.description, signature: defaults.signature, congratulatoryHeading: defaults.congratulatoryHeading, congratulatoryMessage: defaults.congratulatoryMessage, responseButtons: defaults.responseButtons, design: defaults.design, updatedAt: Date.now() });
              }}>Reset words and design</button><span className="visually-hidden" aria-live="polite">Edit history {historyVersion}</span></div>
              {!hasRecipientPrompts && <div className="studio-control-grid">
                <label>Occasion
                  <select value={proposal.experienceType || experienceType} onChange={(event) => switchOccasion(event.target.value as ExperienceType)}>
                    <option value="romance">Proposal 💍</option><option value="apology">Apology 🤍</option><option value="birthday">Birthday 🎂</option><option value="closure">Breakup 🍂</option>
                  </select>
                </label>
                {isApology ? <label>Template<input value="Celestial Apology ✦" readOnly /></label> : <label>Template
                  <select value={proposal.templateId || "pressed-petals"} onChange={(event) => switchTemplate(event.target.value as ShareTemplateId)}>
                    <option value="premiere-night">Premiere Night 🎬🌹</option><option value="pressed-petals">Pressed Petals 💌🌸</option><option value="garden-walk">Garden Walk 🌷🦋</option>
                  </select>
                </label>}
              </div>}
              {!hasRecipientPrompts && <>
              <p className="studio-label">Colour palette</p>
              <div className="studio-palettes">{[
                ["Rose Garden", "#FBF5EC", "#E9B7BD"], ["Midnight", "#1B0F1A", "#E8829B"], ["Sage", "#F5F4ED", "#8FA68A"],
                ["Lavender", "#FFFDF8", "#B9A7D6"], ["Sunset", "#FFF5EA", "#F4B99A"],
              ].map(([name, background, accent]) => <button key={name} type="button" className={`studio-palette${proposal.design?.palette === name ? " selected" : ""}`} onClick={() => commitProposal({ ...proposal, design: { ...proposal.design!, palette: name as NonNullable<Proposal["design"]>["palette"], background, accent, text: name === "Midnight" ? "#F3DDB3" : "#3B2F33" } })}><span style={{ background, borderColor: accent }} /><span>{name}</span></button>)}</div>
              <div className="studio-control-grid studio-colour-inputs">
                <label>Background colour<input type="color" value={proposal.design?.background || "#FBF5EC"} onChange={(event) => commitProposal({ ...proposal, design: { ...proposal.design!, palette: "Custom", background: event.target.value } })} /></label>
                <label>Accent colour<input type="color" value={proposal.design?.accent || "#E9B7BD"} onChange={(event) => commitProposal({ ...proposal, design: { ...proposal.design!, palette: "Custom", accent: event.target.value } })} /></label>
                <label>Text colour<input type="color" value={proposal.design?.text || "#3B2F33"} onChange={(event) => commitProposal({ ...proposal, design: { ...proposal.design!, palette: "Custom", text: event.target.value } })} /></label>
              </div>
              <div className="studio-control-grid">
                <label>Heading and body fonts
                  <select value={proposal.design?.headingFont || "Cormorant Garamond"} onChange={(event) => {
                    const headingFont = event.target.value as NonNullable<Proposal["design"]>["headingFont"];
                    commitProposal({ ...proposal, design: { ...proposal.design!, headingFont, bodyFont: headingFont === "Cormorant Garamond" || headingFont === "Playfair Display" ? "Nunito" : "Inter" } });
                  }}>
                    <option value="DM Serif Display">DM Serif Display + Inter</option><option value="Cormorant Garamond">Cormorant Garamond + Nunito</option><option value="Playfair Display">Playfair Display + Nunito</option>
                  </select>
                </label>
                <label>Decoration
                  <select value={proposal.design?.decoration || "roses"} onChange={(event) => setDesign("decoration", event.target.value as NonNullable<Proposal["design"]>["decoration"])}>
                    <option value="petals">Petals</option><option value="roses">Roses</option><option value="leaves">Leaves</option><option value="butterflies">Butterflies</option><option value="none">None</option>
                  </select>
                </label>
                <label>Decoration amount<input type="range" min="0" max="24" value={proposal.design?.decorationCount || 0} onChange={(event) => setDesign("decorationCount", Number(event.target.value))} /></label>
              </div>
              <p className={`studio-contrast${textContrast < 4.5 ? " needs-attention" : " passes"}`} role="status">{textContrast < 4.5 ? `These colours may be difficult to read (${textContrast.toFixed(1)}:1 contrast). Choose a higher-contrast text or background colour.` : `Text contrast is ${textContrast.toFixed(1)}:1, which meets the 4.5:1 readability guideline.`}</p>
              <div className="studio-layout-controls"><strong>Sections</strong>{(proposal.design?.sections || ["episodes", "favourites", "message"]).map((section, index, sections) => <div key={section}><label><input type="checkbox" checked={!(proposal.design?.hiddenSections || []).includes(section)} onChange={(event) => setDesign("hiddenSections", event.target.checked ? (proposal.design?.hiddenSections || []).filter((item) => item !== section) : [...(proposal.design?.hiddenSections || []), section])} /> Show {section === "favourites" ? "favourite moments" : section}</label><span><button type="button" disabled={index === 0} onClick={() => setDesign("sections", sections.map((item, itemIndex) => itemIndex === index - 1 ? section : itemIndex === index ? sections[index - 1] : item))}>Move up</button><button type="button" disabled={index === sections.length - 1} onClick={() => setDesign("sections", sections.map((item, itemIndex) => itemIndex === index + 1 ? section : itemIndex === index ? sections[index + 1] : item))}>Move down</button></span></div>)}</div>
              </>}
              <div className="studio-copy-fields">
                <label>Title<input value={proposal.title} onChange={(event) => commitProposal({ ...proposal, title: event.target.value, updatedAt: Date.now() })} maxLength={80} /></label>
                <label>Main message<textarea value={proposal.introductionMessage} onChange={(event) => set("introductionMessage", event.target.value)} rows={5} maxLength={6000} /></label>
                <label>Your signature<input value={proposal.signature} onChange={(event) => set("signature", event.target.value)} maxLength={70} /></label>
              </div>
              {isBirthday && <label className="studio-toggle"><input type="checkbox" checked={proposal.birthdayCandles !== false} onChange={(event) => set("birthdayCandles", event.target.checked)} /> Add candles they can tap to blow out</label>}
              <details className="studio-live-preview" open>
                <summary>Live preview</summary>
                <div className="studio-preview-devices"><button type="button" className={device === "mobile" ? "selected" : ""} onClick={() => setDevice("mobile")}>Phone</button><button type="button" className={device === "desktop" ? "selected" : ""} onClick={() => setDevice("desktop")}>Desktop</button></div>
                <div className={`studio-preview-frame ${device}`}><ProposalExperience proposal={{ ...proposal, backgroundImage: photoUrl || proposal.backgroundImage, mediaUrls: [...(proposal.mediaUrls || []), ...galleryPhotoPreviews], videoUrl: videoPreviewUrl || proposal.videoUrl }} preview onFlowerDecorationsChange={(floralDecorations) => setDesign("floralDecorations", floralDecorations)} /></div>
              </details>
            </section>
            <div className="section-lead"><h2>{isPage ? "Choose the cover photo." : isRomance ? "A little piece of you." : "Set the scene with a photo."}</h2><p>{isPage ? "It will fade softly into the page below." : isRomance ? "Add a favorite photo, voice note, or song." : isApology ? "Add a photo, voice note or memory if it feels right." : isClosure ? "Add a photo or voice note if you’d like." : "Add a voice note if you’d like."}</p></div>
            {(isRomance || isPage || isApology || isClosure) && <><label className="upload-panel"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPhoto} /><span className="upload-icon"><ImagePlus size={22} /></span><strong>{fileLabel}</strong><small>JPEG, PNG or WebP · up to 8 MB · optimized when uploaded</small></label>
            {(photoUrl || proposal.backgroundImage) && <div className="upload-preview"><img src={photoUrl || proposal.backgroundImage} alt="Selected image preview" /><button className="button-text" onClick={() => { setPhoto(null); setPhotoUrl(""); set("backgroundImage", ""); }}>Remove photo</button></div>}</>}
            {hasRecipientPrompts && <section className="proposal-gallery-editor" aria-labelledby="proposal-gallery-title">
              <div><h3 id="proposal-gallery-title">Add photos to the gallery</h3><p>Choose up to 6 extra memories for their page. JPEG, PNG or WebP · up to 8 MB each.</p></div>
              <label className="proposal-gallery-add"><ImagePlus size={18} /> Add photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={onGalleryPhotos} /></label>
              <div className="proposal-gallery-thumbnails">
                {(proposal.mediaUrls || []).map((url, index) => <figure key={`${url}-${index}`}><img src={url} alt={`Gallery photo ${index + 1}`} /><button type="button" onClick={() => set("mediaUrls", (proposal.mediaUrls || []).filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove gallery photo ${index + 1}`}>×</button></figure>)}
                {galleryPhotoPreviews.map((url, index) => <figure key={`${url}-${index}`}><img src={url} alt={`New gallery photo ${index + 1}`} /><button type="button" onClick={() => setGalleryPhotos((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove new gallery photo ${index + 1}`}>×</button></figure>)}
              </div>
              {(proposal.mediaUrls || []).length + galleryPhotos.length >= 6 && <p className="proposal-gallery-limit">Your gallery is full. Remove a photo to add another.</p>}
            </section>}
            {!isPage && <VoiceRecorder
              existingUrl={proposal.voiceRecordingUrl}
              onRecorded={setVoice}
              onRemove={() => { setVoice(null); set("voiceRecordingUrl", ""); }}
              onError={setError}
            />}
            {!isPage && <><section className="media-upload-card video-upload-card" aria-labelledby="video-upload-title">
              <div className="media-upload-heading"><span className="media-upload-icon"><Video size={19} /></span><div><h3 id="video-upload-title">Add a little video</h3><p>A moving memory makes the moment even more personal.</p></div></div>
              <label className="media-upload-button"><input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={onVideo} /><Upload size={16} />{video?.name || (proposal.videoUrl ? "Replace video" : "Choose a video")}</label>
              <p className="media-upload-hint">MP4, WebM or MOV · up to 50 MB</p>
            </section>
            {(videoPreviewUrl || proposal.videoUrl) && <div className="upload-preview media-preview"><video controls preload="metadata" src={videoPreviewUrl || proposal.videoUrl}>Video playback is not supported in this browser.</video><button type="button" className="button-text" onClick={() => { if (videoPreviewUrl.startsWith("blob:")) URL.revokeObjectURL(videoPreviewUrl); setVideo(null); setVideoPreviewUrl(""); set("videoUrl", ""); }}>Remove video</button></div>}</>}
            {isRomance && <section className="media-upload-card soundtrack-card" aria-labelledby="soundtrack-title">
              <div className="media-upload-heading"><span className="media-upload-icon soundtrack-icon"><Music2 size={19} /></span><div><h3 id="soundtrack-title">Add a soundtrack</h3><p>Pick a song that says what words can’t.</p></div></div>
              <label className="music-link-label" htmlFor="music-link">Paste a Spotify, Audiomack, or Apple Music link</label>
              <div className={`music-link-input${musicLinkError ? " has-error" : ""}`}>
                <Link2 size={17} aria-hidden="true" />
                <input id="music-link" type="url" inputMode="url" value={musicLinkInput} onChange={onMusicLinkChange} placeholder="https://open.spotify.com/track/…" aria-describedby={musicLinkError ? "music-link-error" : "music-link-hint"} aria-invalid={Boolean(musicLinkError)} />
              </div>
              {musicLinkError
                ? <p className="music-link-error" id="music-link-error" role="alert">{musicLinkError}</p>
                : <p className="media-upload-hint" id="music-link-hint">Spotify · Audiomack · Apple Music. They can press play in the player.</p>}
              <div className="upload-divider"><span>OR UPLOAD A SONG</span></div>
              <label className="media-upload-button"><input type="file" accept="audio/mpeg,audio/mp4,audio/wav,audio/x-wav,audio/ogg" onChange={onMusic} /><Upload size={16} />{music?.name || (proposal.backgroundMusic ? "Replace uploaded song" : "Choose an audio file")}</label>
              <p className="media-upload-hint">{music || proposal.backgroundMusic ? "Your uploaded song is ready." : "MP3, M4A, WAV or OGG · up to 15 MB"}</p>
              {(music || proposal.backgroundMusic) && <button type="button" className="button-text music-remove" onClick={() => { setMusic(null); set("backgroundMusic", ""); }}>Remove uploaded song</button>}
            </section>}
          </>}
          {step === previewStep && <>
            <div className="section-lead"><h2>{isPage ? "Your page is ready." : "Ready for their moment?"}</h2><p>This is what they’ll see when they open your link.</p></div>
            <div className="preview-toolbar"><div className="device-toggle"><button className={device === "mobile" ? "selected" : ""} onClick={() => setDevice("mobile")}><Smartphone size={15} /> Mobile</button><button className={device === "desktop" ? "selected" : ""} onClick={() => setDevice("desktop")}><Monitor size={15} /> Desktop</button></div><p className="slug-input"><span>Private link</span> A random, unguessable link is created when you publish.</p></div>
            <div className={`preview-frame ${device}${isPage ? " page-preview-frame" : ""}`}><ProposalExperience proposal={{ ...proposal, backgroundImage: photoUrl || proposal.backgroundImage, mediaUrls: [...(proposal.mediaUrls || []), ...galleryPhotoPreviews], videoUrl: videoPreviewUrl || proposal.videoUrl }} preview /></div>
            <p className="preview-private"><Check size={15} /> Private until you share your link.</p>
          </>}
        </section>
        <footer className="wizard-actions">
          <button className="button-quiet" onClick={() => step === 0 ? navigate(returnTo) : setStep(step - 1)}><ArrowLeft size={16} /> {step === 0 ? "Cancel" : "Back"}</button>
          {step === previewStep ? <div className="action-group"><button className="button-secondary" disabled={saving} onClick={() => save(false)}>{saving && <LoaderCircle className="spin" size={16} />} Save draft</button><button className="button-primary" disabled={saving} onClick={() => save(true)}>{saving ? <LoaderCircle className="spin" size={16} /> : null}{saving ? savingStage : `Publish ${isPage ? "page" : isRomance ? "proposal" : isApology ? "apology" : isBirthday ? "birthday moment" : "breakup note"}`} {!saving && <ArrowRight size={16} />}</button></div> : <button className="button-primary" onClick={next}>Continue <ArrowRight size={16} /></button>}
        </footer>
      </div>
    </div>
  );
}
