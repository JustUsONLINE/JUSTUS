export type TemplateId = "deep-darkness" | "photo-memories" | "award-ceremony";
export type ShareTemplateId = "premiere-night" | "pressed-petals" | "garden-walk";
type LegacyThemeId =
  | "classic" | "garden" | "midnight" | "minimal" | "sunset" | "champagne"
  | "premiere" | "favourite-track" | "movie-poster" | "golden-ticket" | "breaking-news"
  | "on-air" | "the-story" | "conversation" | "the-match" | "the-gallery" | "our-route"
  | "special-email" | "achievement" | "player-two" | "big-question" | "unlock-me"
  | "pick-a-card" | "your-future" | "passport" | "boarding-pass";
export type ThemeId = TemplateId | LegacyThemeId;
export type ExperienceType = "romance" | "apology" | "birthday" | "closure" | "page";
export type SuspenseMode = "quick" | "three-step";
export type MemoryStop = {
  id: string;
  title: string;
  date: string;
  description: string;
  photoUrl: string;
};
export type ResponseButton = { id: string; label: string };
export type FloralDecoration = {
  id: string;
  flower: "rose-2" | "pink-3" | "flower-1" | "blue-flower";
  x: number;
  y: number;
};
export type ShareDesign = {
  palette: "Rose Garden" | "Midnight" | "Sage" | "Lavender" | "Sunset" | "Custom";
  background: string;
  accent: string;
  text: string;
  headingFont: string;
  bodyFont: string;
  decoration: "petals" | "roses" | "leaves" | "butterflies" | "none";
  decorationCount: number;
  sections: string[];
  hiddenSections: string[];
  floralDecorations?: FloralDecoration[];
};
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
  templateId?: ShareTemplateId;
  description?: string;
  memories?: MemoryStop[];
  responseButtons?: ResponseButton[];
  design?: ShareDesign;
  photoAlt?: string;
  photoFocusX?: number;
  photoFocusY?: number;
  mediaUrls?: string[];
  birthdayCandles?: boolean;
  suspenseMode?: SuspenseMode;
  title: string;
  recipientName: string;
  senderName: string;
  relationshipType: string;
  proposalQuestion: string;
  proposalPrompts?: string[];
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
  backgroundMusicUrl?: string;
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

export type ProposalPartnerRole = "girlfriend" | "boyfriend";

