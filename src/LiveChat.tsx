import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  Check, CheckCheck, LoaderCircle, Mic, MoreVertical, Paperclip, Send, Square, X,
} from "lucide-react";
import {
  collection, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp,
  setDoc, updateDoc, type Timestamp,
} from "firebase/firestore";
import { signInAnonymously, type User } from "firebase/auth";
import {
  auth, db, recipientChatAuth, recipientChatDb,
} from "./firebase";
import { uploadChatAttachment, uploadChatVoice } from "./services";
import type { Proposal } from "./types";
import "./LiveChat.css";

type Props = {
  proposal: Proposal;
  role: "owner" | "recipient";
  onClose: () => void;
};

type ChatMessage = {
  id: string;
  senderUid: string;
  senderRole: "owner" | "recipient";
  type: "text" | "voice" | "image" | "video";
  text: string;
  audioUrl?: string;
  mediaUrl?: string;
  createdAt?: Timestamp | number;
  status: "sent" | "delivered" | "read";
};

type ChatSession = {
  recipientUid: string;
  recipientName: string;
  senderName: string;
  ownerOnline?: boolean;
  ownerTyping?: boolean;
  ownerLastActive?: Timestamp;
  recipientOnline?: boolean;
  recipientTyping?: boolean;
  recipientLastActive?: Timestamp;
};

const chatRefFor = (proposalId: string, database = db!) => doc(database, "proposalChats", proposalId);
const messagesRefFor = (proposalId: string, database = db!) => collection(database, "proposalChats", proposalId, "messages");
const timeOf = (value: Timestamp | number | undefined) => typeof value === "number" ? value : value?.toMillis() || 0;
function chatError(reason: unknown, action: string) {
  const code = reason instanceof Error ? (reason as Error & { code?: string }).code : undefined;
  if (code === "auth/admin-restricted-operation" || code === "auth/operation-not-allowed") {
    return "Live chat needs Anonymous sign-in enabled in Firebase Console: Authentication → Sign-in method → Anonymous. Enable it, then reload this page.";
  }
  if (code === "auth/unauthorized-domain") {
    return "This site’s domain isn’t authorized for Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains.";
  }
  if (code === "permission-denied") {
    return `Firebase denied access while ${action}. Deploy this project's chat rules from the repository root with: npx firebase-tools deploy --only firestore:rules --project just-us-667d9`;
  }
  return reason instanceof Error ? reason.message : `Could not ${action}.`;
}
let anonymousSignInPromise: Promise<User> | null = null;

function currentParticipant(role: Props["role"]) {
  const participantAuth = role === "recipient" ? recipientChatAuth : auth;
  if (!participantAuth) throw new Error("Chat is unavailable until Firebase is configured.");
  if (role === "owner" && participantAuth.currentUser) return Promise.resolve(participantAuth.currentUser);
  if (role === "recipient" && participantAuth.currentUser?.isAnonymous) return Promise.resolve(participantAuth.currentUser);
  if (!anonymousSignInPromise) {
    anonymousSignInPromise = signInAnonymously(participantAuth)
      .then((credential) => credential.user)
      .finally(() => { anonymousSignInPromise = null; });
  }
  return anonymousSignInPromise;
}

async function prepareSession(proposal: Proposal, role: Props["role"]) {
  const participantDb = role === "recipient" ? recipientChatDb : db;
  if (!participantDb) throw new Error("Chat is unavailable until Firebase is configured.");
  const user = await currentParticipant(role);
  const reference = chatRefFor(proposal.id, participantDb);
  await runTransaction(participantDb, async (transaction) => {
    const existing = await transaction.get(reference);
    if (existing.exists()) {
      const current = existing.data() as ChatSession;
      if (role === "recipient" && current.recipientUid !== user.uid) {
        throw new Error("This private conversation is already connected to another recipient session.");
      }
      if (role === "owner" && current.recipientUid === user.uid) {
        throw new Error("Open this conversation from the recipient’s shared link instead.");
      }
      return;
    }
    if (role === "owner") throw new Error("The recipient hasn’t opened the conversation yet.");
    transaction.set(reference, {
      slug: proposal.slug,
      recipientUid: user.uid,
      recipientName: proposal.recipientName || "You",
      senderName: proposal.senderName || "Someone special",
      ownerOnline: false,
      ownerTyping: false,
      recipientOnline: false,
      recipientTyping: false,
      createdAt: serverTimestamp(),
      recipientLastActive: serverTimestamp(),
    });
  });
  return user;
}

