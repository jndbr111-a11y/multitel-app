import { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import WaveSurfer from 'wavesurfer.js';
import { Mic, Square, Save, Loader2, AlertCircle, Trash2, Monitor, Settings2, FileText, Tag as TagIcon, X } from 'lucide-react';
import { saveMeeting, getTemplates, getTags, saveTemplate, type MeetingTemplate, type Tag } from '../services/db';
import { transcribeAudio } from '../services/gemini';
import { cn } from '../lib/utils';
import { useSettings } from '../context/SettingsContext';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from '../lib/i18n';

export default function Recorder() {
  const navigate = useNavigate();
  const location = useLocation();
  const { language: defaultLanguage } = useSettings();
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const { t, language: appLanguage } = useTranslation();
  
  // Configuration State
  const [title, setTitle] = useState(location.state?.title || '');
  const [platform, setPlatform] = useState<'Meet' | 'Teams' | 'In-Person'>(location.state?.platform || 'In-Person');
  const [participants, setParticipants] = useState(location.state?.participants || '');
  const [context, setContext] = useState('');
  const [language, setLanguage] = useState<'en' | 'af'>(defaultLanguage);
  const [recordingMode, setRecordingMode] = useState<'mic' | 'mixed'>('mic'); // 'mixed' includes system audio
  const [dialect, setDialect] = useState('');
  const [useHighAccuracy, setUseHighAccuracy] = useState(false);
  
  // Template & Tag State
  const [templates, setTemplates] = useState<MeetingTemplate[]>([]);
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [isSelectingTags, setIsSelectingTags] = useState(false);

  // Refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const waveformRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);

  // Initialize WaveSurfer
  useEffect(() => {
    loadTemplatesAndTags();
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

  const loadTemplatesAndTags = async () => {
    try {
      const [loadedTemplates, loadedTags] = await Promise.all([
        getTemplates(),
        getTags()
      ]);
      setTemplates(loadedTemplates);
      setAvailableTags(loadedTags);
    } catch (error) {
      console.error("Failed to load templates or tags", error);
    }
  };

  const applyTemplate = (template: MeetingTemplate) => {
    if (template.platform) setPlatform(template.platform);
    if (template.language) setLanguage(template.language);
    if (template.participants) setParticipants(template.participants.join(', '));
    if (template.context) setContext(template.context);
    if (template.tags) setSelectedTags(template.tags);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, []);

  const cleanupResources = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamsRef.current.forEach(stream => {
      stream.getTracks().forEach(track => track.stop());
    });
    streamsRef.current = [];
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
  };

  const startRecording = async () => {
    try {
      const streams: MediaStream[] = [];
      let finalStream: MediaStream;

      if (recordingMode === 'mixed') {
        // 1. Get System Audio (via Screen Share)
        // Note: User must select "Share Tab audio" in the browser prompt
        const displayStream = await navigator.mediaDevices.getDisplayMedia({ 
          video: true, 
          audio: true 
        });
        streams.push(displayStream);

        // 2. Get Microphone Audio
        const micStream = await navigator.mediaDevices.getUserMedia({ 
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          } 
        });
        streams.push(micStream);

        // 3. Mix them
        const audioContext = new AudioContext();
        audioContextRef.current = audioContext;
        const dest = audioContext.createMediaStreamDestination();

        // Add Mic
        if (micStream.getAudioTracks().length > 0) {
          const micSource = audioContext.createMediaStreamSource(micStream);
          micSource.connect(dest);
        }

        // Add System Audio
        if (displayStream.getAudioTracks().length > 0) {
          const sysSource = audioContext.createMediaStreamSource(displayStream);
          sysSource.connect(dest);
        } else {
          alert("No system audio detected. Did you check 'Share tab audio'?");
        }

        finalStream = dest.stream;

        // Stop recording if user stops screen share
        displayStream.getVideoTracks()[0].onended = () => {
          stopRecording();
        };

      } else {
        // Simple Mic Recording
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streams.push(stream);
        finalStream = stream;
      }

      streamsRef.current = streams;

      // Initialize MediaRecorder
      const mediaRecorder = new MediaRecorder(finalStream, {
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
        cleanupResources();
      };

      mediaRecorder.start(1000); // Slice every second for safety
      setIsRecording(true);
      
      // Timer
      setDuration(0);
      timerRef.current = setInterval(() => {
        setDuration(prev => prev + 1);
      }, 1000);

    } catch (err) {
      console.error('Error starting recording:', err);
      alert('Could not start recording. Please check permissions and try again.');
      cleanupResources();
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
  };

  const discardRecording = () => {
    setAudioBlob(null);
    setDuration(0);
    if (wavesurferRef.current) {
      wavesurferRef.current.empty();
    }
    cleanupResources();
  };

  const handleSave = async () => {
    if (!audioBlob || !title) return;

    setIsProcessing(true);
    const id = crypto.randomUUID();

    try {
      const model = useHighAccuracy 
        ? 'gemini-3.1-pro-preview' 
        : 'gemini-3-flash-preview';

      // 1. Save initial record
      await saveMeeting({
        id,
        title,
        date: new Date(),
        duration,
        audioBlob,
        participants: participants.split(',').map(p => p.trim()).filter(Boolean),
        platform,
        language,
        context,
        dialect,
        model,
        status: 'processing',
        tags: selectedTags
      });

      // 2. Start transcription (async)
      try {
        const result = await transcribeAudio(audioBlob, language, context, dialect, model);
        
        await saveMeeting({
          id,
          title,
          date: new Date(),
          duration,
          audioBlob,
          participants: participants.split(',').map(p => p.trim()).filter(Boolean),
          platform,
          language,
          context,
          dialect,
          model,
          status: 'completed',
          transcript: result.text,
          transcriptSegments: result.segments,
          tags: selectedTags
        });
        
        navigate(`/meeting/${id}`);
      } catch (err) {
        console.error("Transcription failed", err);
        // Update status to failed but keep the audio
        await saveMeeting({
          id,
          title,
          date: new Date(),
          duration,
          audioBlob,
          participants: participants.split(',').map(p => p.trim()).filter(Boolean),
          platform,
          language,
          context,
          dialect,
          model,
          status: 'failed',
          summary: 'Transcription failed. Audio saved.',
          tags: selectedTags
        });
        navigate(`/meeting/${id}`);
      }

    } catch (error) {
      console.error('Error saving meeting:', error);
      setIsProcessing(false);
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">{t('recorder_title')}</h1>
        <p className="text-slate-500">{t('recorder_subtitle')}</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-8">
        {/* Configuration */}
        <AnimatePresence>
          {!isRecording && !audioBlob && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="space-y-6 mb-8 overflow-hidden"
            >
              {/* Template Selector */}
              {templates.length > 0 && (
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mb-6">
                  <label className="block text-sm font-medium text-slate-700 mb-2 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-teal-600" />
                    {t('load_template' as any)}
                  </label>
                  <select
                    onChange={(e) => {
                      const template = templates.find(t => t.id === e.target.value);
                      if (template) applyTemplate(template);
                    }}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-500 focus:outline-none bg-white"
                    defaultValue=""
                  >
                    <option value="" disabled>{t('select_template' as any)}</option>
                    {templates.map(template => (
                      <option key={template.id} value={template.id}>{template.name}</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">{t('meeting_title_label')}</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('meeting_title_placeholder')}
                  className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">{t('platform_label')}</label>
                  <select 
                    value={platform} 
                    onChange={(e) => {
                      setPlatform(e.target.value as any);
                      // Auto-select recording mode based on platform
                      if (e.target.value === 'Meet' || e.target.value === 'Teams') {
                        setRecordingMode('mixed');
                      } else {
                        setRecordingMode('mic');
                      }
                    }}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="In-Person">In-Person</option>
                    <option value="Meet">Google Meet</option>
                    <option value="Teams">Microsoft Teams</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">{t('language_label')}</label>
                  <select 
                    value={language} 
                    onChange={(e) => setLanguage(e.target.value as any)}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="en">English</option>
                    <option value="af">Afrikaans</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">{t('dialect_label')}</label>
                  <input
                    type="text"
                    value={dialect}
                    onChange={(e) => setDialect(e.target.value)}
                    placeholder={language === 'af' ? t('dialect_placeholder_af') : t('dialect_placeholder_en')}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">{t('participants_label')}</label>
                  <input
                    type="text"
                    value={participants}
                    onChange={(e) => setParticipants(e.target.value)}
                    placeholder={t('participants_placeholder')}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>

                <div className="flex items-end">
                  <label className="flex items-center gap-3 p-2.5 border border-slate-200 rounded-lg w-full cursor-pointer hover:bg-slate-50 transition-colors h-[42px]">
                    <input 
                      type="checkbox"
                      checked={useHighAccuracy}
                      onChange={(e) => setUseHighAccuracy(e.target.checked)}
                      className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                    />
                    <div className="leading-none">
                      <span className="text-sm font-medium text-slate-900">{t('high_accuracy_mode')}</span>
                      <span className="ml-2 text-xs text-slate-500">{t('high_accuracy_desc')}</span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Recording Mode Toggle */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <label className="block text-sm font-medium text-slate-700 mb-3">{t('audio_source_label')}</label>
                <div className="flex gap-4">
                  <button
                    onClick={() => setRecordingMode('mic')}
                    className={cn(
                      "flex-1 py-3 px-4 rounded-lg border text-sm font-medium transition-all flex items-center justify-center gap-2",
                      recordingMode === 'mic' 
                        ? "bg-white border-blue-500 text-blue-600 shadow-sm ring-1 ring-blue-500" 
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    <Mic className="w-4 h-4" />
                    {t('mic_only')}
                  </button>
                  <button
                    onClick={() => setRecordingMode('mixed')}
                    className={cn(
                      "flex-1 py-3 px-4 rounded-lg border text-sm font-medium transition-all flex items-center justify-center gap-2",
                      recordingMode === 'mixed' 
                        ? "bg-white border-blue-500 text-blue-600 shadow-sm ring-1 ring-blue-500" 
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    <Monitor className="w-4 h-4" />
                    {t('mic_system')}
                  </button>
                </div>
                <p className="text-xs text-slate-500 mt-2">
                  {recordingMode === 'mixed' 
                    ? t('mic_system_desc') 
                    : t('mic_only_desc')}
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">{t('context_label')}</label>
                <textarea
                  value={context}
                  onChange={(e) => setContext(e.target.value)}
                  placeholder={t('context_placeholder')}
                  className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none h-24 resize-none"
                />
                <p className="text-xs text-slate-500 mt-1">
                  {t('context_help')}
                </p>
              </div>

              {/* Tags Selection */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2 flex items-center gap-2">
                  <TagIcon className="w-4 h-4 text-indigo-500" />
                  {t('tags_desc' as any)}
                </label>
                <div className="flex flex-wrap gap-2 mb-2">
                  {selectedTags.map(tagId => {
                    const tag = availableTags.find(t => t.id === tagId);
                    if (!tag) return null;
                    return (
                      <span 
                        key={tag.id} 
                        className="px-2 py-1 rounded-full text-xs font-medium text-white flex items-center gap-1 shadow-sm"
                        style={{ backgroundColor: tag.color }}
                      >
                        {tag.name}
                        <button 
                          onClick={() => setSelectedTags(prev => prev.filter(id => id !== tag.id))}
                          className="hover:bg-black/20 rounded-full p-0.5 transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                  <button
                    onClick={() => setIsSelectingTags(!isSelectingTags)}
                    className="text-xs flex items-center gap-1 text-slate-500 hover:text-indigo-600 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 px-2 py-1 rounded-full transition-all"
                  >
                    <TagIcon className="w-3 h-3" />
                    {t('add_tag' as any)}
                  </button>
                </div>
                
                {isSelectingTags && (
                  <div className="bg-white border border-slate-200 rounded-lg p-2 shadow-sm max-h-48 overflow-y-auto">
                    {availableTags.length === 0 ? (
                      <p className="text-xs text-slate-400 p-2 italic">{t('no_tags' as any)}</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {availableTags.filter(t => !selectedTags.includes(t.id)).map(tag => (
                          <button
                            key={tag.id}
                            onClick={() => {
                              setSelectedTags([...selectedTags, tag.id]);
                              setIsSelectingTags(false);
                            }}
                            className="text-left px-2 py-1.5 text-sm rounded hover:bg-slate-50 flex items-center gap-2 text-slate-700"
                          >
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: tag.color }} />
                            <span className="truncate">{tag.name}</span>
                          </button>
                        ))}
                        {availableTags.every(t => selectedTags.includes(t.id)) && (
                          <p className="text-xs text-slate-400 p-2 italic col-span-2">All tags selected</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Save as Template Button */}
              <div className="pt-4 border-t border-slate-100 flex justify-end">
                <button
                  onClick={() => {
                    const name = prompt(t('template_name' as any));
                    if (name) {
                      saveTemplate({
                        id: crypto.randomUUID(),
                        name,
                        platform,
                        language,
                        participants: participants.split(',').map(p => p.trim()).filter(Boolean),
                        context,
                        tags: selectedTags
                      }).then(() => {
                        loadTemplatesAndTags();
                        alert(t('template_loaded' as any).replace('loaded', 'saved')); // Reusing string or adding new one
                      });
                    }
                  }}
                  className="text-sm text-teal-600 hover:text-teal-700 font-medium flex items-center gap-2"
                >
                  <FileText className="w-4 h-4" />
                  {t('save_as_template' as any)}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Recorder UI */}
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
                  onClick={handleSave}
                  className="px-6 py-3 rounded-xl bg-blue-600 text-white font-medium hover:bg-blue-700 shadow-lg shadow-blue-600/20 flex items-center gap-2"
                >
                  <Save className="w-5 h-5" />
                  {t('save_transcribe')}
                </motion.button>
              </div>
            )}
          </div>
          
          {isRecording && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mt-4 flex items-center gap-2 text-red-500"
            >
              <motion.div 
                animate={{ opacity: [1, 0.5, 1] }}
                transition={{ duration: 1.5, repeat: Infinity }}
                className="w-2 h-2 rounded-full bg-red-500" 
              />
              <span className="text-sm font-medium">
                {recordingMode === 'mixed' ? t('recording_mixed') : t('recording_mic')}
              </span>
            </motion.div>
          )}
        </div>

        {isProcessing && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-center py-8"
          >
            <Loader2 className="w-10 h-10 text-blue-600 animate-spin mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-slate-900">{t('processing_title')}</h3>
            <p className="text-slate-500">{t('processing_desc')}</p>
            <p className="text-xs text-slate-400 mt-2">{t('processing_wait')}</p>
          </motion.div>
        )}

        <div className="bg-blue-50 p-4 rounded-lg flex gap-3 items-start">
          <AlertCircle className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div className="text-sm text-blue-800">
            <p className="font-semibold mb-1">{t('legal_compliance')}</p>
            <p>{t('legal_desc')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
