export type ThemeId = "classic" | "garden" | "midnight" | "minimal" | "sunset" | "champagne";
export type Proposal = {
  id: string;
  ownerId: string;
  title: string;
  recipientName: string;
  senderName: string;
  relationshipType: string;
  proposalQuestion: string;
  introductionMessage: string;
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
  settings: {
    movingNo: boolean;
    playfulMessages: boolean;
    confetti: boolean;
    floatingHearts: boolean;
    musicAfterYes: boolean;
  };
};

export const themes: { id: ThemeId; name: string; tone: string; image: string }[] = [
  { id: "classic", name: "Classic Romance", tone: "Blush, ivory & timeless details", image: "https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?auto=format&fit=crop&w=800&q=85" },
  { id: "garden", name: "Rose Garden", tone: "A garden made for two", image: "https://images.unsplash.com/photo-1494972308805-463bc619d34e?auto=format&fit=crop&w=800&q=85" },
  { id: "midnight", name: "Midnight Romance", tone: "Deep wine & candlelight", image: "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=800&q=85" },
  { id: "minimal", name: "Minimal Love", tone: "Quietly beautiful, just like you", image: "https://images.unsplash.com/photo-1522673607200-164d1b6ce486?auto=format&fit=crop&w=800&q=85" },
  { id: "sunset", name: "Sunset Memories", tone: "Golden hour, forever", image: "https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=800&q=85" },
  { id: "champagne", name: "Champagne Elegance", tone: "A little golden-hour glamour", image: "https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=800&q=85" },
];

export const emptyProposal = (ownerId = ""): Proposal => ({
  id: "", ownerId, title: "", recipientName: "", senderName: "",
  relationshipType: "Will you be my girlfriend?",
  proposalQuestion: "Will you be my girlfriend?",
  introductionMessage: "There’s something I’ve been wanting to ask you.",
  yesButtonText: "Yes, absolutely!", noButtonText: "Not right now",
  congratulatoryHeading: "Yaaay!", congratulatoryMessage: "You’ve just made me the happiest person. I can’t wait for all the beautiful memories ahead.",
  signature: "With all my love,", themeId: "classic", slug: "",
  status: "draft", createdAt: Date.now(), updatedAt: Date.now(),
  settings: { movingNo: true, playfulMessages: true, confetti: true, floatingHearts: true, musicAfterYes: false },
});
