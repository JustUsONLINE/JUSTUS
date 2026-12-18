import { useEffect, useState, type ChangeEvent } from "react";
import { ArrowLeft, ArrowRight, Check, ImagePlus, LoaderCircle, Music2, Smartphone, Monitor, Video } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import type { ExperienceType, Proposal } from "./types";
import { emptyProposal } from "./types";
import { fetchProposals, saveProposal, uploadProposalImage, uploadProposalMusic, uploadProposalVoice, uploadProposalVideo, publishProposal } from "./services";
import { auth } from "./firebase";
import ProposalExperience from "./ProposalExperience";
import VoiceRecorder from "./VoiceRecorder";

const slugify = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").split("-").slice(0, 8).join("-").slice(0, 60);
function withTimeout<T>(operation: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timeout: number;
  return Promise.race([
    operation,
    new Promise<T>((_, reject) => {
      timeout = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    }),
  ]).finally(() => window.clearTimeout(timeout));
}
type Props = { userId: string; userName: string; experienceType?: ExperienceType };

export default function Wizard({ userId, userName, experienceType = "romance" }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [proposal, setProposal] = useState<Proposal>(() => emptyProposal(userId, experienceType));
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [savingStage, setSavingStage] = useState("");
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [music, setMusic] = useState<File | null>(null);
  const [voice, setVoice] = useState<Blob | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState("");
  const [device, setDevice] = useState<"mobile" | "desktop">("mobile");
  const isRomance = (proposal.experienceType || experienceType) === "romance";
  const isApology = (proposal.experienceType || experienceType) === "apology";
  const isPage = (proposal.experienceType || experienceType) === "page";
  const returnTo = isApology ? "/apologies" : (proposal.experienceType || experienceType) === "closure" ? "/breakup" : isPage ? "/pages" : "/dashboard";
  const previewStep = 3;
  const steps = ["The basics", "Your words", "Personal touches", "Preview"];

  useEffect(() => {
    if (!id) { setProposal({ ...emptyProposal(userId, experienceType), senderName: userName || (experienceType === "page" ? "Someone" : "") }); return; }
    let active = true;
    fetchProposals(userId).then((list) => {
      const found = list.find((item) => item.id === id);
      if (active && found) setProposal(found);
      if (active && !found) setError("We couldn’t find that proposal in your account.");
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load this proposal."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, userId, userName, experienceType]);

  const set = <K extends keyof Proposal>(key: K, value: Proposal[K]) => setProposal((current) => ({ ...current, [key]: value, updatedAt: Date.now() }));
  const setField = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = event.target;
    setProposal((current) => ({ ...current, [name]: value, updatedAt: Date.now(), ...(name === "recipientName" && !current.title ? { title: `A note for ${value}` } : {}) }));
  };
  const save = async (publish = false) => {
    if (!auth?.currentUser) { setError("Please sign in again to continue."); return; }
    setSaving(true);
    setSavingStage(publish ? "Saving draft to Firebase…" : "Saving your draft…");
    setError("");
    try {
      let saved = await withTimeout(
        saveProposal(proposal, auth.currentUser, (id) => {
          setProposal((current) => current.id ? current : { ...current, id });
        }),
        25_000,
        "The save is taking longer than expected. Check your connection and retry. Your experience is still open here.",
      );
      if (photo) {
        setSavingStage("Uploading your photo…");
        const url = await uploadProposalImage(photo, userId, saved.id);
        saved = await saveProposal({ ...saved, backgroundImage: url }, auth.currentUser);
      }
      if (music) {
        setSavingStage("Uploading your music…");
        const url = await uploadProposalMusic(music, userId, saved.id);
        saved = await saveProposal({ ...saved, backgroundMusic: url }, auth.currentUser);
      }
      if (voice) {
        setSavingStage("Uploading your voice note…");
        const url = await uploadProposalVoice(voice, userId, saved.id);
        saved = await saveProposal({ ...saved, voiceRecordingUrl: url }, auth.currentUser);
      }
      if (video) {
        setSavingStage("Uploading your video…");
        const url = await uploadProposalVideo(video, userId, saved.id);
        saved = await saveProposal({ ...saved, videoUrl: url }, auth.currentUser);
      }
      if (publish) {
        setSavingStage("Publishing your link…");
        const slug = saved.slug || slugify(saved.experienceType === "page" ? saved.title : `${saved.senderName}-for-${saved.recipientName}`) || slugify(saved.title) || "my-moment";
        const result = await publishProposal(saved.id, slug) as { data: { slug: string } };
        const destination = saved.experienceType === "apology" ? "/apologies" : saved.experienceType === "closure" ? "/breakup" : saved.experienceType === "page" ? "/pages" : "/dashboard";
        navigate(destination, { state: { notice: `Your experience is live at /p/${result.data.slug}` } });
      } else {
        const destination = saved.experienceType === "apology" ? "/apologies" : saved.experienceType === "closure" ? "/breakup" : saved.experienceType === "page" ? "/pages" : "/dashboard";
        navigate(destination, { state: { notice: "Your draft is saved." } });
      }
    } catch (reason) {
      if (reason instanceof Error) {
        const code = (reason as Error & { code?: string }).code;
        if (code === "permission-denied") {
          setError("Firestore rejected this save. Check that you’re signed in and that the latest Firestore rules are deployed, then retry.");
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
  const onMusic = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^audio\/(mpeg|mp4|wav|x-wav|ogg)$/.test(file.type) || file.size > 15 * 1024 * 1024) { setError("Choose an MP3, M4A, WAV or OGG audio file under 15 MB."); return; }
    setMusic(file); setError("");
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

  if (loading) return <div className="center-loading"><LoaderCircle className="spin" /> Preparing your proposal…</div>;
  const next = () => {
    if (step === 0 && (!proposal.recipientName.trim() || !proposal.senderName.trim() || !proposal.title.trim())) { setError(isPage ? "Add your name and a title for this page." : "Add a proposal title and both names to continue."); return; }
    if (step === 0 && isRomance && proposal.relationshipType === "Something else…" && !proposal.proposalQuestion.trim()) { setError("Write the question you want to ask."); return; }
    if (step === 1 && isPage && (!proposal.pageHeading?.trim() || !proposal.pageBody?.trim())) { setError("Add a heading and some page text to continue."); return; }
    if (step === 1 && !isPage && !proposal.proposalQuestion.trim()) { setError("Add the question you want to ask."); return; }
    setError(""); setStep((current) => Math.min(current + 1, previewStep));
  };
  const fileLabel = photo ? photo.name : proposal.backgroundImage ? "Your photo is ready" : "Choose a photo";

  return (
    <div className="wizard-page">
      <div className="wizard-top"><button className="text-back" onClick={() => navigate(returnTo)}><ArrowLeft size={17} /> Back to experiences</button></div>
      <div className="wizard-shell">
        <header className="wizard-heading"><h1>{isPage ? "Make a page of your own." : isApology ? "Make it heartfelt." : isRomance ? "Make it personal." : "Say it with care."}</h1>{!isRomance && <p>{isPage ? "A photo, a headline, and whatever you want to say." : isApology ? "A sincere message, in your own words." : "A thoughtful way to share what’s on your heart."}</p>}</header>
        <div className="step-track" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((label, index) => <button key={label} onClick={() => index < step && setStep(index)} className={`step-dot ${index === step ? "active" : ""} ${index < step ? "complete" : ""}`} aria-current={index === step ? "step" : undefined}><span>{index < step ? <Check size={14} /> : index + 1}</span><small>{label}</small></button>)}
        </div>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <section className="wizard-panel">
          {step === 0 && <>
            <div className="section-lead"><h2>{isPage ? "Name this page." : isRomance ? "Who’s the question for?" : "Who is this for?"}</h2>{!isRomance && !isPage && <p>A personal message, sent with care.</p>}</div>
            <div className="form-grid">
              {!isPage && <label>Recipient’s name<input name="recipientName" value={proposal.recipientName} onChange={setField} placeholder="e.g. Ama" maxLength={70} autoFocus /></label>}
              <label className={isPage ? "full-field" : ""}>Your name<input name="senderName" value={proposal.senderName} onChange={setField} placeholder="e.g. David" maxLength={70} /></label>
              <label className="full-field">{isPage ? "Page title" : isRomance ? "Give this moment a name" : "Give this message a name"}<input name="title" value={proposal.title} onChange={setField} placeholder={isPage ? "e.g. A note for Maya" : isRomance ? "e.g. Our next chapter" : isApology ? "e.g. From my heart" : "e.g. A conversation we need"} maxLength={80} required /></label>
              {isRomance && <label className="full-field">What are you asking?<select name="relationshipType" value={proposal.relationshipType} onChange={(event) => {
                setField(event);
                if (event.target.value !== "Something else…") set("proposalQuestion", event.target.value);
              }}><option>Will you be my girlfriend?</option><option>Will you be my boyfriend?</option><option>Will you marry me?</option><option>Will you go on a date with me?</option><option>Will you be my Valentine?</option><option>Something else…</option></select></label>}
              {isRomance && proposal.relationshipType === "Something else…" && <label className="full-field">Write your question<input name="proposalQuestion" value={proposal.proposalQuestion} onChange={setField} maxLength={140} placeholder="What would you like to ask?" required /></label>}
            </div>
          </>}
          {step === 1 && <>
            <div className="section-lead"><h2>{isPage ? "Write your page." : isRomance ? "Find the words." : isApology ? "Say you’re sorry." : "Share what’s true."}</h2></div>
            <div className="form-grid">
              {isPage ? <>
                <label className="full-field">Header text<input name="pageHeading" value={proposal.pageHeading || ""} onChange={setField} maxLength={100} placeholder="A little note for you" /></label>
                <label className="full-field">Page text<textarea name="pageBody" value={proposal.pageBody || ""} onChange={setField} rows={9} maxLength={6000} placeholder="Write your message here..." /></label>
              </> : isRomance ? <>
                <label className="full-field">A little hello<textarea name="introductionMessage" value={proposal.introductionMessage} onChange={setField} rows={2} maxLength={240} placeholder="There’s something I’ve been wanting to ask you." /></label>
                <label className="full-field">{proposal.relationshipType === "Something else…" ? "Your question" : "The big question"}<input name="proposalQuestion" value={proposal.proposalQuestion} onChange={setField} maxLength={140} /></label>
                <label>Yes button<input name="yesButtonText" value={proposal.yesButtonText} onChange={setField} maxLength={50} /></label>
                <label>No button<input name="noButtonText" value={proposal.noButtonText} onChange={setField} maxLength={50} /></label>
                <label>Celebration headline<input name="congratulatoryHeading" value={proposal.congratulatoryHeading} onChange={setField} maxLength={70} /></label>
                <label>Your sign-off<input name="signature" value={proposal.signature} onChange={setField} maxLength={70} /></label>
                <label className="full-field">The message after “yes”<textarea name="congratulatoryMessage" value={proposal.congratulatoryMessage} onChange={setField} rows={3} maxLength={400} /></label>
              </> : <>
                <label className="full-field">{isApology ? "Opening line" : "Your opening"}<input name="proposalQuestion" value={proposal.proposalQuestion} onChange={setField} maxLength={140} /></label>
                <label className="full-field">Your message<textarea name="introductionMessage" value={proposal.introductionMessage} onChange={setField} rows={5} maxLength={240} /></label>
                <label className="full-field">Your closing note<textarea name="congratulatoryMessage" value={proposal.congratulatoryMessage} onChange={setField} rows={3} maxLength={400} /></label>
                <label>Your sign-off<input name="signature" value={proposal.signature} onChange={setField} maxLength={70} /></label>
              </>}
            </div>
          </>}
          {step === 2 && <>
            <div className="section-lead"><h2>{isPage ? "Choose the cover photo." : "A little piece of you."}</h2><p>{isPage ? "It will fade softly into the page below." : isApology ? "Add a voice note or a favorite memory." : isRomance ? "Add a favorite photo, voice note, or song." : "Add a voice note if you’d like."}</p></div>
            {(isRomance || isPage) && <><label className="upload-panel"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPhoto} /><span className="upload-icon"><ImagePlus size={22} /></span><strong>{fileLabel}</strong><small>JPEG, PNG or WebP · up to 8 MB · optimized when uploaded</small></label>
            {(photoUrl || proposal.backgroundImage) && <div className="upload-preview"><img src={photoUrl || proposal.backgroundImage} alt="Selected image preview" /><button className="button-text" onClick={() => { setPhoto(null); setPhotoUrl(""); set("backgroundImage", ""); }}>Remove photo</button></div>}</>}
            {!isPage && <VoiceRecorder
              existingUrl={proposal.voiceRecordingUrl}
              onRecorded={setVoice}
              onRemove={() => { setVoice(null); set("voiceRecordingUrl", ""); }}
              onError={setError}
            />}
            {!isPage && <><label className="music-upload video-upload"><Video size={19} /><span><strong>{video?.name || (proposal.videoUrl ? "Your video is ready" : "Add a video, if you’d like")}</strong><small>MP4, WebM or MOV · up to 50 MB</small></span><input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={onVideo} /></label>
            {(videoPreviewUrl || proposal.videoUrl) && <div className="upload-preview media-preview"><video controls preload="metadata" src={videoPreviewUrl || proposal.videoUrl}>Video playback is not supported in this browser.</video><button type="button" className="button-text" onClick={() => { if (videoPreviewUrl.startsWith("blob:")) URL.revokeObjectURL(videoPreviewUrl); setVideo(null); setVideoPreviewUrl(""); set("videoUrl", ""); }}>Remove video</button></div>}</>}
            {isRomance && <><label className="music-upload"><Music2 size={19} /><span><strong>{music?.name || (proposal.backgroundMusic ? "Your music is ready" : "Add a song, if you’d like")}</strong><small>MP3, M4A, WAV or OGG · up to 15 MB · starts on open when allowed</small></span><input type="file" accept="audio/mpeg,audio/mp4,audio/wav,audio/x-wav,audio/ogg" onChange={onMusic} /></label>
            {(music || proposal.backgroundMusic) && <button className="button-text music-remove" onClick={() => { setMusic(null); set("backgroundMusic", ""); }}>Remove selected music</button>}</>}
          </>}
          {step === previewStep && <>
            <div className="section-lead"><h2>{isPage ? "Your page is ready." : "Ready for their moment?"}</h2><p>This is what they’ll see when they open your link.</p></div>
            <div className="preview-toolbar"><div className="device-toggle"><button className={device === "mobile" ? "selected" : ""} onClick={() => setDevice("mobile")}><Smartphone size={15} /> Mobile</button><button className={device === "desktop" ? "selected" : ""} onClick={() => setDevice("desktop")}><Monitor size={15} /> Desktop</button></div><label className="slug-input"><span>your-link</span><input value={proposal.slug || slugify(isPage ? proposal.title : `${proposal.senderName}-for-${proposal.recipientName}`)} onChange={(event) => set("slug", slugify(event.target.value))} placeholder="your-special-moment" maxLength={60} /></label></div>
            <div className={`preview-frame ${device}${isPage ? " page-preview-frame" : ""}`}><ProposalExperience proposal={{ ...proposal, backgroundImage: photoUrl || proposal.backgroundImage, videoUrl: videoPreviewUrl || proposal.videoUrl }} preview /></div>
            <p className="preview-private"><Check size={15} /> Private until you share your link.</p>
          </>}
        </section>
        <footer className="wizard-actions">
          <button className="button-quiet" onClick={() => step === 0 ? navigate(returnTo) : setStep(step - 1)}><ArrowLeft size={16} /> {step === 0 ? "Cancel" : "Back"}</button>
          {step === previewStep ? <div className="action-group"><button className="button-secondary" disabled={saving} onClick={() => save(false)}>{saving && <LoaderCircle className="spin" size={16} />} Save draft</button><button className="button-primary" disabled={saving} onClick={() => save(true)}>{saving ? <LoaderCircle className="spin" size={16} /> : null}{saving ? savingStage : `Publish ${isPage ? "page" : isRomance ? "proposal" : isApology ? "apology" : "breakup note"}`} {!saving && <ArrowRight size={16} />}</button></div> : <button className="button-primary" onClick={next}>Continue <ArrowRight size={16} /></button>}
        </footer>
      </div>
    </div>
  );
}
