import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getMeeting, deleteMeeting, saveMeeting, getFilesByMeetingId, getFiles, saveFile, type Meeting, type StoredFile, type Tag, getTags } from '../services/db';
import { transcribeAudio, summarizeText, askMeetingQuestion } from '../services/gemini';
import { format } from 'date-fns';
import WaveSurfer from 'wavesurfer.js';
import { 
  ArrowLeft, 
  Calendar, 
  Clock, 
  Users, 
  Download, 
  Trash2, 
  Play, 
  Pause,
  Square,
  RotateCcw,
  RotateCw,
  FileText,
  Share2,
  RefreshCw,
  Sparkles,
  PenTool,
  CheckCircle2,
  Save,
  Paperclip,
  Link as LinkIcon,
  Unlink,
  X,
  Activity,
  MessageSquare,
  Send,
  Mail,
  Briefcase,
  Code,
  Copy,
  Tag as TagIcon,
  Plus
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { cn, exportMeetingToTxt } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from '../lib/i18n';

export default function MeetingDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [meeting, setMeeting] = useState<Meeting | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  
  // View State
  const [activeTab, setActiveTab] = useState<'summary' | 'executive' | 'technical' | 'email'>('summary');
  const [emailCopied, setEmailCopied] = useState(false);

  // Chat State
  const [chatQuery, setChatQuery] = useState('');
  const [chatResponse, setChatResponse] = useState('');
  const [isChatting, setIsChatting] = useState(false);
  
  // Notes state
  const [notes, setNotes] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'idle'>('idle');
  const [isNotesInitialized, setIsNotesInitialized] = useState(false);

  // Related Files state
  const [relatedFiles, setRelatedFiles] = useState<StoredFile[]>([]);
  const [availableFiles, setAvailableFiles] = useState<StoredFile[]>([]);
  const [isLinkingFile, setIsLinkingFile] = useState(false);

  // Tags state
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [isAddingTag, setIsAddingTag] = useState(false);

  const { t } = useTranslation();
  
  const containerRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (id) {
      loadMeeting(id);
      loadRelatedFiles();
      loadTags();
    }
  }, [id]);

  const loadTags = async () => {
    const tags = await getTags();
    setAvailableTags(tags);
  };

  const handleAddTagToMeeting = async (tagId: string) => {
    if (!meeting) return;
    const currentTags = meeting.tags || [];
    if (currentTags.includes(tagId)) return;
    
    const updatedMeeting = { ...meeting, tags: [...currentTags, tagId] };
    await saveMeeting(updatedMeeting);
    setMeeting(updatedMeeting);
    setIsAddingTag(false);
  };

  const handleRemoveTagFromMeeting = async (tagId: string) => {
    if (!meeting) return;
    const currentTags = meeting.tags || [];
    const updatedTags = currentTags.filter(id => id !== tagId);
    
    const updatedMeeting = { ...meeting, tags: updatedTags };
    await saveMeeting(updatedMeeting);
    setMeeting(updatedMeeting);
  };

  const loadRelatedFiles = async () => {
    if (!id) return;
    const files = await getFilesByMeetingId(id);
    setRelatedFiles(files);
  };

  const openLinkModal = async () => {
    const allFiles = await getFiles();
    // Filter out files that are already linked to this meeting
    const unlinked = allFiles.filter(f => f.meetingId !== id);
    setAvailableFiles(unlinked);
    setIsLinkingFile(true);
  };

  const linkFile = async (file: StoredFile) => {
    if (!meeting) return;
    await saveFile({ ...file, meetingId: meeting.id });
    await loadRelatedFiles();
    setIsLinkingFile(false);
  };

  const unlinkFile = async (file: StoredFile) => {
    // Remove meetingId from file
    const { meetingId, ...rest } = file;
    await saveFile({ ...rest, meetingId: undefined } as StoredFile);
    await loadRelatedFiles();
  };

  // Initialize notes from local storage or DB
  useEffect(() => {
    if (meeting && !isNotesInitialized) {
      const draft = localStorage.getItem(`draft_notes_${meeting.id}`);
      if (draft !== null) {
        setNotes(draft);
      } else {
        setNotes(meeting.notes || '');
      }
      setIsNotesInitialized(true);
    }
  }, [meeting, isNotesInitialized]);

  // Handle notes change and autosave
  const handleNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newNotes = e.target.value;
    setNotes(newNotes);
    setSaveStatus('saving');

    if (meeting) {
      // Save to local storage immediately
      localStorage.setItem(`draft_notes_${meeting.id}`, newNotes);

      // Debounce save to DB
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }

      saveTimeoutRef.current = setTimeout(async () => {
        try {
          // Fetch latest meeting to avoid overwriting concurrent changes
          const latestMeeting = await getMeeting(meeting.id);
          if (latestMeeting) {
            const updatedMeeting = { ...latestMeeting, notes: newNotes };
            await saveMeeting(updatedMeeting);
            setSaveStatus('saved');
            setTimeout(() => setSaveStatus('idle'), 2000);
          }
        } catch (err) {
          console.error("Failed to autosave notes", err);
          setSaveStatus('idle');
        }
      }, 1000);
    }
  };

  const saveNotes = async () => {
    if (!meeting) return;
    setSaveStatus('saving');
    try {
      const latestMeeting = await getMeeting(meeting.id);
      if (latestMeeting) {
        const updatedMeeting = { ...latestMeeting, notes };
        await saveMeeting(updatedMeeting);
        setSaveStatus('saved');
        setTimeout(() => setSaveStatus('idle'), 2000);
      }
    } catch (err) {
      console.error("Failed to save notes", err);
      setSaveStatus('idle');
    }
  };

  useEffect(() => {
    if (!audioUrl || !containerRef.current) return;

    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: '#cbd5e1', // slate-300
      progressColor: '#2563eb', // blue-600
      cursorColor: '#2563eb',
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      height: 64,
      url: audioUrl,
    });

    ws.on('play', () => setIsPlaying(true));
    ws.on('pause', () => setIsPlaying(false));
    ws.on('timeupdate', (time) => setCurrentTime(time));
    ws.on('ready', (d) => setDuration(d));
    ws.on('finish', () => setIsPlaying(false));

    wavesurferRef.current = ws;

    return () => {
      ws.destroy();
    };
  }, [audioUrl]);

  const loadMeeting = async (meetingId: string) => {
    try {
      const data = await getMeeting(meetingId);
      setMeeting(data);
      if (data?.audioBlob) {
        const url = URL.createObjectURL(data.audioBlob);
        setAudioUrl(url);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const togglePlay = () => {
    wavesurferRef.current?.playPause();
  };

  const stopPlayback = () => {
    wavesurferRef.current?.stop();
    setIsPlaying(false);
  };

  const skipBack = () => {
    wavesurferRef.current?.skip(-15);
  };

  const skipForward = () => {
    wavesurferRef.current?.skip(15);
  };

  const formatTime = (time: number) => {
    if (!isFinite(time)) return "0:00";
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const handleDelete = async () => {
    if (confirm(t('delete_confirm'))) {
      if (id) {
        await deleteMeeting(id);
        navigate('/');
      }
    }
  };

  const handleRetryTranscription = async () => {
    if (!meeting?.audioBlob) return;
    setIsRetrying(true);
    try {
      // Use stored language or default to 'en'
      const result = await transcribeAudio(
        meeting.audioBlob, 
        meeting.language || 'en', 
        meeting.context,
        meeting.dialect,
        meeting.model
      );
      
      const updatedMeeting: Meeting = {
        ...meeting,
        status: 'completed',
        transcript: result.text,
        transcriptSegments: result.segments
      };
      
      await saveMeeting(updatedMeeting);
      setMeeting(updatedMeeting);
    } catch (error) {
      console.error("Retry failed", error);
      alert("Transcription failed again. Please check your connection.");
    } finally {
      setIsRetrying(false);
    }
  };

  const handleExport = () => {
    if (!meeting) return;
    exportMeetingToTxt(meeting);
  };

  const handleSummarize = async () => {
    if (!meeting?.transcript) return;
    setIsSummarizing(true);
    try {
      const result = await summarizeText(meeting.transcript, meeting.language || 'en');
      
      // Handle both old string format and new JSON format
      let summary = '';
      let executiveSummary = '';
      let technicalMinutes = '';
      let followUpEmail = '';
      let actionItems = [];
      let sentiment = '';
      
      if (typeof result === 'string') {
        summary = result;
      } else {
        summary = result.summary;
        executiveSummary = result.executiveSummary;
        technicalMinutes = result.technicalMinutes;
        followUpEmail = result.followUpEmail;
        actionItems = result.actionItems;
        sentiment = result.sentiment;
      }

      const updatedMeeting = { 
        ...meeting, 
        summary, 
        executiveSummary,
        technicalMinutes,
        followUpEmail,
        actionItems, 
        sentiment 
      };
      
      await saveMeeting(updatedMeeting);
      setMeeting(updatedMeeting);
    } catch (error) {
      console.error("Summarization failed", error);
      alert("Failed to generate summary. Please try again.");
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleCopyEmail = () => {
    if (!meeting?.followUpEmail) return;
    navigator.clipboard.writeText(meeting.followUpEmail);
    setEmailCopied(true);
    setTimeout(() => setEmailCopied(false), 2000);
  };

  const handleChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatQuery.trim() || !meeting?.transcript) return;

    setIsChatting(true);
    setChatResponse('');
    
    try {
      const answer = await askMeetingQuestion(chatQuery, meeting.transcript, meeting.language || 'en');
      setChatResponse(answer);
    } catch (error) {
      console.error(error);
      setChatResponse(t('ask_ai_error' as any));
    } finally {
      setIsChatting(false);
    }
  };

  if (loading) return <div className="p-8 text-center">{t('loading')}</div>;
  if (!meeting) return <div className="p-8 text-center">Meeting not found</div>;

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="max-w-4xl mx-auto space-y-6"
    >
      <motion.button 
        whileHover={{ x: -5 }}
        onClick={() => navigate('/')}
        className="flex items-center gap-2 text-slate-500 hover:text-slate-900 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t('back_dashboard')}
      </motion.button>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-8 border-b border-slate-100">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-slate-900 mb-2">{meeting.title}</h1>
              <div className="flex flex-wrap gap-4 text-sm text-slate-500">
                <span className="flex items-center gap-1">
                  <Calendar className="w-4 h-4" />
                  {format(meeting.date, 'PPP p')}
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-4 h-4" />
                  {Math.floor(meeting.duration / 60)}m {meeting.duration % 60}s
                </span>
                <span className="flex items-center gap-1">
                  <Users className="w-4 h-4" />
                  {meeting.participants.join(', ')}
                </span>
              </div>
              {meeting.context && (
                <div className="mt-3 text-xs text-slate-500 bg-slate-50 p-2 rounded border border-slate-100 inline-block mr-2">
                  <span className="font-semibold">Context:</span> {meeting.context}
                </div>
              )}
              {meeting.dialect && (
                <div className="mt-3 text-xs text-slate-500 bg-slate-50 p-2 rounded border border-slate-100 inline-block mr-2">
                  <span className="font-semibold">Dialect:</span> {meeting.dialect}
                </div>
              )}
              {meeting.model && meeting.model.includes('pro') && (
                 <div className="mt-3 text-xs text-blue-700 bg-blue-50 p-2 rounded border border-blue-100 inline-block">
                  <span className="font-semibold">{t('high_accuracy_mode')}</span>
                </div>
              )}

              {/* Tags */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {meeting.tags && meeting.tags.map(tagId => {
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
                        onClick={() => handleRemoveTagFromMeeting(tag.id)}
                        className="hover:bg-black/20 rounded-full p-0.5 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
                
                <div className="relative">
                  <button
                    onClick={() => setIsAddingTag(!isAddingTag)}
                    className="text-xs flex items-center gap-1 text-slate-500 hover:text-indigo-600 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 px-2 py-1 rounded-full transition-all"
                  >
                    <Plus className="w-3 h-3" />
                    {t('add_tag_to_meeting' as any)}
                  </button>
                  
                  {isAddingTag && (
                    <>
                      <div 
                        className="fixed inset-0 z-10" 
                        onClick={() => setIsAddingTag(false)}
                      />
                      <div className="absolute top-full left-0 mt-2 w-48 bg-white rounded-lg shadow-lg border border-slate-100 p-2 z-20">
                        {availableTags.length === 0 ? (
                          <p className="text-xs text-slate-400 p-2 italic">{t('no_tags' as any)}</p>
                        ) : (
                          <div className="space-y-1 max-h-48 overflow-y-auto">
                            {availableTags.filter(t => !meeting.tags?.includes(t.id)).map(tag => (
                              <button
                                key={tag.id}
                                onClick={() => handleAddTagToMeeting(tag.id)}
                                className="w-full text-left px-2 py-1.5 text-sm rounded hover:bg-slate-50 flex items-center gap-2 text-slate-700"
                              >
                                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: tag.color }} />
                                <span className="truncate">{tag.name}</span>
                              </button>
                            ))}
                            {availableTags.every(t => meeting.tags?.includes(t.id)) && (
                              <p className="text-xs text-slate-400 p-2 italic">All tags added</p>
                            )}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <motion.button 
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={handleExport}
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
                title={t('export_txt')}
              >
                <Download className="w-5 h-5" />
              </motion.button>
              <motion.button 
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={handleDelete}
                className="p-2 text-red-400 hover:bg-red-50 rounded-lg transition-colors"
                title={t('delete_meeting')}
              >
                <Trash2 className="w-5 h-5" />
              </motion.button>
            </div>
          </div>

          {/* Audio Player */}
          <div className="mt-8 bg-slate-50 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
            <div className="flex gap-2">
              <motion.button
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={skipBack}
                className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors"
                title={t('skip_back')}
              >
                <RotateCcw className="w-4 h-4" />
              </motion.button>
              
              <motion.button
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={togglePlay}
                className="w-12 h-12 bg-blue-600 rounded-full flex items-center justify-center text-white hover:bg-blue-700 transition-colors shadow-lg shadow-blue-600/20"
                title={isPlaying ? t('pause_audio') : t('play_audio')}
              >
                {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-1" />}
              </motion.button>
              
              <motion.button
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={skipForward}
                className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors"
                title={t('skip_forward')}
              >
                <RotateCw className="w-4 h-4" />
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={stopPlayback}
                className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors"
                title={t('stop_audio')}
              >
                <Square className="w-4 h-4 fill-current" />
              </motion.button>
            </div>
            
            <div className="flex-1 w-full flex items-center gap-3">
              <span className="text-xs font-mono text-slate-500 w-10 text-right">
                {formatTime(currentTime)}
              </span>
              <div className="relative flex-1 h-16 bg-white rounded-lg border border-slate-200 overflow-hidden">
                <div ref={containerRef} className="w-full h-full" />
              </div>
              <span className="text-xs font-mono text-slate-500 w-10">
                {formatTime(duration || meeting.duration)}
              </span>
            </div>
          </div>
        </div>

        <div className="p-8">
          {/* Summary Section with Tabs */}
          {(meeting.status === 'completed' && (meeting.transcript || meeting.summary)) && (
            <div className="mb-8 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="border-b border-slate-100 bg-slate-50/50 p-2 flex flex-wrap gap-2">
                <button
                  onClick={() => setActiveTab('summary')}
                  className={cn(
                    "px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2",
                    activeTab === 'summary' 
                      ? "bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200" 
                      : "text-slate-500 hover:text-slate-700 hover:bg-slate-100"
                  )}
                >
                  <Sparkles className="w-4 h-4" />
                  {t('tab_summary' as any)}
                </button>
                <button
                  onClick={() => setActiveTab('executive')}
                  className={cn(
                    "px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2",
                    activeTab === 'executive' 
                      ? "bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200" 
                      : "text-slate-500 hover:text-slate-700 hover:bg-slate-100"
                  )}
                >
                  <Briefcase className="w-4 h-4" />
                  {t('tab_executive' as any)}
                </button>
                <button
                  onClick={() => setActiveTab('technical')}
                  className={cn(
                    "px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2",
                    activeTab === 'technical' 
                      ? "bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200" 
                      : "text-slate-500 hover:text-slate-700 hover:bg-slate-100"
                  )}
                >
                  <Code className="w-4 h-4" />
                  {t('tab_technical' as any)}
                </button>
                <button
                  onClick={() => setActiveTab('email')}
                  className={cn(
                    "px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2",
                    activeTab === 'email' 
                      ? "bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200" 
                      : "text-slate-500 hover:text-slate-700 hover:bg-slate-100"
                  )}
                >
                  <Mail className="w-4 h-4" />
                  {t('tab_email' as any)}
                </button>
              </div>

              <div className="p-6">
                {!meeting.summary ? (
                  <div className="text-center py-8">
                    <p className="text-slate-500 text-sm italic mb-4">{t('summary_description')}</p>
                    <button
                      onClick={handleSummarize}
                      disabled={isSummarizing}
                      className="text-sm bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 flex items-center gap-2 mx-auto"
                    >
                      {isSummarizing && <RefreshCw className="w-4 h-4 animate-spin" />}
                      {isSummarizing ? t('generating_summary') : t('generate_summary')}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Sentiment Analysis (Always visible) */}
                    {meeting.sentiment && (
                      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-4 rounded-xl border border-blue-100 flex items-start gap-3">
                        <Activity className="w-5 h-5 text-blue-600 mt-0.5 shrink-0" />
                        <div>
                          <h3 className="text-sm font-bold text-blue-900 mb-1">
                            {t('sentiment_title' as any)}
                          </h3>
                          <p className="text-blue-800 text-sm italic">
                            "{meeting.sentiment}"
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Tab Content */}
                    <AnimatePresence mode="wait">
                      {activeTab === 'summary' && (
                        <motion.div 
                          key="summary"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          className="space-y-6"
                        >
                          <div className="prose prose-indigo max-w-none text-slate-700">
                            <ReactMarkdown>{meeting.summary}</ReactMarkdown>
                          </div>
                          
                          {meeting.actionItems && meeting.actionItems.length > 0 && (
                            <div className="mt-6">
                              <h3 className="text-md font-bold text-indigo-900 mb-3 flex items-center gap-2">
                                <CheckCircle2 className="w-4 h-4" />
                                {t('action_items_title')}
                              </h3>
                              <div className="bg-white rounded-lg border border-indigo-100 overflow-hidden shadow-sm">
                                <table className="w-full text-sm text-left">
                                  <thead className="bg-indigo-50 text-indigo-900 font-semibold">
                                    <tr>
                                      <th className="p-3 border-b border-indigo-100">{t('task')}</th>
                                      <th className="p-3 border-b border-indigo-100">{t('assignee')}</th>
                                      <th className="p-3 border-b border-indigo-100">{t('due_date')}</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-indigo-50">
                                    {meeting.actionItems.map((item, index) => (
                                      <tr key={index} className="hover:bg-indigo-50/30 transition-colors">
                                        <td className="p-3 text-slate-700">{item.task}</td>
                                        <td className="p-3 text-slate-600">
                                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-indigo-100 text-indigo-800">
                                            {item.assignee}
                                          </span>
                                        </td>
                                        <td className="p-3 text-slate-500 font-mono text-xs">{item.dueDate}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </motion.div>
                      )}

                      {activeTab === 'executive' && (
                        <motion.div 
                          key="executive"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          className="prose prose-indigo max-w-none text-slate-700"
                        >
                          <div className="bg-amber-50 border-l-4 border-amber-400 p-4 mb-4">
                            <p className="text-amber-800 text-sm font-medium m-0">
                              {t('tab_executive' as any)}: Kritiese besluite en hoë-vlak oorsig.
                            </p>
                          </div>
                          <ReactMarkdown>{meeting.executiveSummary || "Geen uitvoerende opsomming beskikbaar nie."}</ReactMarkdown>
                        </motion.div>
                      )}

                      {activeTab === 'technical' && (
                        <motion.div 
                          key="technical"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          className="prose prose-indigo max-w-none text-slate-700 font-mono text-sm"
                        >
                          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                            <ReactMarkdown>{meeting.technicalMinutes || "Geen tegniese notule beskikbaar nie."}</ReactMarkdown>
                          </div>
                        </motion.div>
                      )}

                      {activeTab === 'email' && (
                        <motion.div 
                          key="email"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                        >
                          <div className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
                            <div className="bg-slate-50 border-b border-slate-200 p-3 flex items-center justify-between">
                              <span className="text-sm font-medium text-slate-600">{t('email_subject' as any)}</span>
                              <button
                                onClick={handleCopyEmail}
                                className="text-xs flex items-center gap-1.5 text-indigo-600 hover:text-indigo-700 font-medium px-2 py-1 rounded hover:bg-indigo-50 transition-colors"
                              >
                                {emailCopied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                {emailCopied ? t('email_copied' as any) : t('email_copy' as any)}
                              </button>
                            </div>
                            <div className="p-6 bg-white">
                              <pre className="whitespace-pre-wrap font-sans text-slate-700 text-sm leading-relaxed">
                                {meeting.followUpEmail || "Geen e-pos konsep beskikbaar nie."}
                              </pre>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Meeting Chat / Q&A */}
          {meeting.transcript && (
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-8">
              <div className="flex items-center gap-2 mb-4">
                <MessageSquare className="w-5 h-5 text-purple-500" />
                <h2 className="text-lg font-bold text-slate-900">{t('meeting_chat_title')}</h2>
              </div>
              
              <div className="bg-slate-50 rounded-xl p-4 mb-4 min-h-[100px] max-h-[300px] overflow-y-auto">
                {isChatting ? (
                  <div className="flex flex-col items-center justify-center py-8 text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mb-2 text-purple-600" />
                    <p className="text-sm">{t('ai_thinking' as any) || "AI is thinking..."}</p>
                  </div>
                ) : chatResponse ? (
                  <div className="prose prose-sm max-w-none">
                    <ReactMarkdown>{chatResponse}</ReactMarkdown>
                  </div>
                ) : (
                  <p className="text-slate-400 text-sm text-center py-4">
                    {t('ask_meeting_placeholder')}
                  </p>
                )}
              </div>

              <form onSubmit={handleChat} className="relative">
                <input
                  type="text"
                  value={chatQuery}
                  onChange={(e) => setChatQuery(e.target.value)}
                  placeholder={t('ask_meeting_placeholder')}
                  disabled={isChatting}
                  className="w-full pl-4 pr-12 py-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-slate-50 disabled:text-slate-400"
                />
                <button 
                  type="submit" 
                  disabled={isChatting || !chatQuery.trim()}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {isChatting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </form>
            </div>
          )}

          {/* Notes Section */}
          <div className="mb-8 bg-amber-50 rounded-xl p-6 border border-amber-100">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <PenTool className="w-5 h-5 text-amber-600" />
                <h2 className="text-lg font-bold text-amber-900">{t('notes_title' as any)}</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={saveNotes}
                  className="text-xs bg-amber-100 text-amber-700 px-2 py-1 rounded hover:bg-amber-200 transition-colors flex items-center gap-1"
                  title={t('save_notes')}
                >
                  <Save className="w-3 h-3" />
                  {t('save')}
                </button>
                {saveStatus === 'saving' && (
                  <span className="text-xs text-amber-600 flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" /> {t('saving')}
                  </span>
                )}
                {saveStatus === 'saved' && (
                  <span className="text-xs text-green-600 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> {t('saved')}
                  </span>
                )}
              </div>
            </div>
            <textarea
              value={notes}
              onChange={handleNotesChange}
              placeholder={t('notes_placeholder')}
              className="w-full h-32 p-3 rounded-lg border border-amber-200 bg-white focus:ring-2 focus:ring-amber-500 focus:outline-none resize-y text-slate-700"
            />
          </div>

          {/* Related Files Section */}
          <div className="mb-8 bg-slate-50 rounded-xl p-6 border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Paperclip className="w-5 h-5 text-slate-600" />
                <h2 className="text-lg font-bold text-slate-900">{t('related_files')}</h2>
              </div>
              <button
                onClick={openLinkModal}
                className="text-sm bg-white border border-slate-300 text-slate-700 px-3 py-1.5 rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-2 shadow-sm"
              >
                <LinkIcon className="w-3 h-3" />
                {t('link_file')}
              </button>
            </div>

            {relatedFiles.length === 0 ? (
              <p className="text-slate-500 text-sm italic">{t('no_related_files')}</p>
            ) : (
              <div className="space-y-2">
                {relatedFiles.map(file => (
                  <div key={file.id} className="flex items-center justify-between bg-white p-3 rounded-lg border border-slate-200">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-blue-50 text-blue-600 rounded-lg flex items-center justify-center">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-900">{file.name}</p>
                        <p className="text-xs text-slate-500">{format(file.date, 'MMM d, yyyy')} • {(file.size / 1024 / 1024).toFixed(2)} MB</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          const url = URL.createObjectURL(file.data);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = file.name;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                        title={t('download')}
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => unlinkFile(file)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                        title={t('unlink_file')}
                      >
                        <Unlink className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-slate-400" />
              <h2 className="text-lg font-bold text-slate-900">{t('transcript')}</h2>
            </div>
            <div className="flex items-center gap-3">
              {meeting.status === 'completed' && (
                <button 
                  onClick={handleExport}
                  className="text-sm flex items-center gap-2 text-slate-500 hover:text-slate-700 font-medium"
                >
                  <Download className="w-4 h-4" />
                  {t('download_transcript')}
                </button>
              )}
              {(meeting.status === 'failed' || meeting.status === 'processing') && (
                <button 
                  onClick={handleRetryTranscription}
                  disabled={isRetrying}
                  className="text-sm flex items-center gap-2 text-blue-600 hover:text-blue-700 font-medium disabled:opacity-50"
                >
                  <RefreshCw className={cn("w-4 h-4", isRetrying && "animate-spin")} />
                  {isRetrying ? 'Transcribing...' : t('retry_transcription')}
                </button>
              )}
            </div>
          </div>
          
          <div className="prose prose-slate max-w-none">
            {meeting.status === 'processing' ? (
              <div className="p-4 bg-amber-50 text-amber-800 rounded-lg">
                Transcription is still processing. Please check back later.
              </div>
            ) : meeting.status === 'failed' ? (
              <div className="p-4 bg-red-50 text-red-800 rounded-lg">
                Transcription failed. You can still listen to the audio.
              </div>
            ) : (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.5 }}
                className="whitespace-pre-wrap text-slate-600 leading-relaxed"
              >
                {meeting.transcriptSegments && meeting.transcriptSegments.length > 0 ? (
                  <div className="space-y-4">
                    {meeting.transcriptSegments.map((segment, i) => (
                      <div key={i} className="flex gap-4 p-3 rounded-lg hover:bg-slate-50 transition-colors border border-transparent hover:border-slate-100">
                        <div className="min-w-[120px] shrink-0">
                          <div className="font-bold text-slate-800 text-sm mb-1">{segment.speaker}</div>
                          {segment.confidence && (
                            <span className={cn(
                              "text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded",
                              segment.confidence === 'High' ? "bg-green-100 text-green-700" :
                              segment.confidence === 'Medium' ? "bg-yellow-100 text-yellow-700" :
                              "bg-red-100 text-red-700"
                            )}>
                              {segment.confidence}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-600 text-sm leading-relaxed pt-0.5">
                          {segment.text}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <ReactMarkdown>{meeting.transcript || ''}</ReactMarkdown>
                )}
              </motion.div>
            )}
          </div>
        </div>
      </div>

      {/* Link File Modal */}
      {isLinkingFile && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">{t('select_file_to_link')}</h3>
              <button onClick={() => setIsLinkingFile(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 max-h-96 overflow-y-auto">
              {availableFiles.length === 0 ? (
                <p className="text-center text-slate-500 py-8">{t('no_files')}</p>
              ) : (
                <div className="space-y-2">
                  {availableFiles.map(file => (
                    <button
                      key={file.id}
                      onClick={() => linkFile(file)}
                      className="w-full flex items-center gap-3 p-3 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-all text-left"
                    >
                      <div className="w-8 h-8 bg-slate-100 text-slate-500 rounded-lg flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{file.name}</p>
                        <p className="text-xs text-slate-500">{format(file.date, 'MMM d, yyyy')}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}