export function ChatLauncher({ proposal }: {
  proposal: Proposal;
}) {
  const [session, setSession] = useState<ChatSession | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const recipientWasOnline = useRef(false);

  useEffect(() => {
    if (!db || proposal.status !== "published") return;
    return onSnapshot(chatRefFor(proposal.id, db), (snapshot) => {
      if (!snapshot.exists()) {
        setSession(null);
        recipientWasOnline.current = false;
        return;
      }
      const data = snapshot.data() as ChatSession;
      const recipientOnline = Boolean(data.recipientOnline && Date.now() - timeOf(data.recipientLastActive) < 40_000);
      const next = { ...data, recipientOnline };
      setSession(next);
      if (recipientOnline && !recipientWasOnline.current) setOpen(true);
      recipientWasOnline.current = recipientOnline;
      setError("");
    }, (reason) => setError(chatError(reason, "connecting to this conversation")));
  }, [proposal.id, proposal.status]);

  if (!session) return error ? <p className="chat-launcher-error" role="alert">{error}</p> : null;
  return <>
    {!open && <button type="button" className="chat-launcher-button" onClick={() => setOpen(true)}>
      <span className={`chat-online-dot ${session.recipientOnline ? "online" : ""}`} />
      {session.recipientOnline ? `${session.recipientName} is here` : `Chat with ${session.recipientName}`}
    </button>}
    {open && <LiveChatPanel proposal={proposal} role="owner" onClose={() => setOpen(false)} />}
  </>;
}

