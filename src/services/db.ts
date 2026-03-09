import { openDB, DBSchema } from 'idb';

export interface ActionItem {
  task: string;
  assignee: string;
  dueDate: string;
}

export interface TranscriptSegment {
  speaker: string;
  text: string;
  timestamp?: string;
  confidence?: 'High' | 'Medium' | 'Low';
}

export interface Meeting {
  id: string;
  title: string;
  date: Date;
  duration: number; // seconds
  audioBlob?: Blob;
  transcript?: string;
  transcriptSegments?: TranscriptSegment[];
  summary?: string;
  executiveSummary?: string;
  technicalMinutes?: string;
  followUpEmail?: string;
  actionItems?: ActionItem[];
  sentiment?: string;
  notes?: string;
  participants: string[];
  platform: 'Meet' | 'Teams' | 'In-Person';
  language?: 'en' | 'af';
  context?: string;
  dialect?: string;
  model?: string;
  status: 'processing' | 'completed' | 'failed';
  tags?: string[];
}

export interface StoredFile {
  id: string;
  name: string;
  type: string;
  size: number;
  date: Date;
  data: Blob;
  meetingId?: string;
  tags: string[];
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export interface MeetingTemplate {
  id: string;
  name: string;
  platform?: 'Meet' | 'Teams' | 'In-Person';
  language?: 'en' | 'af';
  participants?: string[];
  context?: string;
  tags?: string[];
}

interface MultitelDB extends DBSchema {
  meetings: {
    key: string;
    value: Meeting;
    indexes: { 'by-date': Date };
  };
  files: {
    key: string;
    value: StoredFile;
    indexes: { 'by-meeting': string };
  };
  tags: {
    key: string;
    value: Tag;
  };
  templates: {
    key: string;
    value: MeetingTemplate;
  };
}

const DB_NAME = 'multitel-recorder-db';
const DB_VERSION = 3;

export const initDB = async () => {
  return openDB<MultitelDB>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion, newVersion, transaction) {
      if (oldVersion < 1) {
        const meetingStore = db.createObjectStore('meetings', { keyPath: 'id' });
        meetingStore.createIndex('by-date', 'date');

        const fileStore = db.createObjectStore('files', { keyPath: 'id' });
        fileStore.createIndex('by-meeting', 'meetingId');
      }
      if (oldVersion < 2) {
        if (!db.objectStoreNames.contains('tags')) {
          db.createObjectStore('tags', { keyPath: 'id' });
        }
      }
      if (oldVersion < 3) {
        if (!db.objectStoreNames.contains('templates')) {
          db.createObjectStore('templates', { keyPath: 'id' });
        }
      }
    },
  });
};

export const saveMeeting = async (meeting: Meeting) => {
  const db = await initDB();
  return db.put('meetings', meeting);
};

export const getMeetings = async () => {
  const db = await initDB();
  return db.getAllFromIndex('meetings', 'by-date');
};

export const getMeeting = async (id: string) => {
  const db = await initDB();
  return db.get('meetings', id);
};

export const saveFile = async (file: StoredFile) => {
  const db = await initDB();
  return db.put('files', file);
};

export const getFiles = async () => {
  const db = await initDB();
  return db.getAll('files');
};

export const getFilesByMeetingId = async (meetingId: string) => {
  const db = await initDB();
  return db.getAllFromIndex('files', 'by-meeting', meetingId);
};

export const deleteMeeting = async (id: string) => {
  const db = await initDB();
  return db.delete('meetings', id);
};

export const deleteFile = async (id: string) => {
  const db = await initDB();
  return db.delete('files', id);
};

export const clearDB = async () => {
  const db = await initDB();
  const tx = db.transaction(['meetings', 'files', 'tags', 'templates'], 'readwrite');
  await Promise.all([
    tx.objectStore('meetings').clear(),
    tx.objectStore('files').clear(),
    tx.objectStore('tags').clear(),
    tx.objectStore('templates').clear()
  ]);
  return tx.done;
};

// Tag Operations
export const saveTag = async (tag: Tag) => {
  const db = await initDB();
  return db.put('tags', tag);
};

export const getTags = async () => {
  const db = await initDB();
  return db.getAll('tags');
};

export const deleteTag = async (id: string) => {
  const db = await initDB();
  return db.delete('tags', id);
};

// Template Operations
export const saveTemplate = async (template: MeetingTemplate) => {
  const db = await initDB();
  return db.put('templates', template);
};

export const getTemplates = async () => {
  const db = await initDB();
  return db.getAll('templates');
};

export const deleteTemplate = async (id: string) => {
  const db = await initDB();
  return db.delete('templates', id);
};