export function getProposalPartnerRole(proposal: Pick<Proposal, "relationshipType" | "proposalQuestion">): ProposalPartnerRole {
  const relationship = proposal.relationshipType.toLowerCase();
  if (relationship.includes("incoming boyfriend") || relationship === "boyfriend" || relationship.includes("be my boyfriend")) return "boyfriend";
  if (relationship.includes("incoming girlfriend") || relationship === "girlfriend" || relationship.includes("be my girlfriend")) return "girlfriend";
  return proposal.proposalQuestion.toLowerCase().includes("boyfriend") ? "boyfriend" : "girlfriend";
}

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
  const isBirthday = experienceType === "birthday";
  const isPage = experienceType === "page";
  const proposalQuestion = isApology
    ? "I owe you an apology"
    : isClosure
      ? "Something I need to tell you"
      : isBirthday
        ? "Happy birthday, {name}!"
        : "Will you be my girlfriend?";
  const defaultMessage = isRomance
    ? "You are Beautiful inside and out. Your heart, your mind and your gentle spirit amaze me constantly, and i fall more in love with you each day."
    : isApology
    ? "{name}, I’m sorry. I hurt you, and I’m not going to explain it away. I want to do better, and I’ll listen whenever you’re ready. 🌿"
    : isClosure
      ? "{name}, I’ve thought about this carefully. I can’t continue our relationship. I’m grateful for what we shared, and I wish you real peace. 🤍"
      : isBirthday
        ? "The world got a little brighter the day you arrived. I hope this year is as kind to you as you are to everyone else. 🎉🌷"
        : "Every ordinary day became my favourite once you were in it. I want all the rest of them with you. Will you marry me? 💍🌹";
  return {
    id: "", ownerId, experienceType, templateId: isPage ? undefined : "premiere-night", suspenseMode: "quick",
    title: isRomance ? "A Special Moment I've been waiting for" : "",
    recipientName: isPage ? "you" : "", senderName: "",
    description: isBirthday ? "A little celebration made just for you." : "",
    memories: [], mediaUrls: [], photoAlt: "",
    responseButtons: isApology
      ? [{ id: "hear-you", label: "I forgive you 🤍" }, { id: "talk", label: "Let’s talk ☕" }, { id: "need-time", label: "I need time" }]
      : isClosure
          ? [{ id: "acknowledge", label: "I’ve read this" }, { id: "talk", label: "I’d like to talk" }, { id: "need-time", label: "I need time" }, { id: "no-contact", label: "Please don’t contact me" }]
        : isBirthday
          ? [{ id: "thank-you", label: "Thank you 🥰" }, { id: "send-note", label: "Send a note 💌" }]
          : [{ id: "yes", label: "Yes! 💖" }, { id: "talk", label: "Let’s talk 🤍" }, { id: "not-now", label: "Not right now" }],
    birthdayCandles: isBirthday,
    design: {
      palette: isClosure ? "Sage" : "Midnight",
      background: isClosure ? "#F3F0EA" : "#1B0F1A",
      accent: isClosure ? "#8FA68A" : "#E8829B",
      text: isClosure ? "#3B2F33" : "#F3DDB3",
      headingFont: isClosure ? "Playfair Display" : "DM Serif Display",
      bodyFont: "Inter",
      decoration: isClosure ? "leaves" : "roses",
      decorationCount: isClosure ? 4 : 8,
      sections: ["episodes", "favourites", "message"],
      hiddenSections: [],
    },
    relationshipType: isApology ? "Apology" : isClosure ? "Breakup" : isBirthday ? "Birthday" : isPage ? "Page" : isRomance ? "Incoming Girlfriend" : proposalQuestion,
    proposalQuestion: isPage ? "A page, just for you." : proposalQuestion,
    proposalPrompts: isRomance
      ? ["What do you love most about us?", "Which memory always makes you smile?", "What are you looking forward to together?"]
      : isApology
        ? ["What would help you feel heard right now?", "What do you want me to understand about how this affected you?", "What would rebuilding trust look like for you?"]
        : isClosure
          ? ["What would you like me to understand about how you’re feeling?", "Is there anything you’d like to say before we part?", "Would you prefer space or a conversation?"]
          : [],
    introductionMessage: isApology
      ? defaultMessage
      : isClosure
        ? defaultMessage
        : isBirthday
          ? defaultMessage
          : isPage
            ? ""
            : defaultMessage,
    pageHeading: isPage ? "A little note for you" : "",
    pageBody: "",
    yesButtonText: isApology ? "I forgive you 🤍" : isClosure ? "I’ve read this" : isBirthday ? "Thank you 🥰" : isRomance ? "Yes, I will be your girlfriend 💖" : "Yes! 💖",
    noButtonText: isApology ? "I need time" : isClosure ? "Send a reply" : isBirthday ? "Send a note 💌" : "Not right now",
    congratulatoryHeading: isApology ? "Thank you for hearing me." : isClosure ? "Thank you for reading." : isBirthday ? "I hope your day feels special." : "Yaaay!",
    congratulatoryMessage: isApology ? "I understand that trust takes time. I’m here when you’re ready." : isClosure ? "Thank you for the memories we shared. I wish you well." : isBirthday ? "Thank you for sharing a little piece of your day." : "You’ve just made me the happiest person. I can’t wait for all the beautiful memories ahead.",
    signature: isApology || isClosure ? "With sincerity," : "With all my love,", themeId: isRomance ? "deep-darkness" : "photo-memories", slug: "",
    status: "draft", createdAt: Date.now(), updatedAt: Date.now(),
    settings: {
      movingNo: false,
      playfulMessages: false,
      confetti: !isApology && !isClosure,
      floatingHearts: !isApology && !isClosure,
      musicAfterYes: false,
    },
  };
};
