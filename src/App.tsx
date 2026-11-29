import { useState } from 'react';

const STORAGE_KEY = 'starter-app-project-notes';

export default function App() {
  const [notes, setNotes] = useState<string>(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [savedNotice, setSavedNotice] = useState<boolean>(false);

  const handleSave = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, notes);
    } catch {
      // Ignore storage errors in restricted contexts
    }
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleClear = () => {
    setNotes('');
    setSavedNotice(false);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <header className="border-b border-stone-200/80 bg-stone-50">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-8 px-6 py-5">
          <span className="font-display text-lg font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0">
            Starter Application
          </span>
          <span className="text-sm text-stone-500 whitespace-nowrap shrink-0">
            React · TypeScript · Tailwind CSS
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-16 md:py-24">
        <div className="max-w-2xl">
          <h1 className="font-display text-4xl font-bold tracking-tight text-stone-900 sm:text-5xl [text-wrap:balance]">
            Your workspace is ready to build.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-stone-600">
            The development server is running with Vite, React, TypeScript, and Tailwind CSS
            configured. Describe what you would like to create next to replace this starter
            canvas with your application.
          </p>
        </div>

        <section
          aria-labelledby="scratchpad-heading"
          className="mt-14 border-t border-stone-200/80 pt-10"
        >
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
            <div className="max-w-sm">
              <h2
                id="scratchpad-heading"
                className="font-display text-lg font-semibold text-stone-900"
              >
                Project Notes
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-stone-600">
                Jot down initial goals, user flows, or layout ideas before expanding the app.
              </p>
            </div>

            <div className="w-full max-w-xl">
              <label htmlFor="project-notes" className="sr-only">
                Project notes
              </label>
              <textarea
                id="project-notes"
                rows={5}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Outline the pages, interactions, or data you want to build..."
                className="w-full rounded-lg border border-stone-300 bg-white px-4 py-3 text-sm leading-relaxed text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-900/15"
              />
              <div className="mt-3 flex items-center justify-between gap-4">
                <span className="text-xs text-stone-500 tabular-nums">
                  {notes.trim().length === 0
                    ? 'No notes yet'
                    : `${notes.trim().split(/\s+/).length} words`}
                  {savedNotice ? ' · Saved in session' : ''}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleClear}
                    disabled={notes.length === 0}
                    className="rounded-lg px-4 py-2 text-sm font-medium text-stone-600 transition-colors hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={notes.trim().length === 0}
                    className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-stone-50 transition-colors hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    Save Note
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
