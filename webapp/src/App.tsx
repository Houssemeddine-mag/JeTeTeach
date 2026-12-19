import { useState } from 'react';
import { authErrorMessage, useAuth } from './auth';
import { useSettings } from './settings';
import { Course } from './types';
import { CourseView } from './components/CourseView';
import { NewCourseDialog } from './components/NewCourseDialog';
import { SettingsPanel } from './components/SettingsPanel';

const PHASE_LABEL: Record<Course['phase'], string> = {
  upload: 'Attach material', planning: 'Planning', teaching: 'In progress',
  quiz: 'QCM ready', exercises: 'Exercises', done: 'Complete 🎉',
};

export default function App() {
  const { user, loading, signIn, signInPopup, error: authError, clearError, logout } = useAuth();
  const { ready, reason } = useSettings();
  const [courses, setCourses] = useState<Course[]>([]);
  const [activeId, setActiveId] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [error, setError] = useState('');

  if (loading) return <div className="loading-screen"><div className="spinner" /> Waking up your teacher…</div>;

  if (!user) return (
    <div className="signin-screen">
      <div className="signin-card">
        <div className="brand-mark">JT</div>
        <h1>JeTeTeach <span>AI</span></h1>
        <p className="tagline">Learn <em>anything</em> — visually, step by step, at your own level.</p>
        <ul className="feature-list">
          <li>📎 Turn your files into an interactive whiteboard course</li>
          <li>🌱 Beginner, intermediate or advanced — you choose</li>
          <li>💬 Ask anything, anytime — your teacher explains with patience</li>
          <li>🧠 QCM &amp; exercises to make the knowledge stick</li>
        </ul>
        <button className="btn btn-google btn-block" onClick={async () => {
          clearError(); setError('');
          try { await signIn(); } catch (e) { setError(authErrorMessage(e)); }
        }}>
          <span className="google-g">G</span> Continue with Google
        </button>
        {(error || authError) && <p className="error">{error || authError}</p>}
        {(error || authError) && (
          <button className="btn btn-ghost btn-block" onClick={async () => {
            clearError(); setError('');
            try { await signInPopup(); } catch (e) { setError(authErrorMessage(e)); }
          }}>
            Popup is blocked? Try popup sign-in instead
          </button>
        )}
        <p className="muted small">Google sign-in only · nothing is stored in the cloud</p>
      </div>
    </div>
  );

  const active = courses.find((c) => c.id === activeId);
  if (active) return (
    <CourseView
      course={active}
      onUpdate={(c) => setCourses((prev) => prev.map((x) => (x.id === c.id ? c : x)))}
      onBack={() => setActiveId('')}
    />
  );

  return (
    <div className="dashboard">
      <header className="app-header">
        <div className="brand"><span className="brand-mark small">JT</span><strong>JeTeTeach <em>AI</em></strong></div>
        <div className="header-actions">
          {!ready && <button className="btn btn-warn" onClick={() => setSettingsOpen(true)}>🔑 Add free key</button>}
          <button className="btn" onClick={() => setSettingsOpen(true)}>⚙️ Settings</button>
          <div className="user-chip"><img src={user.photoURL || ''} alt="" /> {user.displayName?.split(' ')[0]}</div>
          <button className="btn btn-ghost" onClick={logout}>Sign out</button>
        </div>
      </header>

      <main className="dashboard-main">
        <section className="hero">
          <div>
            <h1>What shall we learn today?</h1>
            <p>Bring your files. I'll turn them into a patient, interactive whiteboard lesson.</p>
          </div>
          <button className="btn btn-primary btn-lg" onClick={() => { setError(''); setNewOpen(true); }}>＋ New course</button>
        </section>
        <p className="muted small">Courses live only in this browser tab — they disappear on refresh. Firebase is used for Google sign-in only.</p>
        {!ready && <p className="warn banner">⚙️ {reason} — <button className="link" onClick={() => setSettingsOpen(true)}>open Settings</button></p>}
        {error && <p className="error">{error}</p>}

        <section className="course-grid">
          {courses.map((c) => (
            <article key={c.id} className="course-card" onClick={() => setActiveId(c.id)}>
              <div className="course-card-top">
                <span className={`level-dot ${c.level}`} />
                <span className="badge">{PHASE_LABEL[c.phase]}</span>
              </div>
              <h3>{c.title}</h3>
              <p className="muted small">{c.level} · {c.steps.length} steps · {c.chunkCount} chunks</p>
              <div className="progress-bar"><span style={{ width: `${c.steps.length ? (c.currentStep / c.steps.length) * 100 : 0}%` }} /></div>
              <div className="course-card-foot">
                <span>Open whiteboard →</span>
                <button className="icon-btn danger" title="Remove course" onClick={(e) => {
                  e.stopPropagation();
                  if (confirm(`Remove "${c.title}" from this tab?`)) setCourses((prev) => prev.filter((x) => x.id !== c.id));
                }}>×</button>
              </div>
            </article>
          ))}
          <button className="course-card new-card" onClick={() => setNewOpen(true)}>
            <span className="new-plus">＋</span><strong>Start a new course</strong>
            <span className="muted small">Attach files, choose a level, learn.</span>
          </button>
        </section>
      </main>

      {newOpen && <NewCourseDialog
        onClose={() => setNewOpen(false)}
        onCreated={(c) => { setCourses((prev) => [c, ...prev]); setNewOpen(false); setActiveId(c.id); }}
      />}
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
