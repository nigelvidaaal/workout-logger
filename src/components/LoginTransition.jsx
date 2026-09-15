// Post-login "success" animation: Login.jsx renders this in place of the form
// once login is confirmed, and calls onDone() (which navigates to "/") right
// as the fade-out finishes so the swap to Dashboard happens exactly then.
import { useEffect, useState } from "react";
import styles from "../styles/LoginTransition.module.css";

// all in ms — tune these together, they're meant to line up:
// logo's own fade-in animation is 500ms, so FADE_OUT_MS gives it a beat to
// sit fully visible before fading back out; the fade-out animation itself
// is 500ms, so DONE_MS = FADE_OUT_MS + 500 is what makes onDone land
// exactly when it visually finishes (not before, not with an awkward pause)
const BUFFER_MS = 600;
const FADE_OUT_MS = 1400;
const DONE_MS = 1900;

export function LoginTransition({ onDone }) {
  const [phase, setPhase] = useState("buffering");

  useEffect(() => {
    const toLogo = setTimeout(() => setPhase("logo"), BUFFER_MS);
    const toFadeOut = setTimeout(() => setPhase("fadeOut"), FADE_OUT_MS);
    const finish = setTimeout(onDone, DONE_MS);

    // if this component unmounts early for any reason, cancel every
    // pending timer — otherwise a setPhase()/onDone() call could fire
    // after unmount and React would warn about updating an unmounted component
    return () => {
      clearTimeout(toLogo);
      clearTimeout(toFadeOut);
      clearTimeout(finish);
    };
  }, [onDone]);

  return (
    <div className={styles.overlay}>
      {phase === "buffering" && (
        <div className={styles.spinner} role="status" aria-label="Logging in" />
      )}

      {phase !== "buffering" && (
        <img
          src="/persist_logo_trans.png"
          alt=""
          className={`${styles.logo} ${phase === "fadeOut" ? styles.logoFadeOut : ""}`}
        />
      )}
    </div>
  );
}
