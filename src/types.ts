export type TemplateId = "deep-darkness" | "photo-memories" | "award-ceremony";
type LegacyThemeId =
  | "classic" | "garden" | "midnight" | "minimal" | "sunset" | "champagne"
  | "premiere" | "favourite-track" | "movie-poster" | "golden-ticket" | "breaking-news"
  | "on-air" | "the-story" | "conversation" | "the-match" | "the-gallery" | "our-route"
  | "special-email" | "achievement" | "player-two" | "big-question" | "unlock-me"
  | "pick-a-card" | "your-future" | "passport" | "boarding-pass";
export type ThemeId = TemplateId | LegacyThemeId;
export type ExperienceType = "romance" | "apology" | "closure" | "page";
export type SuspenseMode = "quick" | "three-step";
export type TemplateDefinition = {
  id: TemplateId;
  name: string;
  tone: string;
  family: "cinematic" | "memories" | "celebration";
  mark: string;
  caption: string;
  background: string;
};
export type Proposal = {
  id: string;
  ownerId: string;
  experienceType?: ExperienceType;
  suspenseMode?: SuspenseMode;
  title: string;
  recipientName: string;
  senderName: string;
  relationshipType: string;
  proposalQuestion: string;
  introductionMessage: string;
  pageHeading?: string;
  pageBody?: string;
  yesButtonText: string;
  noButtonText: string;
  congratulatoryHeading: string;
  congratulatoryMessage: string;
  signature: string;
  themeId: ThemeId;
  slug: string;
  status: "draft" | "published";
  createdAt: number;
  updatedAt: number;
  publishedAt?: number;
  backgroundImage?: string;
  coupleImage?: string;
  backgroundMusic?: string;
  voiceRecordingUrl?: string;
  videoUrl?: string;
  settings: {
    movingNo: boolean;
    playfulMessages: boolean;
    confetti: boolean;
    floatingHearts: boolean;
    musicAfterYes: boolean;
  };
};

export const themes: TemplateDefinition[] = [
  { id: "deep-darkness", name: "Deep Darkness", tone: "A cinematic abstract, deep-tone backdrop", family: "cinematic", mark: "A MOMENT IN THE DARK", caption: "A PRIVATE REVEAL", background: "/templates/deep-darkness.svg" },
  { id: "photo-memories", name: "Photo Memories", tone: "A warm, photographic moment", family: "memories", mark: "MADE OF MOMENTS", caption: "A MEMORY FOR YOU", background: "/templates/photo-memories.svg" },
  { id: "award-ceremony", name: "Award Ceremony", tone: "A joyful spotlight for someone special", family: "celebration", mark: "THE MOMENT IS YOURS", caption: "TONIGHT, WE CELEBRATE YOU", background: "/templates/award-ceremony.svg" },
];

export function templateFor(id: ThemeId | undefined): TemplateDefinition {
  const found = themes.find((template) => template.id === id);
  if (found) return found;
  if (id === "premiere" || id === "movie-poster" || id === "midnight") return themes[0];
  if (id === "achievement" || id === "big-question" || id === "pick-a-card" || id === "champagne") return themes[2];
  return themes[1];
}

export const emptyProposal = (ownerId = "", experienceType: ExperienceType = "romance"): Proposal => {
  const isRomance = experienceType === "romance";
  const isApology = experienceType === "apology";
  const isClosure = experienceType === "closure";
  const isPage = experienceType === "page";
  const proposalQuestion = isApology ? "Can we talk?" : isClosure ? "I think we should go our separate ways." : "Will you be my girlfriend?";
  return {
    id: "", ownerId, experienceType, suspenseMode: "quick", title: "", recipientName: isPage ? "you" : "", senderName: "",
    relationshipType: isApology ? "Apology" : isClosure ? "Breakup" : isPage ? "Page" : proposalQuestion,
    proposalQuestion: isPage ? "A page, just for you." : proposalQuestion,
    introductionMessage: isApology
      ? "I’ve been thinking about what happened, and I want to say this sincerely."
      : isClosure
        ? "I want to be honest with you and share this with care."
        : "There’s something I’ve been wanting to ask you.",
    pageHeading: isPage ? "A little note for you" : "",
    pageBody: "",
    yesButtonText: isApology ? "I hear you" : isClosure ? "I understand" : "Yes, absolutely!",
    noButtonText: isApology ? "I need time" : isClosure ? "I’d like to talk" : "Not right now",
    congratulatoryHeading: isApology ? "Thank you for hearing me." : isClosure ? "Thank you for reading." : "Yaaay!",
    congratulatoryMessage: isApology ? "I understand that trust takes time. I’m here when you’re ready." : isClosure ? "Thank you for the memories we shared. I wish you well." : "You’ve just made me the happiest person. I can’t wait for all the beautiful memories ahead.",
    signature: isApology || isClosure ? "With sincerity," : "With all my love,", themeId: isRomance ? "deep-darkness" : "photo-memories", slug: "",
    status: "draft", createdAt: Date.now(), updatedAt: Date.now(),
    settings: {
      movingNo: !isApology && !isClosure,
      playfulMessages: !isApology && !isClosure,
      confetti: !isApology && !isClosure,
      floatingHearts: !isApology && !isClosure,
      musicAfterYes: false,
    },
  };
};
