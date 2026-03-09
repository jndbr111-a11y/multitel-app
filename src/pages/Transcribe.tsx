import { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload, FileAudio, Loader2, CheckCircle, AlertCircle, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { saveMeeting, type Meeting } from '../services/db';
import { transcribeAudio } from '../services/gemini';
import { useSettings } from '../context/SettingsContext';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from '../lib/i18n';

export default function Transcribe() {
  const navigate = useNavigate();
  const { language: defaultLanguage } = useSettings();
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [language, setLanguage] = useState<'en' | 'af'>(defaultLanguage);
  const { t } = useTranslation();

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      setFile(acceptedFiles[0]);
      setError(null);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'audio/*': ['.mp3', '.wav', '.m4a', '.ogg', '.webm'],
      'video/*': ['.mp4', '.mov', '.webm']
    },
    maxFiles: 1,
    multiple: false
  });

  const handleTranscribe = async () => {
    if (!file) return;

    setIsProcessing(true);
    setProgress(10); // Started

    try {
      // Create a meeting entry
      const meetingId = crypto.randomUUID();
      const newMeeting: Meeting = {
        id: meetingId,
        title: file.name.replace(/\.[^/.]+$/, ""), // Remove extension
        date: new Date(),
        duration: 0, // We don't know duration yet easily without loading it
        audioBlob: file,
        participants: ['Uploaded File'],
        platform: 'In-Person', // Default for uploads
        language: language,
        status: 'processing'
      };

      await saveMeeting(newMeeting);
      setProgress(30); // Saved to DB

      // Transcribe
      const result = await transcribeAudio(file, language);
      setProgress(80); // Transcribed

      // Update meeting with transcript
      newMeeting.transcript = result.text;
      newMeeting.transcriptSegments = result.segments;
      newMeeting.status = 'completed';
      // Ideally we'd get summary too, but let's stick to transcript for now or let the backend handle it if we had one.
      // The transcribeAudio function in gemini.ts actually returns text that might include summary if prompted.
      
      await saveMeeting(newMeeting);
      setProgress(100); // Done

      // Navigate to meeting details
      navigate(`/meeting/${meetingId}`);
    } catch (err) {
      console.error(err);
      setError(t('transcription_error'));
      setIsProcessing(false);
      
      // Update meeting status to failed if we created it
      // We'd need the ID here, but for simplicity let's just show error
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <h1 className="text-2xl font-bold text-slate-900">{t('transcribe_audio_title')}</h1>
        <p className="text-slate-500">{t('transcribe_audio_desc')}</p>
      </motion.div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-8">
        <div className="mb-6 max-w-xs">
          <label className="block text-sm font-medium text-slate-700 mb-2">
            {t('language_label')}
          </label>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as 'en' | 'af')}
            disabled={isProcessing}
            className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none disabled:opacity-50"
          >
            <option value="en">English (South Africa)</option>
            <option value="af">Afrikaans</option>
          </select>
        </div>

        <AnimatePresence mode="wait">
          {!file ? (
            <motion.div 
              key="dropzone"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.99 }}
            >
              <div 
                {...getRootProps()} 
                className={cn(
                  "border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-colors",
                  isDragActive ? "border-blue-500 bg-blue-50" : "border-slate-200 hover:border-blue-400 hover:bg-slate-50"
                )}
              >
                <input {...getInputProps()} />
                <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Upload className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-semibold text-slate-900 mb-2">
                  {isDragActive ? t('drop_file_here') : t('drag_drop_file')}
                </h3>
                <p className="text-slate-500 text-sm mb-6">
                  {t('supports_formats')}
                </p>
                <button className="bg-white border border-slate-200 text-slate-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 transition-colors">
                  {t('select_file')}
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div 
              key="file-details"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6"
            >
              <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-lg flex items-center justify-center shrink-0">
                  <FileAudio className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-medium text-slate-900 truncate">{file.name}</h4>
                  <p className="text-xs text-slate-500">
                    {(file.size / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
                {!isProcessing && (
                  <button 
                    onClick={() => setFile(null)}
                    className="text-slate-400 hover:text-red-500 transition-colors"
                  >
                    {t('change_file')}
                  </button>
                )}
              </div>

              {error && (
                <div className="flex items-center gap-2 text-red-600 bg-red-50 p-4 rounded-lg text-sm">
                  <AlertCircle className="w-4 h-4" />
                  {error}
                </div>
              )}

              {isProcessing ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-sm text-slate-600">
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {t('processing_file')}
                    </span>
                    <span>{progress}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <motion.div 
                      className="h-full bg-blue-600"
                      initial={{ width: 0 }}
                      animate={{ width: `${progress}%` }}
                      transition={{ duration: 0.5 }}
                    />
                  </div>
                  <p className="text-xs text-slate-400 text-center">
                    {t('transcribe_processing_wait')}
                  </p>
                </div>
              ) : (
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={handleTranscribe}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  {t('start_transcription')} <ArrowRight className="w-4 h-4" />
                </motion.button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
