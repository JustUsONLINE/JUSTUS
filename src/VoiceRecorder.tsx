import { useEffect, useRef, useState } from "react";
import { AudioLines, Circle, Mic2, Square, Trash2 } from "lucide-react";

type Props = {
  existingUrl?: string;
  disabled?: boolean;
  onRecorded: (recording: Blob) => void;
  onRemove: () => void;
  onError: (message: string) => void;
};

const maxDurationSeconds = 120;
const maxSizeBytes = 15 * 1024 * 1024;

export default function VoiceRecorder({ existingUrl, disabled = false, onRecorded, onRemove, onError }: Props) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const previewRef = useRef("");
  const secondsRef = useRef(0);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (recorder?.state === "recording") {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.stop();
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      secondsRef.current += 1;
      setSeconds(secondsRef.current);
      if (secondsRef.current >= maxDurationSeconds) recorderRef.current?.stop();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  const start = async () => {
    onError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onError("Voice recording isn’t supported in this browser.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (reason) {
      const name = reason instanceof DOMException ? reason.name : "";
      onError(name === "NotAllowedError" || name === "SecurityError"
        ? "Allow microphone access in your browser to record a voice note."
        : "We couldn’t access your microphone. Check your device and try again.");
      return;
    }
    try {
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      secondsRef.current = 0;
      setSeconds(0);
      setPreviewUrl("");
      onRemove();
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        onError("The voice recording stopped unexpectedly. Please try again.");
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        const recordingBlob = new Blob(chunksRef.current, { type: recorder.mimeType || chunksRef.current[0]?.type || "audio/webm" });
        if (!recordingBlob.size) {
          onError("No audio was captured. Check your microphone and try again.");
          return;
        }
        if (recordingBlob.size > maxSizeBytes) {
          onError("This voice note is too large. Please record a shorter note.");
          return;
        }
        const url = URL.createObjectURL(recordingBlob);
        if (previewRef.current) URL.revokeObjectURL(previewRef.current);
        previewRef.current = url;
        setPreviewUrl(url);
        onRecorded(recordingBlob);
      };
      recorder.start();
      setRecording(true);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      onError("We couldn’t start a recording on this device.");
    }
  };

  const stop = () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };

  const clear = () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = "";
    setPreviewUrl("");
    setSeconds(0);
    onRemove();
    onError("");
  };

  const audioSource = previewUrl || existingUrl;
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="voice-recorder">
      <div className="voice-recorder-heading">
        <span className="voice-recorder-icon"><Mic2 size={19} /></span>
        <div><strong>Add your voice</strong><small>A personal voice note, up to 2 minutes</small></div>
      </div>
      {audioSource ? (
        <div className="voice-recorded">
          <AudioLines size={18} />
          <audio controls preload="metadata" src={audioSource}>Audio playback is not supported in this browser.</audio>
          <button type="button" className="button-text" onClick={clear} aria-label="Remove voice recording"><Trash2 size={16} /></button>
        </div>
      ) : (
        <div className="voice-recorder-controls">
          {recording
            ? <button type="button" className="voice-record-button recording" onClick={stop}><Square size={15} fill="currentColor" /> Stop recording <span>{time}</span></button>
            : <button type="button" className="voice-record-button" onClick={() => void start()} disabled={disabled}><Circle size={15} fill="currentColor" /> Record a voice note</button>}
        </div>
      )}
    </div>
  );
}
