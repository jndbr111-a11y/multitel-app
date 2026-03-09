import { GoogleGenAI } from "@google/genai";
import { TranscriptSegment } from './db';

export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export interface TranscriptionResult {
  text: string;
  segments: TranscriptSegment[];
}

export async function transcribeAudio(
  audioBlob: Blob, 
  language: 'en' | 'af' = 'en', 
  context: string = '',
  dialect: string = '',
  model: string = 'gemini-3-flash-preview'
): Promise<TranscriptionResult> {
  try {
    // Convert Blob to Base64
    const reader = new FileReader();
    const base64Promise = new Promise<string>((resolve, reject) => {
      reader.onloadend = () => {
        const base64 = (reader.result as string).split(',')[1];
        resolve(base64);
      };
      reader.onerror = reject;
    });
    reader.readAsDataURL(audioBlob);
    const base64Data = await base64Promise;

    let prompt = language === 'af' 
      ? "Transcribe the following audio meeting recording into Afrikaans. "
      : "Transcribe the following audio meeting recording. ";

    if (dialect) {
      prompt += `\nPlease pay special attention to the ${dialect} dialect/accent. Transcribe exactly what is said, preserving local idioms if possible. `;
    }

    prompt += "Identify different speakers as 'Speaker A', 'Speaker B', etc., or by their names if mentioned. ";
    
    if (context) {
      prompt += `\n\nContext and keywords to help with accuracy (names, technical terms, topic): ${context}`;
      prompt += "\nPlease use this context to correct any phonetic misinterpretations, especially for diverse accents or background noise.";
    }

    prompt += `\n\nReturn the output as a JSON object with the following structure:
    {
      "text": "The full transcription text...",
      "segments": [
        {
          "speaker": "Speaker Name",
          "text": "What they said...",
          "confidence": "High" | "Medium" | "Low"
        }
      ]
    }`;

    const response = await ai.models.generateContent({
      model: model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: audioBlob.type || 'audio/webm',
              data: base64Data
            }
          },
          { text: prompt }
        ]
      },
      config: {
        responseMimeType: "application/json"
      }
    });

    try {
      const result = JSON.parse(response.text);
      // Ensure segments have confidence if missing
      if (result.segments) {
        result.segments = result.segments.map((s: any) => ({
          ...s,
          confidence: s.confidence || 'Medium'
        }));
      }
      return result;
    } catch (e) {
      console.error("Failed to parse JSON response", e);
      return {
        text: response.text,
        segments: []
      };
    }
  } catch (error) {
    console.error("Transcription error:", error);
    throw error;
  }
}

export async function summarizeText(text: string, language: 'en' | 'af' = 'en') {
  try {
    const prompt = language === 'af'
      ? `Analiseer die volgende vergaderingtranskripsie en verskaf 'n omvattende stel dokumente.
         Formateer die afvoer as JSON:
         {
           "summary": "'n Algemene paragraaf opsomming",
           "executiveSummary": "'n Hoë-vlak opsomming vir bestuurders wat slegs kritiese punte, besluite en finansiële impak uitlig. Hou dit bondig.",
           "technicalMinutes": "'n Gedetailleerde verslag van tegniese besprekings, data-punte, spesifikasies en implementeringsbesonderhede.",
           "followUpEmail": "'n Professionele konsep-e-pos aan die deelnemers. Bedank hulle, som die hoofpunte kortliks op, en lys die aksie-items. Die toon moet professioneel en hoflik wees.",
           "actionItems": [
             { "task": "Beskrywing van taak", "assignee": "Naam van verantwoordelike persoon", "dueDate": "Sperdatum of 'Geen'" }
           ],
           "sentiment": "Kort beskrywing van die vergadering se atmosfeer"
         }
         Transkripsie:
         ${text}`
      : `Analyze the following meeting transcript and provide a comprehensive set of documents.
         Format the output as JSON:
         {
           "summary": "A general paragraph summary",
           "executiveSummary": "A high-level summary for executives highlighting only critical points, decisions, and financial impact. Keep it concise.",
           "technicalMinutes": "A detailed record of technical discussions, data points, specifications, and implementation details.",
           "followUpEmail": "A professional draft email to participants. Thank them, briefly summarize main points, and list action items. Tone should be professional and courteous.",
           "actionItems": [
             { "task": "Description of task", "assignee": "Name of responsible person", "dueDate": "Due date or 'None'" }
           ],
           "sentiment": "Short description of the meeting atmosphere"
         }
         Transcript:
         ${text}`;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json"
      }
    });
    return JSON.parse(response.text);
  } catch (error) {
    console.error("Summarization error:", error);
    throw error;
  }
}

export async function askMeetingQuestion(query: string, transcript: string, language: 'en' | 'af' = 'en') {
  try {
    const prompt = language === 'af'
      ? `Jy is 'n behulpsame assistent. Beantwoord die volgende vraag gebaseer op die verskafde vergaderingtranskripsie. Gebruik professionele Afrikaans.
         
         Vraag: ${query}
         
         Transkripsie:
         ${transcript}`
      : `You are a helpful assistant. Answer the following question based on the provided meeting transcript.
         
         Question: ${query}
         
         Transcript:
         ${transcript}`;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    return response.text;
  } catch (error) {
    console.error("Ask Meeting Question error:", error);
    throw error;
  }
}

export async function askMyMeetings(query: string, meetings: { title: string, transcript: string, date: Date }[], language: 'en' | 'af' = 'en') {
  try {
    const context = meetings
      .filter(m => m.transcript)
      .map(m => `Meeting: ${m.title} (${m.date.toDateString()})\nTranscript: ${m.transcript}`)
      .join('\n\n---\n\n');

    const prompt = language === 'af'
      ? `Jy is 'n nuttige assistent wat vrae beantwoord op grond van die volgende vergaderingtranskripsies. Gebruik slegs die verskafde inligting.\n\nVraag: ${query}\n\nKonteks:\n${context}`
      : `You are a helpful assistant answering questions based on the following meeting transcripts. Use only the provided information.\n\nQuestion: ${query}\n\nContext:\n${context}`;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    return response.text;
  } catch (error) {
    console.error("Ask AI error:", error);
    throw error;
  }
}