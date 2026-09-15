import { useState } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { WorkoutList } from "./pages/WorkoutList";
import { WorkoutDetail } from "./pages/WorkoutDetail";
import { Dashboard } from "./pages/Dashboard";
import { MuscleChart } from "./pages/MuscleChart";
import { Navbar } from "./components/Navbar";
import { PRsPage } from "./pages/PRsPage";
import { AIHelper } from "./components/AIHelper";
import { Sidebar } from "./components/Sidebar";
import { BottomNav } from "./components/BottomNav";
import { useAuth } from "./context/AuthContext";

function App() {
  // AIHelper's own trigger button used to live inside AIHelper itself; now
  // TWO different buttons can open it — Navbar's icon (desktop) and
  // BottomNav's center icon (mobile) — so the open/closed state has to live
  // up here where all three components can share it.
  const [aiOpen, setAiOpen] = useState(false);
  function toggleAI() {
    setAiOpen((prev) => !prev);
  }

  // every route AIHelper/Sidebar/BottomNav help with is behind
  // ProtectedRoute anyway, so all three only render once someone's logged in
  const { user } = useAuth();

  // Login/Register get the full-screen mockup look with no top bar,
  // avoiding the Navbar's redundant Login/Register links above the form;
  // applied to both since they share Auth.module.css, so showing the bar
  // on only one would look like a regression.
  const location = useLocation();
  const hideNavbar =
    location.pathname === "/login" || location.pathname === "/register";

  return (
    <>
      {/* Navbar renders on every page EXCEPT the full-screen auth pages */}
      {!hideNavbar && <Navbar aiOpen={aiOpen} onToggleAI={toggleAI} />}
      {user && <AIHelper isOpen={aiOpen} onClose={() => setAiOpen(false)} />}
      {user && <BottomNav aiOpen={aiOpen} onToggleAI={toggleAI} />}
      {/* contentRow (index.css) lays Sidebar + main out side by side on
          desktop; Sidebar's own CSS hides it below 641px, so on mobile this
          is just <main> alone, unchanged from before. noNavbar drops the
          top padding that normally clears the fixed Navbar — there's
          nothing to clear when it isn't rendered. */}
      <div className={hideNavbar ? "contentRow noNavbar" : "contentRow"}>
        {user && <Sidebar />}
        <main className={hideNavbar ? "noPadding" : undefined}>
          <Routes>
            {/* public routes — anyone can access these */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />

            {/* protected routes — redirect to /login if not authenticated */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/workouts"
              element={
                <ProtectedRoute>
                  <WorkoutList />
                </ProtectedRoute>
              }
            />
            <Route
              path="/workouts/:id"
              element={
                <ProtectedRoute>
                  <WorkoutDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/muscles"
              element={
                <ProtectedRoute>
                  <MuscleChart />
                </ProtectedRoute>
              }
            />
            <Route
              path="/prs"
              element={
                <ProtectedRoute>
                  <PRsPage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </main>
      </div>
    </>
  );
}

export default App;
