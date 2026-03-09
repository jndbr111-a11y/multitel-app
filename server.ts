import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { google } from 'googleapis';
import { createServer as createViteServer } from 'vite';
import archiver from 'archiver';
import path from 'path';

const app = express();
const PORT = 3000;

app.use(cookieParser());
app.use(express.json());

// OAuth Configuration
const getOAuth2Client = () => {
  const appUrl = process.env.APP_URL?.replace(/\/$/, '');
  console.log('Creating OAuth2Client with APP_URL:', appUrl);
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    console.warn('Warning: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET not set. Google Calendar features will not work.');
  }
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${appUrl}/auth/callback`
  );
};

// API Routes
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/download-project', (req, res) => {
  const archive = archiver('zip', {
    zlib: { level: 9 } // Sets the compression level.
  });

  res.attachment('project.zip');

  archive.pipe(res);

  // Append files from the current directory, excluding node_modules, .git, dist
  archive.glob('**/*', {
    cwd: process.cwd(),
    ignore: ['node_modules/**', '.git/**', 'dist/**', '.DS_Store']
  });

  archive.finalize();
});

app.get('/api/auth/url', (req, res) => {
  const scopes = [
    'https://www.googleapis.com/auth/calendar'
  ];

  const url = getOAuth2Client().generateAuthUrl({
    access_type: 'offline',
    scope: scopes,
    prompt: 'consent' // Force refresh token
  });

  res.json({ url });
});

app.get('/api/auth/url/outlook', (req, res) => {
  const scopes = 'offline_access Calendars.ReadWrite';
  const redirectUri = `${process.env.APP_URL}/auth/callback/outlook`;
  
  const url = `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${process.env.OUTLOOK_CLIENT_ID}&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&response_mode=query&scope=${encodeURIComponent(scopes)}&state=12345`;
  
  res.json({ url });
});

app.get('/auth/callback', async (req, res) => {
  const { code } = req.query;

  try {
    const { tokens } = await getOAuth2Client().getToken(code as string);
    console.log('Tokens received:', { 
      hasAccessToken: !!tokens.access_token, 
      hasRefreshToken: !!tokens.refresh_token,
      expiryDate: tokens.expiry_date
    });
    if (!tokens.refresh_token) {
      console.warn('Warning: No refresh_token received in auth/callback!');
    }
    
    // Store tokens in httpOnly cookie
    res.cookie('auth_token', JSON.stringify({ provider: 'google', data: tokens }), {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
    });

    res.send(`
      <html>
        <body>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', provider: 'google' }, '*');
              window.close();
            } else {
              window.location.href = '/';
            }
          </script>
          <p>Authentication successful. This window should close automatically.</p>
        </body>
      </html>
    `);
  } catch (error) {
    console.error('Error retrieving access token', error);
    res.status(500).send('Authentication failed');
  }
});

app.get('/auth/callback/outlook', async (req, res) => {
  const { code } = req.query;
  const redirectUri = `${process.env.APP_URL}/auth/callback/outlook`;

  try {
    const tokenResponse = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        client_id: process.env.OUTLOOK_CLIENT_ID!,
        scope: 'offline_access Calendars.Read',
        code: code as string,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        client_secret: process.env.OUTLOOK_CLIENT_SECRET!
      })
    });

    if (!tokenResponse.ok) {
      throw new Error(`Outlook token error: ${tokenResponse.statusText}`);
    }

    const tokens = await tokenResponse.json();
    
    // Store tokens in httpOnly cookie
    res.cookie('auth_token', JSON.stringify({ provider: 'outlook', data: tokens }), {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
    });

    res.send(`
      <html>
        <body>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', provider: 'outlook' }, '*');
              window.close();
            } else {
              window.location.href = '/';
            }
          </script>
          <p>Authentication successful. This window should close automatically.</p>
        </body>
      </html>
    `);
  } catch (error) {
    console.error('Error retrieving Outlook access token', error);
    res.status(500).send('Authentication failed');
  }
});

app.get('/api/calendar/events', async (req, res) => {
  const authToken = req.cookies.auth_token;

  if (!authToken) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  try {
    const session = JSON.parse(authToken);
    
    // Handle Google Calendar
    if (session.provider === 'google' || !session.provider) {
      // Backwards compatibility for old sessions (just tokens)
      const tokens = session.provider ? session.data : session;
      
      const client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        `${process.env.APP_URL}/auth/callback`
      );
      console.log('Setting credentials for Google Calendar:', { 
        hasAccessToken: !!tokens.access_token, 
        hasRefreshToken: !!tokens.refresh_token,
        expiryDate: tokens.expiry_date
      });
      if (!tokens.refresh_token) {
        console.warn('Warning: No refresh_token found in tokens!');
      }
      client.setCredentials(tokens);
      
      const calendar = google.calendar({ version: 'v3', auth: client });
      
      const response = await calendar.events.list({
        calendarId: 'primary',
        timeMin: new Date().toISOString(),
        maxResults: 10,
        singleEvents: true,
        orderBy: 'startTime',
      });

      const events = response.data.items || [];
      res.json(events.map((e: any) => ({
        id: e.id,
        summary: e.summary,
        start: e.start,
        end: e.end,
        location: e.location,
        attendees: e.attendees,
        htmlLink: e.htmlLink,
        provider: 'google'
      })));
      return;
    }

    // Handle Outlook Calendar
    if (session.provider === 'outlook') {
      const accessToken = session.data.access_token;
      
      const response = await fetch('https://graph.microsoft.com/v1.0/me/calendar/events?$top=10&$orderby=start/dateTime', {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Prefer': 'outlook.timezone="UTC"'
        }
      });

      if (!response.ok) {
        throw new Error(`Graph API error: ${response.statusText}`);
      }

      const data = await response.json();
      const events = data.value || [];
      
      res.json(events.map((e: any) => ({
        id: e.id,
        summary: e.subject,
        start: { dateTime: e.start.dateTime, timeZone: e.start.timeZone },
        end: { dateTime: e.end.dateTime, timeZone: e.end.timeZone },
        location: e.location?.displayName,
        attendees: e.attendees?.map((a: any) => ({ email: a.emailAddress.address, displayName: a.emailAddress.name })),
        htmlLink: e.webLink,
        provider: 'outlook'
      })));
      return;
    }

    res.status(400).json({ error: 'Unknown provider' });

  } catch (error) {
    console.error('Error fetching calendar events:', error);
    if (error instanceof Error && 'response' in error) {
      const responseData = (error as any).response?.data;
      console.error('Gaxios Error Response:', responseData);
      if (responseData?.error === 'invalid_request' || responseData?.error === 'invalid_grant') {
        console.warn('Refresh token invalid, clearing cookie');
        res.clearCookie('auth_token');
        return res.status(401).json({ error: 'Authentication expired, please re-authenticate' });
      }
    }
    res.status(500).json({ error: 'Failed to fetch events', details: error instanceof Error ? error.message : 'Unknown' });
  }
});

app.post('/api/calendar/events', async (req, res) => {
  const authToken = req.cookies.auth_token;
  if (!authToken) return res.status(401).json({ error: 'Not authenticated' });

  try {
    const session = JSON.parse(authToken);
    const { summary, start, end, location, attendees } = req.body;

    if (session.provider === 'google') {
      const client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        `${process.env.APP_URL}/auth/callback`
      );
      client.setCredentials(session.data);
      
      const calendar = google.calendar({ version: 'v3', auth: client });
      const response = await calendar.events.insert({
        calendarId: 'primary',
        requestBody: {
          summary,
          start: { dateTime: start },
          end: { dateTime: end },
          location,
          attendees: attendees?.map((a: any) => ({ email: a }))
        }
      });
      res.json(response.data);
    } else if (session.provider === 'outlook') {
      const response = await fetch('https://graph.microsoft.com/v1.0/me/calendar/events', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${session.data.access_token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          subject: summary,
          start: { dateTime: start, timeZone: 'UTC' },
          end: { dateTime: end, timeZone: 'UTC' },
          location: { displayName: location },
          attendees: attendees?.map((a: any) => ({ emailAddress: { address: a }, type: 'required' }))
        })
      });
      const data = await response.json();
      res.json(data);
    } else {
      res.status(400).json({ error: 'Unknown provider' });
    }
  } catch (error) {
    console.error('Error creating calendar event', error);
    res.status(500).json({ error: 'Failed to create event' });
  }
});

app.put('/api/calendar/events/:id', async (req, res) => {
  const authToken = req.cookies.auth_token;
  if (!authToken) return res.status(401).json({ error: 'Not authenticated' });

  try {
    const session = JSON.parse(authToken);
    const { id } = req.params;
    const { summary, start, end, location, attendees } = req.body;

    if (session.provider === 'google') {
      const client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        `${process.env.APP_URL}/auth/callback`
      );
      client.setCredentials(session.data);
      
      const calendar = google.calendar({ version: 'v3', auth: client });
      const response = await calendar.events.update({
        calendarId: 'primary',
        eventId: id,
        requestBody: {
          summary,
          start: { dateTime: start },
          end: { dateTime: end },
          location,
          attendees: attendees?.map((a: any) => ({ email: a }))
        }
      });
      res.json(response.data);
    } else if (session.provider === 'outlook') {
      const response = await fetch(`https://graph.microsoft.com/v1.0/me/calendar/events/${id}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${session.data.access_token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          subject: summary,
          start: { dateTime: start, timeZone: 'UTC' },
          end: { dateTime: end, timeZone: 'UTC' },
          location: { displayName: location },
          attendees: attendees?.map((a: any) => ({ emailAddress: { address: a }, type: 'required' }))
        })
      });
      const data = await response.json();
      res.json(data);
    } else {
      res.status(400).json({ error: 'Unknown provider' });
    }
  } catch (error) {
    console.error('Error updating calendar event', error);
    res.status(500).json({ error: 'Failed to update event' });
  }
});

