import { useState, useRef, useEffect } from 'react';
import { Mic, Square, Pause, Play, Loader2 } from 'lucide-react';

export default function AudioRecorder({ 
  onRecordingComplete, 
  onTranscriptionUpdate,
  language
}: { 
  onRecordingComplete: (blob: Blob) => void,
  onTranscriptionUpdate: (text: string) => void,
  language: string
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    // Initialize SpeechRecognition
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language;

      recognition.onresult = (event: any) => {
        let finalTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript + ' ';
          }
        }
        if (finalTranscript.trim()) {
          onTranscriptionUpdate(finalTranscript.trim());
        }
      };

      recognition.onend = () => {
        // Automatically restart if still supposed to be recording
        if (isRecording && !isPaused) {
          console.log('Recognition ended, restarting...');
          try {
            recognition.start();
          } catch (e) {
            console.error('Error restarting recognition:', e);
          }
        }
      };

      recognitionRef.current = recognition;
    }

    return () => {
      if (recognitionRef.current) recognitionRef.current.stop();
    };
  }, [onTranscriptionUpdate, language, isRecording, isPaused]);

  useEffect(() => {
    if (isRecording && !isPaused) {
      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording, isPaused]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        onRecordingComplete(audioBlob);
        stream.getTracks().forEach(track => track.stop());
        if (recognitionRef.current) recognitionRef.current.stop();
      };

      mediaRecorder.start();
      if (recognitionRef.current) recognitionRef.current.start();
      setIsRecording(true);
      setIsPaused(false);
      setRecordingTime(0);
    } catch (error) {
      console.error('Error accessing microphone:', error);
      alert('Could not access microphone. Please check permissions.');
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.pause();
      if (recognitionRef.current) recognitionRef.current.stop();
      setIsPaused(true);
    }
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      mediaRecorderRef.current.resume();
      if (recognitionRef.current) recognitionRef.current.start();
      setIsPaused(false);
    }
  };

  const stopRecording = () => {
    console.log('Stop recording button clicked');
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      console.log('Stopping media recorder');
      mediaRecorderRef.current.stop();
    }
    if (recognitionRef.current) {
      console.log('Stopping recognition');
      recognitionRef.current.stop();
    }
    console.log('Resetting state');
    setIsRecording(false);
    setIsPaused(false);
    setRecordingTime(0);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-slate-900">Multitel Recorder</h3>
        {isRecording && (
          <div className="flex items-center gap-2 text-red-500 font-mono">
            <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            {formatTime(recordingTime)}
          </div>
        )}
      </div>
      
      <div className="flex items-center gap-2">
        {!isRecording ? (
          <button onClick={startRecording} className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700">
            <Mic className="w-4 h-4" /> Begin Opname
          </button>
        ) : (
          <>
            {isPaused ? (
              <button onClick={resumeRecording} className="flex items-center gap-2 bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700">
                <Play className="w-4 h-4" /> Hervat
              </button>
            ) : (
              <button onClick={pauseRecording} className="flex items-center gap-2 bg-yellow-600 text-white px-4 py-2 rounded-lg hover:bg-yellow-700">
                <Pause className="w-4 h-4" /> Pouse
              </button>
            )}
            <button onClick={stopRecording} className="flex items-center gap-2 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700">
              <Square className="w-4 h-4" /> Stop
            </button>
          </>
        )}
      </div>
    </div>
  );
}
