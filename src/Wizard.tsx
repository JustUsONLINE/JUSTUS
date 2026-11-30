import { useEffect, useState, type ChangeEvent } from "react";
import { ArrowLeft, ArrowRight, Check, ImagePlus, LoaderCircle, Music2, Smartphone, Monitor } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import type { Proposal, ThemeId } from "./types";
import { emptyProposal, themes } from "./types";
import { fetchProposals, saveProposal, uploadProposalImage, uploadProposalMusic, publishProposal } from "./services";
import { auth } from "./firebase";
import ProposalExperience from "./ProposalExperience";

const steps = ["The basics", "Your words", "The look", "Personal touches", "The details", "Preview"];
const slugify = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").split("-").slice(0, 8).join("-").slice(0, 60);
type Props = { userId: string; userName: string };

export default function Wizard({ userId, userName }: Props) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [proposal, setProposal] = useState<Proposal>(() => emptyProposal(userId));
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [music, setMusic] = useState<File | null>(null);
  const [device, setDevice] = useState<"mobile" | "desktop">("mobile");

  useEffect(() => {
    if (!id) { setProposal((current) => ({ ...current, ownerId: userId, senderName: current.senderName || userName })); return; }
    let active = true;
    fetchProposals(userId).then((list) => {
      const found = list.find((item) => item.id === id);
      if (active && found) setProposal(found);
      if (active && !found) setError("We couldn’t find that proposal in your account.");
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load this proposal."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, userId, userName]);

  const set = <K extends keyof Proposal>(key: K, value: Proposal[K]) => setProposal((current) => ({ ...current, [key]: value, updatedAt: Date.now() }));
  const setField = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = event.target;
    setProposal((current) => ({ ...current, [name]: value, updatedAt: Date.now(), ...(name === "recipientName" && !current.title ? { title: `A note for ${value}` } : {}) }));
  };
  const save = async (publish = false) => {
    if (!auth?.currentUser) { setError("Please sign in again to continue."); return; }
    setSaving(true); setError("");
    try {
      let saved = await saveProposal(proposal, auth.currentUser);
      if (photo) {
        const url = await uploadProposalImage(photo, userId, saved.id);
        saved = await saveProposal({ ...saved, backgroundImage: url }, auth.currentUser);
      }
      if (music) {
        const url = await uploadProposalMusic(music, userId, saved.id);
        saved = await saveProposal({ ...saved, backgroundMusic: url }, auth.currentUser);
      }
      if (publish) {
        const slug = saved.slug || slugify(`${saved.senderName}-for-${saved.recipientName}`) || slugify(saved.title) || "my-love-note";
        const result = await publishProposal(saved.id, slug) as { data: { slug: string } };
        navigate("/dashboard", { state: { notice: `Your proposal is live at /p/${result.data.slug}` } });
      } else {
        navigate("/dashboard", { state: { notice: "Your draft is saved." } });
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Something went wrong while saving. Please try again.");
    } finally { setSaving(false); }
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

  if (loading) return <div className="center-loading"><LoaderCircle className="spin" /> Preparing your proposal…</div>;
  const next = () => {
    if (step === 0 && (!proposal.recipientName.trim() || !proposal.senderName.trim() || !proposal.title.trim())) { setError("Add a proposal title and both names to continue."); return; }
    if (step === 1 && !proposal.proposalQuestion.trim()) { setError("Add the question you want to ask."); return; }
    setError(""); setStep((current) => Math.min(current + 1, steps.length - 1));
  };
  const fileLabel = photo ? photo.name : proposal.backgroundImage ? "Your photo is ready" : "Choose a photo";

  return (
    <div className="wizard-page">
      <div className="wizard-top"><button className="text-back" onClick={() => navigate("/dashboard")}><ArrowLeft size={17} /> Back to proposals</button></div>
      <div className="wizard-shell">
        <header className="wizard-heading"><h1>Make it personal.</h1><p>Just the right details. We’ll take care of the rest.</p></header>
        <div className="step-track" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((label, index) => <button key={label} onClick={() => index < step && setStep(index)} className={`step-dot ${index === step ? "active" : ""} ${index < step ? "complete" : ""}`} aria-current={index === step ? "step" : undefined}><span>{index < step ? <Check size={14} /> : index + 1}</span><small>{label}</small></button>)}
        </div>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <section className="wizard-panel">
          {step === 0 && <>
            <div className="section-lead"><h2>Who’s the question for?</h2><p>Start with the two people at the heart of it.</p></div>
            <div className="form-grid">
              <label>Recipient’s name<input name="recipientName" value={proposal.recipientName} onChange={setField} placeholder="e.g. Ama" maxLength={70} autoFocus /></label>
              <label>Your name<input name="senderName" value={proposal.senderName} onChange={setField} placeholder="e.g. David" maxLength={70} /></label>
              <label className="full-field">Give this moment a name<input name="title" value={proposal.title} onChange={setField} placeholder="e.g. Our next chapter" maxLength={80} required /></label>
              <label className="full-field">What are you asking?<select name="relationshipType" value={proposal.relationshipType} onChange={(event) => {
                setField(event);
                if (event.target.value !== "Something else…") set("proposalQuestion", event.target.value);
              }}><option>Will you be my girlfriend?</option><option>Will you be my boyfriend?</option><option>Will you marry me?</option><option>Will you go on a date with me?</option><option>Will you be my Valentine?</option><option>Something else…</option></select></label>
              {(proposal.relationshipType === "Something else…" || !["Will you be my girlfriend?", "Will you be my boyfriend?", "Will you marry me?", "Will you go on a date with me?", "Will you be my Valentine?"].includes(proposal.relationshipType)) && <label className="full-field">Your question<input name="proposalQuestion" value={proposal.proposalQuestion} onChange={setField} placeholder="Write your own question…" maxLength={140} /></label>}
            </div>
          </>}
          {step === 1 && <>
            <div className="section-lead"><h2>Find the words.</h2><p>Make it sound like you. Every line is yours to change.</p></div>
            <div className="form-grid">
              <label className="full-field">A little hello<textarea name="introductionMessage" value={proposal.introductionMessage} onChange={setField} rows={2} maxLength={240} placeholder="There’s something I’ve been wanting to ask you." /></label>
              <label className="full-field">The big question<input name="proposalQuestion" value={proposal.proposalQuestion} onChange={setField} maxLength={140} /></label>
              <label>Yes button<input name="yesButtonText" value={proposal.yesButtonText} onChange={setField} maxLength={50} /></label>
              <label>No button<input name="noButtonText" value={proposal.noButtonText} onChange={setField} maxLength={50} /></label>
              <label>Celebration headline<input name="congratulatoryHeading" value={proposal.congratulatoryHeading} onChange={setField} maxLength={70} /></label>
              <label>Your sign-off<input name="signature" value={proposal.signature} onChange={setField} maxLength={70} /></label>
              <label className="full-field">The message after “yes”<textarea name="congratulatoryMessage" value={proposal.congratulatoryMessage} onChange={setField} rows={3} maxLength={400} /></label>
            </div>
          </>}
          {step === 2 && <>
            <div className="section-lead"><h2>Set the scene.</h2><p>Choose a feeling that’s just right for your story.</p></div>
            <div className="theme-grid">{themes.map((theme) => <button key={theme.id} className={`theme-option ${proposal.themeId === theme.id ? "selected" : ""}`} onClick={() => set("themeId", theme.id as ThemeId)}><img src={theme.image} alt="" loading="lazy" /><span className="theme-option-info"><strong>{theme.name}</strong></span><i>{proposal.themeId === theme.id ? <Check size={15} /> : null}</i></button>)}</div>
          </>}
          {step === 3 && <>
            <div className="section-lead"><h2>A little piece of you.</h2><p>Add a favorite photo, or keep the beautiful theme as it is.</p></div>
            <label className="upload-panel"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPhoto} /><span className="upload-icon"><ImagePlus size={22} /></span><strong>{fileLabel}</strong><small>JPEG, PNG or WebP · up to 8 MB · optimized when uploaded</small></label>
            {(photoUrl || proposal.backgroundImage) && <div className="upload-preview"><img src={photoUrl || proposal.backgroundImage} alt="Selected image preview" /><button className="button-text" onClick={() => { setPhoto(null); setPhotoUrl(""); set("backgroundImage", ""); }}>Remove photo</button></div>}
            <label className="music-upload"><Music2 size={19} /><span><strong>{music?.name || (proposal.backgroundMusic ? "Your music is ready" : "Add a song, if you’d like")}</strong><small>MP3, M4A, WAV or OGG · up to 15 MB · your own music only</small></span><input type="file" accept="audio/mpeg,audio/mp4,audio/wav,audio/x-wav,audio/ogg" onChange={onMusic} /></label>
            {(music || proposal.backgroundMusic) && <button className="button-text music-remove" onClick={() => { setMusic(null); set("backgroundMusic", ""); }}>Remove selected music</button>}
          </>}
          {step === 4 && <>
            <div className="section-lead"><h2>Make it feel like you.</h2><p>Keep the playful surprises you love; turn off anything you don’t.</p></div>
            <div className="settings-list">
              <Setting title="The shy “no” button" detail="It gently scoots away when someone tries to tap it." checked={proposal.settings.movingNo} onChange={(value) => set("settings", { ...proposal.settings, movingNo: value })} />
              <Setting title="Playful little hints" detail="A lighthearted message appears after a few tries." checked={proposal.settings.playfulMessages} onChange={(value) => set("settings", { ...proposal.settings, playfulMessages: value })} />
              <Setting title="A celebratory moment" detail="Confetti joins in when they say yes." checked={proposal.settings.confetti} onChange={(value) => set("settings", { ...proposal.settings, confetti: value })} />
              <Setting title="Subtle floating hearts" detail="A quiet touch around the celebration." checked={proposal.settings.floatingHearts} onChange={(value) => set("settings", { ...proposal.settings, floatingHearts: value })} />
              <Setting title="Start your song after yes" detail="Only available if you add music in the previous step." checked={proposal.settings.musicAfterYes} disabled={!music && !proposal.backgroundMusic} onChange={(value) => set("settings", { ...proposal.settings, musicAfterYes: value })} />
            </div>
          </>}
          {step === 5 && <>
            <div className="section-lead"><h2>Ready for their moment?</h2><p>This is what they’ll see when they open your link.</p></div>
            <div className="preview-toolbar"><div className="device-toggle"><button className={device === "mobile" ? "selected" : ""} onClick={() => setDevice("mobile")}><Smartphone size={15} /> Mobile</button><button className={device === "desktop" ? "selected" : ""} onClick={() => setDevice("desktop")}><Monitor size={15} /> Desktop</button></div><label className="slug-input"><span>your-link</span><input value={proposal.slug || slugify(`${proposal.senderName}-for-${proposal.recipientName}`)} onChange={(event) => set("slug", slugify(event.target.value))} placeholder="your-special-moment" maxLength={60} /></label></div>
            <div className={`preview-frame ${device}`}><ProposalExperience proposal={{ ...proposal, backgroundImage: photoUrl || proposal.backgroundImage }} preview /></div>
            <p className="preview-private"><Check size={15} /> Only people with your link can see your published proposal. Drafts remain private.</p>
          </>}
        </section>
        <footer className="wizard-actions">
          <button className="button-quiet" onClick={() => step === 0 ? navigate("/dashboard") : setStep(step - 1)}><ArrowLeft size={16} /> {step === 0 ? "Cancel" : "Back"}</button>
          {step === 5 ? <div className="action-group"><button className="button-secondary" disabled={saving} onClick={() => save(false)}>{saving && <LoaderCircle className="spin" size={16} />} Save draft</button><button className="button-primary" disabled={saving} onClick={() => save(true)}>{saving ? <LoaderCircle className="spin" size={16} /> : null} Publish proposal <ArrowRight size={16} /></button></div> : <button className="button-primary" onClick={next}>Continue <ArrowRight size={16} /></button>}
        </footer>
      </div>
    </div>
  );
}

function Setting({ title, detail, checked, disabled, onChange }: { title: string; detail: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  return <label className={`setting-item ${disabled ? "disabled" : ""}`}><span><strong>{title}</strong><small>{detail}</small></span><input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} /><i className="switch" /></label>;
}
