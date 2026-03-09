import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import { useEffect, useState } from 'react';
import { getMeetings, type Meeting, getTags, type Tag } from '../services/db';
import { Link, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Mic, FileText, Clock, Calendar, Search, Upload, ArrowRight, MoreVertical, ArrowUp, ArrowDown, Download, RefreshCw, CheckCircle2, Sparkles, Send, Tag as TagIcon, Plus, Trash2, Edit2 } from 'lucide-react';
import { motion } from 'motion/react';
import { cn, exportMeetingToTxt } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../lib/i18n';
import { askMyMeetings, ai } from '../services/gemini';
import ReactMarkdown from 'react-markdown';
import CalendarEventForm from '../components/CalendarEventForm';
import AudioRecorder from '../components/AudioRecorder';
import RecorderComponent from '../components/RecorderComponent';

const MotionLink = motion.create(Link);

interface CalendarEvent {
  id: string;
  summary: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  attendees?: { email: string; displayName?: string }[];
  location?: string;
  htmlLink?: string;
}

export default function Dashboard() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'status'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  
  // Calendar State
  const [upcomingEvents, setUpcomingEvents] = useState<CalendarEvent[]>([]);
  const [isCalendarConnected, setIsCalendarConnected] = useState(false);
  const [loadingCalendar, setLoadingCalendar] = useState(false);
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [transcription, setTranscription] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState('af-ZA');

  // Ask AI State
  const [aiQuery, setAiQuery] = useState('');
  const [aiAnswer, setAiAnswer] = useState('');
  const [isAskingAi, setIsAskingAi] = useState(false);
  const [isGeneratingMinutes, setIsGeneratingMinutes] = useState(false);
  const [minutes, setMinutes] = useState('');

  const handleDownloadPdf = () => {
    const doc = new jsPDF();
    doc.text("Vergadering Notule", 10, 10);
    doc.text(minutes, 10, 20, { maxWidth: 180 });
    doc.save("notule.pdf");
  };

  const handleSendEmail = () => {
    // Try to find the active meeting title, default to 'Vergadering'
    const meetingTitle = 'Vergadering'; // In a real app, track the current meeting title
    const subject = encodeURIComponent(`Multitel Notule: ${meetingTitle}`);
    const body = encodeURIComponent(minutes);
    
    // Attempt to get attendees from upcoming events if possible, 
    // but without a specific "current meeting" context, we'll leave it empty or use a placeholder
    const mailtoLink = `mailto:?subject=${subject}&body=${body}`;
    window.location.href = mailtoLink;
  };

  const handleGenerateMinutes = async () => {
    if (!transcription.trim()) return;
    setIsGeneratingMinutes(true);
    setMinutes('');
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Jy is 'n skrywer vir Multitel. Hier is rou notas van 'n vergadering. Skryf 'n formele besigheidsnotule in Afrikaans met 'n kort opsomming, besluitpunte en aksiestappe. Maak alle spelfoute reg en voeg leestekens by.\n\nNotas:\n${transcription}`,
      });
      const generatedMinutes = response.text || 'Kon nie notule genereer nie.';
      setMinutes(generatedMinutes);
      
      // Archive the minutes
      const newMeeting = {
        id: crypto.randomUUID(),
        title: 'Nuwe Vergadering',
        date: new Date(),
        transcript: transcription,
        minutes: generatedMinutes,
        excerpt: generatedMinutes.substring(0, 100) + '...'
      };
      // For now, just log it, as we don't have a specific archive DB table
      console.log('Archived meeting:', newMeeting);
    } catch (error) {
      console.error('Fout tydens generering:', error);
      setMinutes(`Fout tydens generering: ${error instanceof Error ? error.message : 'Onbekende fout'}`);
    } finally {
      setIsGeneratingMinutes(false);
    }
  };

  const { user } = useAuth();
  const { t, language: i18nLanguage } = useTranslation();
  const navigate = useNavigate();

  useEffect(() => {
    loadMeetings();
    checkCalendarConnection();
  }, []);

  // Listen for OAuth success message
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        setIsCalendarConnected(true);
        fetchCalendarEvents();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const loadMeetings = async () => {
    try {
      const [meetingsData, tagsData] = await Promise.all([
        getMeetings(),
        getTags()
      ]);
      setMeetings(meetingsData);
      setTags(tagsData);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const checkCalendarConnection = async () => {
    // Try to fetch events to check if connected
    fetchCalendarEvents();
  };

  const fetchCalendarEvents = async () => {
    setLoadingCalendar(true);
    try {
      const response = await fetch('/api/calendar/events');
      if (response.ok) {
        const events = await response.json();
        setUpcomingEvents(events);
        setIsCalendarConnected(true);
      } else {
        setIsCalendarConnected(false);
      }
    } catch (error) {
      console.warn('Calendar fetch failed (likely offline or not configured):', error);
      setIsCalendarConnected(false);
    } finally {
      setLoadingCalendar(false);
    }
  };

  const handleConnectCalendar = async (provider: 'google' | 'outlook') => {
    try {
      const urlEndpoint = provider === 'google' ? '/api/auth/url' : '/api/auth/url/outlook';
      const response = await fetch(urlEndpoint);
      const { url } = await response.json();
      
      const width = 600;
      const height = 700;
      const left = window.screen.width / 2 - width / 2;
      const top = window.screen.height / 2 - height / 2;
      
      window.open(
        url,
        `${provider}_oauth`,
        `width=${width},height=${height},top=${top},left=${left}`
      );
    } catch (error) {
      console.error('Failed to get auth URL', error);
    }
  };

  const handleStartMeeting = (event: CalendarEvent) => {
    const participants = event.attendees?.map(a => a.displayName || a.email).join(', ') || '';
    const title = event.summary;
    
    // Heuristic for platform detection
    let platform = 'Meet';
    if (event.location?.toLowerCase().includes('team') || event.htmlLink?.includes('teams')) {
      platform = 'Teams';
    } else if (event.location?.toLowerCase().includes('meet') || event.htmlLink?.includes('meet.google')) {
      platform = 'Meet';
    }
    
    navigate('/record', { 
      state: { 
        title,
        participants,
        platform
      } 
    });
  };

  const handleCreateEvent = async (eventData: any) => {
    await fetch('/api/calendar/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(eventData)
    });
    setIsCreatingEvent(false);
    fetchCalendarEvents();
  };

  const handleUpdateEvent = async (eventData: any) => {
    if (!editingEvent) return;
    await fetch(`/api/calendar/events/${editingEvent.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(eventData)
    });
    setEditingEvent(null);
    fetchCalendarEvents();
  };

  const handleDeleteEvent = async (id: string) => {
    if (confirm('Are you sure you want to delete this event?')) {
      await fetch(`/api/calendar/events/${id}`, { method: 'DELETE' });
      fetchCalendarEvents();
    }
  };

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuery.trim()) return;

    setIsAskingAi(true);
    setAiAnswer('');
    
    try {
      // Filter meetings with transcripts
      const meetingsWithTranscripts = meetings.filter(m => m.transcript && m.transcript.length > 0);
      
      if (meetingsWithTranscripts.length === 0) {
        setAiAnswer(t('ask_ai_no_context'));
        return;
      }

      // Limit context to last 5 meetings to avoid token limits (basic implementation)
      const recentContext = meetingsWithTranscripts
        .sort((a, b) => b.date.getTime() - a.date.getTime())
        .slice(0, 5)
        .map(m => ({
          title: m.title,
          transcript: m.transcript || '',
          date: m.date
        }));

      const answer = await askMyMeetings(aiQuery, recentContext, i18nLanguage);
      setAiAnswer(answer);
    } catch (error) {
      console.error(error);
      setAiAnswer(t('ask_ai_error'));
    } finally {
      setIsAskingAi(false);
    }
  };

  const filteredMeetings = meetings.filter(m => 
    m.title.toLowerCase().includes(search.toLowerCase()) || 
    m.participants.some(p => p.toLowerCase().includes(search.toLowerCase())) ||
    (m.transcript && m.transcript.toLowerCase().includes(search.toLowerCase())) ||
    (m.tags && m.tags.some(tagId => {
      const tag = tags.find(t => t.id === tagId);
      return tag && tag.name.toLowerCase().includes(search.toLowerCase());
    }))
  );

  const sortedMeetings = [...filteredMeetings].sort((a, b) => {
    if (sortBy === 'date') {
      return sortOrder === 'asc' 
        ? a.date.getTime() - b.date.getTime() 
        : b.date.getTime() - a.date.getTime();
    } else {
      const statusA = a.status || '';
      const statusB = b.status || '';
      return sortOrder === 'asc'
        ? statusA.localeCompare(statusB)
        : statusB.localeCompare(statusA);
    }
  });

  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('greeting_morning') : hour < 18 ? t('greeting_afternoon') : t('greeting_evening');

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1
      }
    }
  };

  const item = {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0 }
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto p-4">
      {/* Header Section */}
      <motion.div 
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="flex flex-col md:flex-row md:items-end justify-between gap-6"
      >
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 bg-blue-900 rounded-2xl flex items-center justify-center text-white font-bold text-2xl shadow-lg">
            M
          </div>
          <div>
            <h1 className="text-4xl font-bold text-zinc-900 tracking-tight mb-2">
              {greeting}, {user?.name.split(' ')[0]}
            </h1>
            <p className="text-zinc-500 text-lg">
              {t('dashboard_subtitle', { count: meetings.length })}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-400 group-focus-within:text-blue-900 transition-colors" />
            <input 
              type="text" 
              placeholder={t('search_placeholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 pr-4 py-3 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-900 w-full md:w-64 shadow-sm transition-all"
            />
          </div>
        </div>
      </motion.div>

      {/* Quick Actions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MotionLink 
          to="/record" 
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="group relative overflow-hidden bg-blue-600 hover:bg-blue-700 text-white p-6 rounded-2xl shadow-lg shadow-blue-600/20 transition-all"
        >
          <div className="relative z-10">
            <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center mb-4 backdrop-blur-sm">
              <Mic className="w-6 h-6 text-white" />
            </div>
            <h3 className="text-lg font-bold mb-1">{t('quick_action_record')}</h3>
            <p className="text-blue-100 text-sm">{t('quick_action_record_desc')}</p>
          </div>
          <div className="absolute -right-4 -bottom-4 w-32 h-32 bg-white/10 rounded-full blur-2xl group-hover:bg-white/20 transition-colors" />
        </MotionLink>

        <MotionLink 
          to="/files" 
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          className="group relative overflow-hidden bg-white hover:bg-slate-50 border border-slate-200 p-6 rounded-2xl transition-all hover:border-blue-200 hover:shadow-md"
        >
          <div className="w-12 h-12 bg-slate-100 group-hover:bg-blue-50 text-slate-600 group-hover:text-blue-600 rounded-xl flex items-center justify-center mb-4 transition-colors">
            <Upload className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-bold text-slate-900 mb-1">{t('quick_action_import')}</h3>
          <p className="text-slate-500 text-sm">{t('quick_action_import_desc')}</p>
        </MotionLink>

        <motion.div 
          whileHover={{ scale: 1.02 }}
          className="bg-slate-900 text-white p-6 rounded-2xl relative overflow-hidden"
        >
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 bg-slate-800 rounded-xl flex items-center justify-center">
              <Clock className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <p className="text-slate-400 text-xs uppercase tracking-wider font-semibold">{t('total_time')}</p>
              <p className="text-2xl font-bold">
                {Math.round(meetings.reduce((acc, m) => acc + m.duration, 0) / 60)} <span className="text-sm font-normal text-slate-400">mins</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <FileText className="w-4 h-4" />
            <span>{t('transcripts_completed', { count: meetings.filter(m => m.status === 'completed').length })}</span>
          </div>
        </motion.div>
      </div>

      {/* Recorder Section */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <h2 className="text-xl font-bold text-slate-900 mb-4">Nuwe Opname</h2>
        <RecorderComponent 
          onSave={(blob, title, transcription) => console.log('Save:', blob, title, transcription)}
          onCancel={() => console.log('Cancel')}
          onTranscriptionUpdate={(text) => setTranscription(prev => prev + ' ' + text)}
        />
      </div>

      <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-slate-900">Vergadering Transkripsie</h3>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setTranscription('')}
              className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm transition-colors"
            >
              Maak Skoon
            </button>
            <select 
              value={selectedLanguage} 
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="px-3 py-1 border border-slate-200 rounded-lg text-sm"
            >
              <option value="af-ZA">Afrikaans (af-ZA)</option>
              <option value="en-ZA">English (en-ZA)</option>
            </select>
          </div>
        </div>
        <textarea 
          value={transcription}
          onChange={(e) => setTranscription(e.target.value)}
          className="w-full h-64 p-4 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none"
          placeholder="Transkripsie sal hier verskyn..."
        />
      </div>

      <div className="bg-white p-6 rounded-2xl shadow-sm border border-zinc-200">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-zinc-900">Professionele Vergadering Notule</h3>
          <div className="flex gap-2">
            <button 
              onClick={handleGenerateMinutes}
              disabled={isGeneratingMinutes || !transcription.trim()}
              className="px-4 py-2 bg-blue-900 hover:bg-blue-950 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
            >
              {isGeneratingMinutes ? 'Besig om te verwerk...' : 'Genereer Notule'}
            </button>
            <button 
              onClick={handleDownloadPdf}
              disabled={!minutes}
              className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
            >
              Laai af as PDF
            </button>
            <button 
              onClick={handleSendEmail}
              disabled={!minutes}
              className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
            >
              Stuur per E-pos
            </button>
          </div>
        </div>
        <div className="w-full h-64 p-4 border border-zinc-200 rounded-xl bg-zinc-50 text-zinc-700 overflow-y-auto whitespace-pre-wrap">
          {minutes || 'Notule sal hier verskyn...'}
        </div>
      </div>

      {/* Archive Section */}
      <div className="bg-white p-6 rounded-2xl shadow-sm border border-zinc-200">
        <h3 className="font-bold text-zinc-900 mb-4">Argief: Vorige Vergaderings</h3>
        <div className="space-y-4">
          {meetings.filter(m => m.status === 'completed').slice(0, 5).map(meeting => (
            <div key={meeting.id} className="p-4 border border-zinc-100 rounded-xl bg-zinc-50 flex justify-between items-center">
              <div>
                <p className="font-semibold text-zinc-900">{meeting.title}</p>
                <p className="text-sm text-zinc-500">{format(meeting.date, 'PPP')}</p>
              </div>
              <button className="text-blue-900 text-sm font-medium hover:underline">Bekyk</button>
            </div>
          ))}
          {meetings.filter(m => m.status === 'completed').length === 0 && (
            <p className="text-zinc-500 text-sm">Geen vorige vergaderings in argief nie.</p>
          )}
        </div>
      </div>

      {/* Ask AI Section */}
      <div className="bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl p-6 text-white shadow-lg">
        <div className="flex items-center gap-2 mb-4">
          <Sparkles className="w-5 h-5 text-yellow-300" />
          <h2 className="text-lg font-bold">{t('ask_ai_title')}</h2>
        </div>
        
        <form onSubmit={handleAskAi} className="relative">
          <input
            type="text"
            value={aiQuery}
            onChange={(e) => setAiQuery(e.target.value)}
            placeholder={t('ask_ai_placeholder')}
            className="w-full pl-4 pr-12 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder:text-white/60 focus:outline-none focus:ring-2 focus:ring-white/50 backdrop-blur-sm"
          />
          <button 
            type="submit" 
            disabled={isAskingAi || !aiQuery.trim()}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-white text-indigo-600 rounded-lg hover:bg-indigo-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isAskingAi ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>

        {aiAnswer && (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 bg-white/10 rounded-xl p-4 border border-white/10 backdrop-blur-sm"
          >
            <div className="prose prose-invert prose-sm max-w-none">
              <ReactMarkdown>{aiAnswer}</ReactMarkdown>
            </div>
          </motion.div>
        )}
      </div>

      {/* Upcoming Meetings Section */}
      <div className="mb-8">
        <div className="mb-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-slate-900">{t('upcoming_meetings')}</h2>
            {isCalendarConnected && (
              <button 
                onClick={fetchCalendarEvents}
                disabled={loadingCalendar}
                className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                title={t('refresh_calendar')}
              >
                <RefreshCw className={cn("w-4 h-4", loadingCalendar && "animate-spin")} />
              </button>
            )}
          </div>
          <button 
            onClick={() => setIsCreatingEvent(true)}
            className="w-full bg-blue-600 text-white py-3 rounded-lg hover:bg-blue-700 transition-colors font-bold uppercase tracking-wide shadow-md"
          >
            SKEP NUWE VERGADERING
          </button>
        </div>

        {!isCalendarConnected ? (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 text-center">
            <div className="w-16 h-16 bg-blue-50 text-blue-500 rounded-full flex items-center justify-center mx-auto mb-4">
              <Calendar className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">{t('connect_calendar')}</h3>
            <p className="text-slate-500 mb-6 max-w-md mx-auto">
              {t('connect_calendar_desc')}
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                onClick={() => handleConnectCalendar('google')}
                className="inline-flex items-center gap-2 bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-lg hover:bg-slate-50 transition-colors font-medium shadow-sm"
              >
                <img src="https://www.google.com/favicon.ico" alt="Google" className="w-4 h-4" />
                {t('connect_google')}
              </button>
              <button
                onClick={() => handleConnectCalendar('outlook')}
                className="inline-flex items-center gap-2 bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-lg hover:bg-slate-50 transition-colors font-medium shadow-sm"
              >
                <img src="https://upload.wikimedia.org/wikipedia/commons/d/df/Microsoft_Office_Outlook_%282018%E2%80%93present%29.svg" alt="Outlook" className="w-4 h-4" />
                {t('connect_outlook')}
              </button>
            </div>
          </div>
        ) : upcomingEvents.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 text-center">
            <p className="text-slate-500">{t('no_upcoming_meetings')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcomingEvents.map((event) => (
              <div key={event.id} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="font-semibold text-slate-900 line-clamp-2">{event.summary}</h3>
                    <span className="text-xs font-medium px-2 py-1 bg-slate-100 text-slate-600 rounded">
                      {event.start.dateTime ? format(new Date(event.start.dateTime), 'h:mm a') : 'All Day'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-slate-500 mb-4">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>
                      {event.start.dateTime ? format(new Date(event.start.dateTime), 'MMM d') : event.start.date}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleStartMeeting(event)}
                    className="flex-1 flex items-center justify-center gap-2 bg-blue-50 text-blue-600 py-2 rounded-lg hover:bg-blue-100 transition-colors font-medium text-sm"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    {t('start_meeting')}
                  </button>
                  <button
                    onClick={() => setEditingEvent(event)}
                    className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                    title="Edit Event"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDeleteEvent(event.id)}
                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title="Delete Event"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create/Edit Event Modal */}
      {(isCreatingEvent || editingEvent) && (
        <CalendarEventForm
          onClose={() => { setIsCreatingEvent(false); setEditingEvent(null); }}
          onSubmit={editingEvent ? handleUpdateEvent : handleCreateEvent}
          initialData={editingEvent}
        />
      )}

      {/* Recent Activity List */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-slate-900">{t('recent_activity')}</h2>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-sm text-slate-500 bg-white px-3 py-1.5 rounded-lg border border-slate-200 shadow-sm">
              <span className="font-medium">{t('sort_by')}</span>
              <select 
                value={sortBy} 
                onChange={(e) => setSortBy(e.target.value as 'date' | 'status')}
                className="bg-transparent text-slate-700 focus:outline-none cursor-pointer pr-1"
              >
                <option value="date">{t('date')}</option>
                <option value="status">Status</option>
              </select>
              <button 
                onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                className="p-1 hover:bg-slate-100 rounded transition-colors text-slate-400 hover:text-slate-600"
                title={sortOrder === 'asc' ? "Ascending" : "Descending"}
              >
                {sortOrder === 'asc' ? <ArrowUp className="w-4 h-4" /> : <ArrowDown className="w-4 h-4" />}
              </button>
            </div>
            <Link to="/files" className="text-sm font-medium text-blue-600 hover:text-blue-700 flex items-center gap-1">
              {t('view_all_files')} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <motion.div 
            variants={container}
            initial="hidden"
            animate="show"
            className="divide-y divide-slate-100"
          >
            {loading ? (
              <div className="p-12 text-center text-slate-500">{t('loading_meetings')}</div>
            ) : sortedMeetings.length === 0 ? (
              <div className="p-16 text-center">
                <div className="w-20 h-20 bg-slate-50 text-slate-300 rounded-full flex items-center justify-center mx-auto mb-6">
                  <Mic className="w-10 h-10" />
                </div>
                <h3 className="text-slate-900 font-bold text-lg mb-2">{t('no_meetings_title')}</h3>
                <p className="text-slate-500 max-w-sm mx-auto mb-6">
                  {t('no_meetings_desc')}
                </p>
                <Link 
                  to="/record" 
                  className="inline-flex items-center gap-2 bg-slate-900 text-white px-6 py-3 rounded-xl font-medium hover:bg-slate-800 transition-colors"
                >
                  <Mic className="w-4 h-4" /> {t('start_recording')}
                </Link>
              </div>
            ) : (
              sortedMeetings.map((meeting) => (
                <MotionLink 
                  variants={item}
                  key={meeting.id} 
                  to={`/meeting/${meeting.id}`}
                  className="flex items-center gap-4 p-5 hover:bg-slate-50 transition-colors group relative"
                >
                  {/* Icon / Avatar */}
                  <div className={cn(
                    "w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 text-lg font-bold shadow-sm",
                    meeting.platform === 'Teams' ? "bg-[#464775] text-white" :
                    meeting.platform === 'Meet' ? "bg-[#00AC47] text-white" :
                    "bg-slate-100 text-slate-600"
                  )}>
                    {meeting.platform === 'Teams' ? 'T' : meeting.platform === 'Meet' ? 'M' : 'IP'}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                        {meeting.title}
                      </h3>
                      {meeting.status === 'processing' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800">
                          {t('status_processing')}
                        </span>
                      )}
                      {meeting.status === 'failed' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800">
                          {t('status_failed')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-sm text-slate-500">
                      <span className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" />
                        {format(meeting.date, 'MMM d, h:mm a')}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {Math.floor(meeting.duration / 60)}m {meeting.duration % 60}s
                      </span>
                    </div>
                    {meeting.tags && meeting.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {meeting.tags.map(tagId => {
                          const tag = tags.find(t => t.id === tagId);
                          if (!tag) return null;
                          return (
                            <span 
                              key={tag.id} 
                              className="px-1.5 py-0.5 rounded text-[10px] font-medium text-white flex items-center gap-1 shadow-sm"
                              style={{ backgroundColor: tag.color }}
                            >
                              {tag.name}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Participants Avatars (Fake UI for visual) */}
                  <div className="hidden md:flex items-center -space-x-2 mr-4">
                    {meeting.participants.slice(0, 3).map((p, i) => (
                      <div key={i} className="w-8 h-8 rounded-full bg-slate-200 border-2 border-white flex items-center justify-center text-xs font-medium text-slate-600" title={p}>
                        {p.charAt(0)}
                      </div>
                    ))}
                    {meeting.participants.length > 3 && (
                      <div className="w-8 h-8 rounded-full bg-slate-100 border-2 border-white flex items-center justify-center text-xs font-medium text-slate-500">
                        +{meeting.participants.length - 3}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      exportMeetingToTxt(meeting);
                    }}
                    className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                    title={t('export_txt')}
                  >
                    <Download className="w-5 h-5" />
                  </button>

                  <div className="text-slate-300 group-hover:text-blue-500 transition-colors">
                    <ArrowRight className="w-5 h-5" />
                  </div>
                </MotionLink>
              ))
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
