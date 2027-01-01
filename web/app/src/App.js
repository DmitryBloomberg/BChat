import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Site from './components/site/site';
import Login from './components/login/login';
import Chat from './components/chat/chat';
import Voice from './components/voice/voice'
import { api } from './api';

export default function App() {
  const [me, setMe] = useState(undefined);
  const load = () => api('me').then(setMe, () => setMe(null));
  useEffect(() => { load(); }, []);
  if (me === undefined) return null;
  const auth = async (mode, body) => { await api(mode, body); await load(); };
  const logout = async () => { await api('logout', {}); setMe(null); };
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Site />} />
        <Route path="/login" element={me ? <Navigate to="/chat" replace /> : <Login onAuth={auth} />} />
        <Route path="/chat" element={me ? <Chat me={me} onLogout={logout} /> : <Navigate to="/login" replace />} />
        <Route path="/voice-chat" element={me ? <Voice me={me} onLogout={logout} /> : <Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
