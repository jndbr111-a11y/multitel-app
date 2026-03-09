import { useState, useRef, useEffect } from 'react';
import WaveSurfer from 'wavesurfer.js';
import { Mic, Square, Save, Loader2, AlertCircle, Trash2, Monitor, Settings2, FileText, Tag as TagIcon, X } from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from '../lib/i18n';

export default function RecorderComponent({ 
  onSave,
  onCancel,
  onTranscriptionUpdate,
  language = 'af-ZA'
}: { 
  onSave: (blob: Blob, title: string, transcription: string) => void,
  onCancel: () => void,
  onTranscriptionUpdate: (text: string) => void,
  language?: string
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcription, setTranscription] = useState('');
  const { t } = useTranslation();
  
  const [title, setTitle] = useState('');
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<any>(null);
  const chunksRef = useRef<Blob[]>([]);
  const waveformRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);

  useEffect(() => {
    if (waveformRef.current && !wavesurferRef.current) {
      wavesurferRef.current = WaveSurfer.create({
        container: waveformRef.current,
        waveColor: '#4f46e5',
        progressColor: '#818cf8',
        cursorColor: 'transparent',
        barWidth: 2,
        barGap: 3,
        height: 100,
        normalize: true,
      });
    }

    return () => {
      if (wavesurferRef.current) {
        wavesurferRef.current.destroy();
        wavesurferRef.current = null;
      }
    };
  }, []);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamsRef.current = [stream];

      // Speech Recognition
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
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
          // Clean the text: remove leading symbols, capitalize first letter
          let cleanedText = finalTranscript.trim()
            .replace(/^[^a-zA-Z0-9]+/, '') 
            .replace(/^[a-z]/, (match) => match.toUpperCase());

          setTranscription(prev => {
            const trimmedPrev = prev.trim();
            if (trimmedPrev && !trimmedPrev.endsWith('.') && !trimmedPrev.endsWith('?') && !trimmedPrev.endsWith('!')) {
                return trimmedPrev + ' ' + cleanedText;
            }
            return trimmedPrev ? trimmedPrev + ' ' + cleanedText : cleanedText;
          });
          onTranscriptionUpdate(cleanedText);
        }
      };
      recognition.onerror = (event: any) => {
        console.error('Recognition error:', event.error);
      };
      recognition.onstart = () => {
        console.log('Recognition started');
      };
      recognition.start();
      recognitionRef.current = recognition;

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus'
      });
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setAudioBlob(blob);
        if (wavesurferRef.current) {
          wavesurferRef.current.loadBlob(blob);
        }
        stream.getTracks().forEach(track => track.stop());
        if (recognitionRef.current) {
          recognitionRef.current.stop();
        }
      };

      mediaRecorder.start(1000);
      setIsRecording(true);
      setDuration(0);
      timerRef.current = setInterval(() => {
        setDuration(prev => prev + 1);
      }, 1000);

    } catch (err) {
      console.error('Error starting recording:', err);
      alert('Could not start recording.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
  };

  const discardRecording = () => {
    setAudioBlob(null);
    setDuration(0);
    if (wavesurferRef.current) {
      wavesurferRef.current.empty();
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-8">
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-2">{t('meeting_title_label')}</label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('meeting_title_placeholder')}
          className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none mb-6"
        />
      </div>

      <div className="flex flex-col items-center justify-center py-8 bg-slate-50 rounded-xl border border-dashed border-slate-200 mb-8">
        <div className="text-4xl font-mono font-bold text-slate-900 mb-8">
          {formatTime(duration)}
        </div>
        
        <div ref={waveformRef} className="w-full max-w-lg h-24 mb-8" />

        <div className="flex gap-4">
          {!isRecording && !audioBlob && (
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              onClick={startRecording}
              disabled={!title}
              className={cn(
                "w-16 h-16 rounded-full flex items-center justify-center transition-all",
                title 
                  ? "bg-red-500 hover:bg-red-600 text-white shadow-lg shadow-red-500/30" 
                  : "bg-slate-200 text-slate-400 cursor-not-allowed"
              )}
            >
              <Mic className="w-8 h-8" />
            </motion.button>
          )}

          {isRecording && (
            <motion.button
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.9 }}
              onClick={stopRecording}
              className="w-16 h-16 rounded-full bg-slate-900 text-white flex items-center justify-center hover:bg-slate-800 shadow-lg"
            >
              <Square className="w-6 h-6 fill-current" />
            </motion.button>
          )}

          {audioBlob && !isProcessing && (
            <div className="flex gap-4">
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={discardRecording}
                className="px-6 py-3 rounded-xl border border-slate-200 font-medium text-slate-600 hover:bg-slate-50 flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                {t('discard')}
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  stopRecording();
                  onSave(audioBlob, title, transcription);
                }}
                className="px-6 py-3 rounded-xl bg-blue-600 text-white font-medium hover:bg-blue-700 shadow-lg shadow-blue-600/20 flex items-center gap-2"
              >
                <Save className="w-5 h-5" />
                {t('save_transcribe')}
              </motion.button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