export function LiveChatPanel({ proposal, role, onClose }: Props) {
  const participantDb = role === "recipient" ? recipientChatDb : db;
  const [userUid, setUserUid] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [session, setSession] = useState<ChatSession | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const typingTimerRef = useRef<number | undefined>(undefined);
  const visibilityHandlerRef = useRef<(() => void) | null>(null);
  const receiptsRef = useRef(new Set<string>());
  const messageListRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const attachmentRef = useRef<HTMLInputElement>(null);
  const rolePrefix = role === "owner" ? "owner" : "recipient";
  const chatReady = Boolean(session);
  const peerName = role === "owner" ? session?.recipientName || proposal.recipientName : proposal.senderName;
  const peerLastActive = role === "owner" ? session?.recipientLastActive : session?.ownerLastActive;
  const peerOnline = now - timeOf(peerLastActive) < 40_000;
  const peerTyping = Boolean(role === "owner" ? session?.recipientTyping : session?.ownerTyping)
    && now - timeOf(peerLastActive) < 8_000;

  useEffect(() => {
    let active = true;
    let unsubscribeSession: (() => void) | undefined;
    let unsubscribeMessages: (() => void) | undefined;
    let presenceTimer: number | undefined;
    let activeUserUid = "";
    void prepareSession(proposal, role).then((user) => {
      if (!active || !participantDb) return;
      activeUserUid = user.uid;
      setUserUid(user.uid);
      const sessionRef = chatRefFor(proposal.id, participantDb);
      unsubscribeSession = onSnapshot(sessionRef, (snapshot) => {
        if (!snapshot.exists()) {
          setError("This conversation is no longer available.");
          return;
        }
        setSession(snapshot.data() as ChatSession);
      }, (reason) => setError(chatError(reason, "loading conversation status")));
      unsubscribeMessages = onSnapshot(query(messagesRefFor(proposal.id, participantDb), orderBy("createdAt", "asc")), (snapshot) => {
        const next = snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as ChatMessage));
        setMessages(next);
        for (const message of next) {
          if (message.senderUid !== user.uid && message.status === "sent" && !receiptsRef.current.has(message.id)) {
            receiptsRef.current.add(message.id);
            void updateDoc(doc(messagesRefFor(proposal.id, participantDb), message.id), { status: "delivered" })
              .catch((reason: unknown) => setError(chatError(reason, "updating message delivery")));
          }
        }
      }, (reason) => setError(chatError(reason, "loading messages")));
      const updatePresence = (online: boolean, clearTyping = false) => updateDoc(sessionRef, {
        [`${rolePrefix}Online`]: online,
        [`${rolePrefix}LastActive`]: serverTimestamp(),
        ...(clearTyping ? { [`${rolePrefix}Typing`]: false } : {}),
      }).catch((reason: unknown) => setError(chatError(reason, "updating chat presence")));
      void updatePresence(true);
      presenceTimer = window.setInterval(() => {
        if (document.visibilityState === "visible") void updatePresence(true);
      }, 15_000);
      const handleVisibility = () => {
        const visible = document.visibilityState === "visible";
        void updatePresence(visible, !visible);
      };
      visibilityHandlerRef.current = handleVisibility;
      document.addEventListener("visibilitychange", handleVisibility);
      window.setTimeout(() => inputRef.current?.focus(), 100);
    }).catch((reason: unknown) => {
      if (active)       setError(chatError(reason, "opening this conversation"));
    });
    const clock = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => {
      active = false;
      window.clearInterval(clock);
      if (presenceTimer !== undefined) window.clearInterval(presenceTimer);
      unsubscribeSession?.();
      unsubscribeMessages?.();
      if (visibilityHandlerRef.current) document.removeEventListener("visibilitychange", visibilityHandlerRef.current);
      if (typingTimerRef.current !== undefined) window.clearTimeout(typingTimerRef.current);
      if (activeUserUid && participantDb) {
        void updateDoc(chatRefFor(proposal.id, participantDb), {
          [`${rolePrefix}Online`]: false,
          [`${rolePrefix}Typing`]: false,
          [`${rolePrefix}LastActive`]: serverTimestamp(),
        }).catch((reason: unknown) => console.error("Could not close chat presence:", reason));
      }
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [proposal.id, proposal.slug, role, rolePrefix, participantDb]);

  useEffect(() => {
    if (!chatReady || !userUid || !participantDb) return;
    if (typingTimerRef.current !== undefined) window.clearTimeout(typingTimerRef.current);
    const isTyping = Boolean(input.trim());
    typingTimerRef.current = window.setTimeout(() => {
      void updateDoc(chatRefFor(proposal.id, participantDb), {
        [`${rolePrefix}Typing`]: isTyping,
        [`${rolePrefix}LastActive`]: serverTimestamp(),
      })
        .catch((reason: unknown) => setError(        chatError(reason, "updating typing status")));
    }, isTyping ? 250 : 0);
    return () => {
      if (typingTimerRef.current !== undefined) window.clearTimeout(typingTimerRef.current);
    };
  }, [input, chatReady, userUid, proposal.id, rolePrefix, participantDb]);

  useEffect(() => {
    if (!userUid || !participantDb || document.visibilityState !== "visible") return;
    for (const message of messages) {
      if (message.senderUid !== userUid && message.status === "delivered" && !receiptsRef.current.has(`read:${message.id}`)) {
        receiptsRef.current.add(`read:${message.id}`);
        window.setTimeout(() => {
          void updateDoc(doc(messagesRefFor(proposal.id, participantDb), message.id), { status: "read" })
            .catch((reason: unknown) => setError(chatError(reason, "updating read receipt")));
        }, 650);
      }
    }
  }, [messages, userUid, proposal.id, participantDb]);

  useEffect(() => {
    if (!messageListRef.current) return;
    messageListRef.current.scrollTop = messageListRef.current.scrollHeight;
  }, [messages, peerTyping]);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      setRecordingSeconds((seconds) => {
        if (seconds >= 119) {
          window.setTimeout(() => recorderRef.current?.stop(), 0);
          return 120;
        }
        return seconds + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  const addMessage = async (text: string, audioUrl?: string) => {
    if (!participantDb || !userUid) throw new Error("The conversation is not connected yet.");
    const messageRef = doc(messagesRefFor(proposal.id, participantDb));
    await setDoc(messageRef, {
      senderUid: userUid,
      senderRole: role,
      type: audioUrl ? "voice" : "text",
      text,
      ...(audioUrl ? { audioUrl } : {}),
      createdAt: serverTimestamp(),
      status: "sent",
    });
  };

  const sendText = async (event: FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    setError("");
    try {
      await addMessage(text);
      setInput("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Message could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const sendVoice = async (audio: Blob) => {
    if (!participantDb || !userUid) {
      setError("The conversation is not connected yet.");
      return;
    }
    setSending(true);
    setError("");
    const messageRef = doc(messagesRefFor(proposal.id, participantDb));
    try {
      const audioUrl = await uploadChatVoice(audio, userUid, proposal.id);
      await setDoc(messageRef, {
        senderUid: userUid,
        senderRole: role,
        type: "voice",
        text: "",
        audioUrl,
        createdAt: serverTimestamp(),
        status: "sent",
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Voice note could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const sendAttachment = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !participantDb || !userUid || sending) return;
    setSending(true);
    setError("");
    try {
      const attachment = await uploadChatAttachment(file, userUid, proposal.id);
      await setDoc(doc(messagesRefFor(proposal.id, participantDb)), {
        senderUid: userUid,
        senderRole: role,
        type: attachment.type,
        text: "",
        mediaUrl: attachment.url,
        createdAt: serverTimestamp(),
        status: "sent",
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The attachment could not be sent.");
    } finally {
      setSending(false);
    }
  };

  const startRecording = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice recording isn’t supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      setRecordingSeconds(0);
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        setError("The voice recording stopped unexpectedly. Please try again.");
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        const audio = new Blob(chunksRef.current, { type: recorder.mimeType || chunksRef.current[0]?.type || "audio/webm" });
        if (!audio.size) {
          setError("No audio was captured. Check your microphone and try again.");
          return;
        }
        if (audio.size >= 8 * 1024 * 1024) {
          setError("That voice note is too large. Please record a shorter note.");
          return;
        }
        void sendVoice(audio);
      };
      recorder.start();
      setRecording(true);
    } catch (reason) {
      const name = reason instanceof DOMException ? reason.name : "";
      setError(name === "NotAllowedError" || name === "SecurityError"
        ? "Allow microphone access in your browser to record a voice note."
        : "We couldn’t access your microphone. Check your device and try again.");
    }
  };

  const toggleRecording = () => {
    if (recording) recorderRef.current?.stop();
    else void startRecording();
  };
  const formatTime = (timestamp?: Timestamp | number) => {
    const time = timeOf(timestamp);
    return time ? new Date(time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Just now";
  };
  const duration = `${Math.floor(recordingSeconds / 60)}:${String(recordingSeconds % 60).padStart(2, "0")}`;

  return createPortal(<div className={`live-chat-overlay chat-${role}`} role="dialog" aria-modal="true" aria-label={`Chat with ${peerName || "your person"}`}>
    <section className="live-chat-panel">
      <header className="live-chat-header">
        <div className="chat-avatar">{(peerName || "?").trim().charAt(0).toUpperCase()}</div>
        <div className="chat-header-copy">
          <strong>{peerName || "Your person"}</strong>
          <span className={peerOnline ? "chat-active" : ""}>{peerTyping ? "Typing..." : peerOnline ? "Active now" : "Away"}</span>
        </div>
        <button type="button" className="chat-icon-button" aria-label="Conversation options" title="Private conversation"><MoreVertical size={19} /></button>
        <button type="button" className="chat-icon-button" onClick={onClose} aria-label="Close conversation"><X size={19} /></button>
      </header>

      <div className="live-chat-messages" ref={messageListRef} aria-live="polite">
        {messages.length === 0 && <div className="chat-empty-state">
          <span className="chat-empty-heart">♡</span>
          <strong>A little space for the two of you.</strong>
          <p>Take your time. This conversation is private.</p>
        </div>}
        {messages.map((message) => {
          const mine = message.senderUid === userUid;
          return <div className={`chat-message-row ${mine ? "mine" : "theirs"}`} key={message.id}>
            <div className={`chat-bubble ${mine ? "mine" : "theirs"}`}>
              {message.type === "voice" && message.audioUrl
                ? <audio className="chat-audio" controls preload="metadata" src={message.audioUrl}>Audio playback is not supported in this browser.</audio>
                : message.type === "image" && message.mediaUrl
                  ? <img className="chat-image" src={message.mediaUrl} alt="Shared in chat" loading="lazy" />
                  : message.type === "video" && message.mediaUrl
                    ? <video className="chat-video" controls playsInline preload="metadata" src={message.mediaUrl}>Video playback is not supported in this browser.</video>
                    : <span>{message.text}</span>}
              <div className="chat-message-meta"><time>{formatTime(message.createdAt)}</time>{mine && <span className={`chat-receipt ${message.status}`} aria-label={message.status === "read" ? "Seen" : message.status === "delivered" ? "Delivered" : "Sent"}>{message.status === "sent" ? <Check size={14} /> : <CheckCheck size={16} />}</span>}</div>
            </div>
          </div>;
        })}
        {peerTyping && <div className="chat-typing" aria-label={`${peerName} is typing`}><i /><i /><i /></div>}
      </div>

      {error && <p className="chat-error" role="alert">{error}</p>}
      <form className="live-chat-composer" onSubmit={(event) => void sendText(event)}>
        <input ref={attachmentRef} className="chat-attachment-input" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={(event) => void sendAttachment(event)} aria-label="Choose an image or video attachment" />
        <button type="button" className="chat-icon-button" onClick={() => attachmentRef.current?.click()} disabled={sending || recording || !userUid} aria-label="Attach an image or video" title="Attach an image or video">
          {sending ? <LoaderCircle size={17} className="spin" /> : <Paperclip size={18} />}
        </button>
        <button type="button" className={`chat-icon-button chat-record-button ${recording ? "recording" : ""}`} onClick={toggleRecording} disabled={sending || !userUid} aria-label={recording ? "Stop recording" : "Record a voice note"}>
          {recording ? <Square size={16} fill="currentColor" /> : <Mic size={19} />}
        </button>
        {recording
          ? <div className="chat-recording-status"><span className="recording-pulse" /> Recording voice note <time>{duration}</time></div>
          : <input ref={inputRef} value={input} onChange={(event) => setInput(event.target.value)} placeholder="Type a message..." maxLength={4000} disabled={sending || !userUid} aria-label="Type a message" />}
        <button type={recording ? "button" : "submit"} className="chat-send-button" onClick={recording ? toggleRecording : undefined} disabled={sending || (!recording && !input.trim()) || !userUid} aria-label={recording ? "Finish voice note" : "Send message"}>
          {sending ? <LoaderCircle size={18} className="spin" /> : recording ? <Square size={15} fill="currentColor" /> : <Send size={17} />}
        </button>
      </form>
      <p className="chat-privacy-note">{sending ? "Sending securely..." : "A private conversation, just between you two."}</p>
    </section>
  </div>, document.body);
}