app.delete('/api/calendar/events/:id', async (req, res) => {
  const authToken = req.cookies.auth_token;
  if (!authToken) return res.status(401).json({ error: 'Not authenticated' });

  try {
    const session = JSON.parse(authToken);
    const { id } = req.params;

    if (session.provider === 'google') {
      const client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        `${process.env.APP_URL}/auth/callback`
      );
      client.setCredentials(session.data);
      
      const calendar = google.calendar({ version: 'v3', auth: client });
      await calendar.events.delete({
        calendarId: 'primary',
        eventId: id
      });
      res.json({ success: true });
    } else if (session.provider === 'outlook') {
      const response = await fetch(`https://graph.microsoft.com/v1.0/me/calendar/events/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${session.data.access_token}`
        }
      });
      if (response.ok) {
        res.json({ success: true });
      } else {
        throw new Error('Failed to delete event');
      }
    } else {
      res.status(400).json({ error: 'Unknown provider' });
    }
  } catch (error) {
    console.error('Error deleting calendar event', error);
    res.status(500).json({ error: 'Failed to delete event' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('auth_token');
  res.json({ success: true });
});


// Vite middleware setup
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // In production, serve static files from dist
    app.use(express.static('dist'));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`APP_URL: ${process.env.APP_URL}`);
    console.log(`GOOGLE_CLIENT_ID: ${process.env.GOOGLE_CLIENT_ID ? 'Set' : 'Not set'}`);
  });
}

startServer();
