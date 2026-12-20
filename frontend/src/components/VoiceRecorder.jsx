import { useRef, useState } from "react";
import { Mic, Square, Loader2 } from "lucide-react";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export default function VoiceRecorder({
  onTranscribed,
  disabled,
  token,
  onStatusChange,
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop()); // Release microphone
        const audioBlob = new Blob(chunksRef.current, { type: "audio/webm" });
        await sendToBackend(audioBlob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      onStatusChange?.("listening");
    } catch {
      onStatusChange?.("idle");
      alert("Microphone access was denied or unavailable.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const sendToBackend = async (audioBlob) => {
    setIsTranscribing(true);
    onStatusChange?.("transcribing");
    try {
      const formData = new FormData();
      formData.append("file", audioBlob, "voice.webm");

      const res = await fetch(`${API_BASE}/transcribe`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Transcription failed");
      }
      const data = await res.json();
      onTranscribed(data);
    } catch (err) {
      alert(`Voice transcription error: ${err.message}`);
    } finally {
      setIsTranscribing(false);
      onStatusChange?.("idle");
    }
  };

  if (isTranscribing) {
    return (
      <button
        type="button"
        disabled
        title="Translating voice..."
        className="rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-indigo-600"
      >
        <Loader2 className="w-5 h-5 animate-spin" />
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={isRecording ? stopRecording : startRecording}
      title={isRecording ? "Stop recording" : "Speak in any language"}
      className={`p-3 rounded-xl border transition cursor-pointer ${
        isRecording
          ? "bg-red-600 text-white border-red-600 animate-pulse"
          : "bg-indigo-50 hover:bg-indigo-100 text-indigo-600 border-indigo-100"
      }`}
    >
      {isRecording ? <Square className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
    </button>
  );
}