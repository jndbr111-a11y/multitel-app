import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Recorder from './pages/Recorder';
import MeetingDetails from './pages/MeetingDetails';
import Files from './pages/Files';
import Settings from './pages/Settings';
import Transcribe from './pages/Transcribe';
import Login from './pages/Login';
import { AuthProvider } from './context/AuthContext';
import { SettingsProvider } from './context/SettingsContext';
import ProtectedRoute from './components/ProtectedRoute';

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <SettingsProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/record" element={<Recorder />} />
              <Route path="/transcribe" element={<Transcribe />} />
              <Route path="/meeting/:id" element={<MeetingDetails />} />
              <Route path="/files" element={<Files />} />
              <Route path="/settings" element={<Settings />} />
            </Route>
          </Routes>
        </SettingsProvider>
      </AuthProvider>
    </Router>
  );
}
