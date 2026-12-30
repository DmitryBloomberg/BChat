import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Site from './components/site/site';
import Login from './components/login/login';
import Chat from './components/chat/chat';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Site />} />
        <Route path="/login" element={<Login />} />
        <Route path="/chat" element={<Chat />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;

