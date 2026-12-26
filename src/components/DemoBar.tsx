const MESSAGES: Record<string, string> = {
  failed: "Sign-in didn't finish. Try again.",
  "not-allowed": "That Google account doesn't have access.",
};

/** Shown only when a sign-in attempt came back with an error; the top bar marks demo mode. */
export function DemoBar() {
  const error = MESSAGES[new URLSearchParams(window.location.search).get("signin") ?? ""];
  if (!error) return null;
  return (
    <div className="demo-bar error" role="alert">
      {error}
    </div>
  );
}
