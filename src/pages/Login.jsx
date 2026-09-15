import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
// renamed import; lets you import something under a different local name.
import { login as loginApi } from "../api/auth";
import { useAuth } from "../context/AuthContext";
import { LoginTransition } from "../components/LoginTransition"; // post-login zoom animation
import styles from "../styles/Auth.module.css";

export function Login() {
  // formData — same controlled input pattern from Task Manager
  const [formData, setFormData] = useState({ username: "", password: "" });
  // error — to show "Invalid credentials" if login fails
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // bumped on every failed attempt and passed as the form's `key` below,
  // forcing a remount so the shake animation replays on repeated failures
  // (a boolean wouldn't change the class between two failed attempts).
  const [shakeCount, setShakeCount] = useState(0);
  // true once the server confirms login; while true, the whole form is
  // replaced by the full-screen success animation
  const [transitioning, setTransitioning] = useState(false);

  // login — this is the function FROM AuthContext (renamed to avoid clashing
  // with loginApi, the function that actually calls the server)
  const { login } = useAuth();
  const navigate = useNavigate();

  function handleChange(e) {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    // stops the browser from doing a full page reload on form submit
    e.preventDefault();

    // set to true
    try {
      setIsSubmitting(true);
      //call the server, get back { token, username }
      const response = await loginApi(formData.username, formData.password);

      // save to context AND localStorage so the session persists
      // login() comes from useAuth() — it's the function in AuthContext
      login(response.token, response.username);

      // don't navigate yet — LoginTransition takes over the screen and
      // calls navigate("/") itself once its animation finishes (see onDone).
      setTransitioning(true);
    } catch (err) {
      // catch error
      setError(err.message);
      // re-trigger the shake/red-highlight animation (see shakeCount above)
      setShakeCount((count) => count + 1);
    } finally {
      setIsSubmitting(false);
    }
  }

  // swap the whole page for the animation once login succeeds;
  // LoginTransition calls this back when it's done
  if (transitioning) {
    return <LoginTransition onDone={() => navigate("/")} />;
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <img
          src="/persist_logo_trans.png"
          alt="Persist logo"
          className={styles.logoImg}
        />
        <p className={styles.subtitle}>Sign in to continue</p>

        <form
          // see shakeCount's comment above — remounting on every failed
          // attempt is what makes the shake animation replay each time
          key={shakeCount}
          onSubmit={handleSubmit}
          className={`${styles.form} ${error ? styles.formError : ""}`}
        >
          <div className={styles.field}>
            <label className={styles.label} htmlFor="username">
              Username
            </label>
            <input
              id="username"
              className={styles.input}
              name="username"
              value={formData.username}
              onChange={handleChange}
              placeholder="Username"
              required
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="password">
              Password
            </label>
            <input
              id="password"
              className={styles.input}
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              placeholder="Password"
              required
            />
          </div>

          {error && <p className={styles.error}>{error}</p>}

          <button
            type="submit"
            className={styles.submitBtn}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Logging in..." : "Log In"}
          </button>
        </form>

        <div className={styles.link}>
          <Link to="/register">Don't have an account? Register</Link>
        </div>
      </div>
    </div>
  );
}
